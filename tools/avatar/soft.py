# 肩（shoulder.npz）と肘（elbow.npz）のまわりの、お手本の形と、それに合わせた重み。
# 腕を大きく動かすと、重みを決まった式で配るだけでは、付け根が袋のように垂れたり、首のわきに角が立ったり、肘の皮ふが浮いたりする。そこで、
# 1. お手本を作る: 体の中を 6mm の升目に分け、「回ってもよいが、体積は保とうとする」弾む素材とみなし、骨の所だけを動かしたときに、つり合う形を求める
#    （升目ごとに、いまの変形にいちばん近い回転と体積を保つ形を出す → その形をつないで全体の場所を解く、のくり返し）
# 2. 肩は、お手本とのずれが、全部の姿勢を合わせていちばん小さくなる重みを解く。となりの点とのずれの差も小さくする（同じようにずれていれば、面はなめらかに見える）
# 3. 骨4つの重みで作れない分は、weights.py が、補正の形（関節の動きに応じて足す、1つのずれ）として頂点に持たせる
# 使い方: python -I soft.py <このフォルダ> <OBJの場所> <作業フォルダ>（poses.mjs の poses.json と、weights.py の field.npz が要る。5分くらい）
#         最後に elbow と書くと、肘だけをやり直す
import json, os, sys, time
sys.path.insert(0, sys.argv[1])
from concurrent.futures import ThreadPoolExecutor
import numpy as np
import scipy.sparse as sp
from weights import ARM, BLADE, TRUNK, Sampler, Weights, at_field, four, graph, lattice, matrices, ss, surface, unit
from scipy.spatial import cKDTree
OBJ, D = sys.argv[2:4]; ELBOW = sys.argv[4:] == ['elbow']; G, H = 3, 6.0; T0 = time.time()
BONES = ['spine1', 'spine2', 'chest', 'neck', 'head', 'clavR', 'scpR', 'sh1R', 'sh2R', 'sh3R', 'at0R', 'at1R', 'at2R', 'at3R', 'armR', 'elb1R']   # 肩で、重みを配り直す関節
for n in ('elbow',) if ELBOW else ('elbow', 'shoulder'):
    if os.path.exists(D + f'/{n}.npz'): os.remove(D + f'/{n}.npz')
weights = Weights(OBJ, D); ix = weights.ix; cells = lattice(weights.F, G)[1:]; log = lambda *a: print(*a, round(time.time() - T0), '秒', flush=True)
tables = {k: np.array(t).reshape(-1, 8) for k, t in json.load(open(D + '/poses.json'))['poses'].items() if k != 'rest'}
def only(*names):   # 重みのうち、この関節の分だけを残す（なければ、最初の関節に付ける）
    def own(p, w): v = np.zeros_like(w); i = [ix[n] for n in names]; v[:, i] = w[:, i]; v[v.sum(1) < 0.05, i[0]] = 1; return v / v.sum(1, keepdims=True)
    return own
def trunk(p, w): v = np.zeros_like(w); v[:, :6] = weights.trunk(p); return v

class Soft:
    """center（mm）のまわり reach mm を、弾む素材の升目にしたもの。bones: 骨の部品・その骨が動く重み・どれだけ固く付くか"""
    def __init__(self, center, reach, bones, middle=False):
        P, r, c, ax = cells; far = np.linalg.norm((P - center) * [1, 1, .85], axis=1)
        comp = sp.csgraph.connected_components(graph(r, c, len(P)), directed=False)[1]; keep = (far < reach) & (comp == np.bincount(comp).argmax())
        new = -np.ones(len(P), int); new[keep] = np.arange(keep.sum()); m = keep[r] & keep[c]; P, far, r, c, ax = P[keep], far[keep], new[r[m]], new[c[m]], ax[m]; N = len(P)
        near = graph(r, c, N); deg = np.asarray(near.sum(1)).ravel(); W0 = weights(P); tree = cKDTree(P); goal, hold = W0.copy(), np.zeros((N, 3)); mid = np.abs(P[:, 0]) < H * 0.75
        if middle: goal[mid] = trunk(P[mid], W0[mid])
        for ids, own, hard in bones:
            j = np.unique(np.concatenate([(lambda d, j: j[np.isfinite(d)])(*tree.query(surface(OBJ, i, 6), distance_upper_bound=H * 0.75)) for i in ids])); goal[j] = own(P[j], W0[j]); hold[j] = hard
        if middle: hold[mid, 0] = 60; hold[(hold[:, 1] == bones[0][2]) & (np.abs(P[:, 0]) < 45) & (P[:, 1] > -90)] = 60   # 正中と背骨は動かさない
        hold[far > reach - 18] = 60   # 範囲の端は、もとの重みのまま
        self.P, self.r, self.c, self.ax, self.far, self.near, self.deg, self.W0, self.goal, self.hold, self.N = P, r, c, ax, far, near, deg, W0, goal, hold, N
        self.X = np.c_[P[:, 0], P[:, 2], -P[:, 1], np.full(N, 1000.)] / 1000; self.diff = []   # 元の座標（mm）→ 体のデータの座標（m）。diff は、軸ごとの、となりとの差（変形の見積もり）
        for k in range(3):
            m = ax == k; a, b = r[m], c[m]; o = np.ones(len(a)); n = np.bincount(np.r_[a, b], minlength=N); self.diff.append((sp.diags(1 / np.maximum(n, 1) / H * 1000) @ sp.csr_matrix((np.r_[o, o, -o, -o], (np.r_[a, b, a, b], np.r_[b, b, a, a])), shape=(N, N)), n == 0))
    def bend(self, t, W): return np.einsum('nb,bij,nj->ni', W, matrices(t), self.X, optimize=True)
    def shape(self, t):   # 骨の表 t のときの、つり合った形
        x, to = self.bend(t, self.W0), self.bend(t, self.goal); hold = self.hold; A = 2 * self.deg[:, None] + hold; mul = lambda y: A * y - 2 * (self.near @ y)
        for _ in range(26):
            F = np.stack([d @ x for d, _ in self.diff], 2)
            for k in range(3):   # となりのない向きは、ほかの2つから補う
                e = self.diff[k][1]; w = np.cross(F[e][:, :, (k + 1) % 3], F[e][:, :, (k + 2) % 3]); F[e, :, k] = w / (np.linalg.norm(w, axis=1, keepdims=True) + 1e-9)
            U, s, Vt = np.linalg.svd(F); flip = np.sign(np.linalg.det(U) * np.linalg.det(Vt)); U[:, :, 2] *= flip[:, None]; s[:, 2] *= flip
            q = np.clip(s, 0.15, 3); q = np.clip(q * np.clip(q.prod(1), 0.05, 20)[:, None] ** (-1 / 3), 0.4, 2.5)   # 体積を元どおりにした伸び縮み
            T = U @ Vt + (U * q[:, None, :]) @ Vt; d = 0.5 * H / 1000 * (T[self.r, :, self.ax] + T[self.c, :, self.ax]); b = hold * to; np.add.at(b, self.c, d); np.add.at(b, self.r, -d)
            e = b - mul(x); z = e / A; p = z.copy(); rz = (e * z).sum(0)
            for _ in range(10): Ap = mul(p); a = rz / ((p * Ap).sum(0) + 1e-30); x += a * p; e -= a * Ap; z = e / A; n = (e * z).sum(0); p = z + n / (rz + 1e-30) * p; rz = n
        return x.astype(np.float32)
    def shapes(self, tables):
        with ThreadPoolExecutor(3) as run: return np.stack([*run.map(self.shape, tables)])
    def save(self, name, poses, made, **more): np.savez(D + f'/{name}.npz', P=self.P, r=self.r, c=self.c, H=H, made=made, names=poses, **more)

# ---------- 肩の重み（0以上・合計1・4つまで）: ずれの2乗 ＋ MU × となりとのずれの差の2乗 ＋ STAY × もとの重みとの差の2乗 を、いちばん小さく ----------
MU, STAY, nb = 30.0, 2.0, len(BONES)
def simplex(v): u = -np.sort(-v, 1); s = np.cumsum(u, 1) - 1; k = (u - s / np.arange(1, v.shape[1] + 1) > 0).sum(1); return np.maximum(v - (s[np.arange(len(v)), k - 1] / k)[:, None], 0)
def fit(b, tables, made, B):   # B: もとの重み
    N, r, c = b.N, b.r, b.c; E = C = 0; n = len(tables)   # ずれどうしの積の、姿勢の平均。E は同じ点どうし、C はとなりの点と
    for t, x in zip(tables, made):   # e: 関節ごとの「その関節だけに付いたときの、お手本からのずれ」（mm）。重みを掛けて足すと、全体のずれになる
        e = ((np.einsum('bij,nj->nbi', matrices(t)[[ix[k] for k in BONES]], b.X) - x[:, None]) * 1000).astype(np.float32); E = E + np.einsum('nbi,nci->nbc', e, e) / n; C = C + np.einsum('ebi,eci->ebc', e[r], e[c]) / n
    i, j = np.r_[r, c], np.r_[c, r]; o = np.lexsort((j, i)); beside = sp.bsr_matrix((np.concatenate([C, C.transpose(0, 2, 1)])[o], j[o], np.r_[0, np.cumsum(np.bincount(i, minlength=N))]), shape=(N * nb, N * nb))
    A = (1 + MU * b.deg)[:, None, None] * E; rho = 0.05 * np.einsum('nii->n', A)[:, None] / nb + 1; size = lambda w: np.sqrt(np.maximum(np.einsum('ni,nij,nj->n', w, E, w), 0))
    def solve(w, u, times, drop=0):   # drop: 0 に近づけたい関節への重し
        inv = np.linalg.inv(A + np.eye(nb) * (STAY + rho + drop)[:, None]).astype(np.float32)
        for _ in range(times): x = np.einsum('nij,nj->ni', inv, (MU * (beside @ w.ravel()).reshape(N, nb) + STAY * B + rho * (w - u)).astype(np.float32)); w = simplex(x + u); u = np.clip(u + x - w, -.5, .5)
        return w, u
    w, u = solve(B, np.zeros_like(B), 300); mean = sp.diags(1 / (b.deg + 1)) @ (b.near + sp.identity(N))
    for a in (.2, .6, 2, 6, 20, 60, 200):   # 4つに絞る。点ごとに選ぶと、となりと組が変わる所で面が乱れるので、まわりの平均で大きい4つを選んで、残りを少しずつ 0 へ
        q = mean @ (mean @ (mean @ w)); w, u = solve(w, u, 40, np.where(np.argsort(np.argsort(-q, 1), 1) < 4, 0, a * rho))
    w = four(w); log('お手本とのずれ（mm。平均・95%点）: 合わせる前と後', *[f'{size(q).mean():.2f}・{np.percentile(size(q), 95):.1f}' for q in (B, w)]); return w

# ---------- わきの後ろ: 腕を上げると、皮ふが、二の腕の裏で袋のように張ってから急に折れ、すぐ下で広背筋の上の角がとがって出る。後ろから見た輪郭が、二の腕からわき腹まで1本のなめらかな線になるように、姿勢ごとに、皮ふの面をならす ----------
# ならす範囲は、腕の側（arm）と、広背筋の角（lat）。真ん中と半径（休めの姿勢の元の座標、mm）。ならした分だけ、近くの筋肉もいっしょに動かす（腕の側は、皮ふが筋肉に近づくだけの余裕があるので、浅い所だけ）
PIT = dict(arm=((-178, -18, 1215), (60, 55, 108)), lat=((-122, 0, 1206), (50, 40, 62)))
def on(v, c, r): return ss(1, .5, np.linalg.norm((v - c) / np.array(r), axis=1))
def tidy(b, ts, made, wide=90):   # wide: ならす幅（mm）
    z = np.load(D + '/form.npz'); V, F = z['V'].astype(float), z['T'].astype(int)
    k = np.max([on(V, *a) for a in PIT.values()], 0); e = np.unique(np.sort(np.vstack([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]), 1), axis=0); e = e[(k[e] > 0).any(1)]; use, e = np.unique(e, return_inverse=True); e = e.reshape(-1, 2); V, k = V[use], k[use]
    link = graph(*e.T, len(V)); link = sp.diags(1 / np.asarray(link.sum(1)).ravel()) @ link; step = (wide / np.linalg.norm(V[e[:, 0]] - V[e[:, 1]], axis=1).mean()) ** 2; flat = sp.linalg.splu((sp.identity(len(V)) + sp.diags(step * k) @ (sp.identity(len(V)) - link)).tocsc())
    d, i = cKDTree(V).query(b.P, k=16); w = np.exp(-(d / 9) ** 2) + 1e-9; l = on(b.P, *PIT['lat']); w = w / w.sum(1, keepdims=True) * ss(26 + 20 * l, 4 + 14 * l, d[:, 0])[:, None]
    carry = sp.csr_matrix((w.ravel(), i.ravel(), np.arange(b.N + 1) * 16), shape=(b.N, len(V))); read = Sampler(weights.F, b.P, b.r, b.c, H)(V)
    return np.stack([(x + min(1, t[ix['clavR'], 7]) * (carry @ (flat.solve(p) - p))).astype(np.float32) for t, x in zip(ts, made) for p in [(read @ x).astype(float)]])   # 腕の上がりに比例して
# 広背筋の上のかどは、休めの姿勢では皮ふの 15mm 下にあるのに、腕を上げると皮ふの外まで押し出されて、わきの後ろに、三角のひれのようにとがって出る（輪郭の白い線も、そこだけ切れる）。
# 姿勢ごとに、皮ふからの深さが、休めの姿勢の KEEP 倍（DEEP mm まで）より浅くならないように、中へ戻す。深さの順は変わらないので、筋肉どうしは入れかわらない
KEEP, DEEP = .65, 16
def keep(b, ts, made):
    z = np.load(D + '/form.npz'); V, F = z['V'].astype(float), z['T'].astype(int); near = lambda v, grow=1: np.max([on(v, c, np.array(r) * grow) for c, r in PIT.values()], 0)
    f = F[(near(V, 1.3) > 0)[F].all(1)]; use, f = np.unique(f, return_inverse=True); f = f.reshape(-1, 3); read = Sampler(weights.F, b.P, b.r, b.c, H)(V[use]); deep = at_field(weights.F, b.P); k = near(b.P); m = np.where((k > 0) & (deep > 0) & (deep < 45))[0]
    need, mean, out = np.minimum(KEEP * deep[m], DEEP) / 1000, sp.diags(1 / np.maximum(b.deg, 1)) @ b.near, []
    for t, x in zip(ts, made):
        x = x.astype(float)
        for _ in range(12):
            p = read @ x; n = np.zeros_like(p); c = np.cross(p[f[:, 1]] - p[f[:, 0]], p[f[:, 2]] - p[f[:, 0]]); [np.add.at(n, f[:, i], c) for i in range(3)]; n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12
            i = cKDTree(p).query(x[m])[1]; far = need - ((p[i] - x[m]) * n[i]).sum(1); u = np.zeros_like(x); mine = (far < .02) & (np.linalg.norm(V[use][i] - b.P[m], axis=1) < deep[m] + 25)   # mine: わきのすき間の、向かい側の皮ふではない
            u[m] = -n[i] * (np.maximum(far, 0) * mine * k[m] * min(1, t[ix['clavR'], 7]))[:, None]
            for _ in range(5): u = .5 * u + .5 * (mean @ u)   # 下の層も、いっしょに押す
            x += u
        out.append(x.astype(np.float32))
    return np.stack(out)

if not ELBOW:
    use = [k for k in tables if '肘' not in k]; ts = [tables[k] for k in use]
    b = Soft(weights.at['armR'], 268, ((TRUNK, trunk, 3), (BLADE[:1], only('clavR'), 12), (BLADE[1:], only('scpR'), 12), (ARM[:1], lambda p, w: w, 60)), True)   # 胴・鎖骨・肩甲骨・上腕骨。あばらと肩甲骨は、少しすべる
    made = b.shapes(ts); log('肩のお手本', len(use), '姿勢', b.N, '点')
    i = [ix[k] for k in BONES]; B = b.W0[:, i]; B /= np.maximum(B.sum(1, keepdims=True), 1e-6); w = fit(b, ts, made, B)
    fade = np.clip((248 - b.far) / 40, 0, 1)[:, None]; dW = np.zeros_like(b.W0); dW[:, i] = w; dW = (dW - b.W0) * fade * fade * (3 - 2 * fade); b.save('shoulder', use, keep(b, ts, tidy(b, ts, made)), dW=dW.astype(np.float32), bones=list(ix))
    weights = Weights(OBJ, D)
use = [k for k in tables if '肘' in k]; at = [f'at{k}R' for k in range(4)]; tw = ['tw1R', 'tw2R', 'tw3R', 'wr1R']
b = Soft(weights.at['foreR'], 150, ((ARM[:1], only('armR', *at), 60), (ARM[1:3], only('foreR', *tw), 60)))   # 上腕骨・前腕の2本
# 深く曲げた肘の先は、弾む素材として解くだけだと、幅の変わらない筒の底のように、平たく丸く残る。本物は、骨（肘頭と、上腕骨の両側の出っぱり）に皮ふと腱が張りついて、骨の形に先細りする。
# そこで、曲げの角度に応じて、肘の先では、皮ふが骨から TIP mm の所に来て、その間の筋肉が、休めの姿勢での深さの割合のまま並ぶようにする。骨は、太さの変わるカプセル（端の場所・半径、もう1つの端・半径。元の座標、mm）でなぞる
TIP, KNOBS = 5.0, dict(
    armR=[((-231, -66, 1049), 8.5, (-187, -66, 1048), 8.5), ((-222, -70, 1042), 11, (-195, -70, 1040), 10), ((-231, -66, 1049), 7, (-212, -62, 1095), 8), ((-187, -66, 1048), 7, (-208, -62, 1095), 8), ((-210, -62, 1095), 9, (-203, -62, 1130), 9)],
    foreR=[((-206.5, -52.5, 1046), 8, (-210, -57, 1028), 10), ((-210, -57, 1028), 10, (-215, -63, 1000), 8.5), ((-215, -63, 1000), 8.5, (-222, -78, 950), 7), ((-231.5, -71, 1026), 9, (-230, -80, 995), 7)])
def moved(M, p): return (np.atleast_2d(p) @ np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0.]])) @ M[:, :3].T + M[:, 3] * 1000   # 元の座標（mm）→ 骨の表 M で動いた W（mm）
def bone_gap(M, x, k=6.0):   # 点 x（W、mm）の、骨からの遠さと、骨から離れる向き
    near, pull = 0, 0
    for bone, knobs in KNOBS.items():
        for p, r, q, e in knobs:
            p, q = moved(M[ix[bone]], [p, q]); h = np.clip((x - p) @ (q - p) / ((q - p) @ (q - p)), 0, 1)[:, None]; d = x - p - h * (q - p); l = np.linalg.norm(d, axis=1, keepdims=True) + 1e-6
            w = np.exp(-np.clip((l - r - h * (e - r)) / k, -20, 60)); near = near + w; pull = pull + w * d / l
    return -k * np.log(near[:, 0]), pull / (np.linalg.norm(pull, axis=1, keepdims=True) + 1e-9)
rest = matrices(json.load(open(D + '/poses.json'))['poses']['rest']); depth = np.maximum(at_field(weights.F, b.P), 0); f0 = np.maximum(bone_gap(rest, moved(rest[0], b.P))[0], 0); share = f0 / (f0 + depth + 1e-6)   # share: 骨の面で 0、皮ふで 1
CALM = 10.0; s_ = 6 * (CALM / H) ** 2; calm = sp.linalg.splu((sp.identity(b.N) * (1 + s_) - s_ * sp.diags(1 / np.maximum(b.deg, 1)) @ b.near).tocsc()).solve   # ずらす量を、まわり（CALM mm）とならす。骨の形のままだと、皮ふが細かくでこぼこして、輪郭の光がぎざぎざになる
def wrap(t, made):
    x = made.astype(float) * 1000; M = matrices(t); E = moved(M[ix['foreR']], weights.at['foreR'])[0]; tip = -unit(unit(moved(M[ix['armR']], weights.at['armR'])[0] - E) + unit(moved(M[ix['foreR']], weights.at['handR'])[0] - E))   # tip: 肘の先の向き
    for _ in range(3): f, u = bone_gap(M, x); on = min(1, t[ix['foreR'], 7]) * ss(-28, 4, (x - E) @ tip) * ss(85, 50, np.linalg.norm(x - E, axis=1)) * (f0 > 0); x = x + calm(u * ((TIP * share - f) * on)[:, None])
    return (x / 1000).astype(np.float32)
ts = [tables[k] for k in use]; b.save('elbow', use, np.stack([wrap(t, x) for t, x in zip(ts, b.shapes(ts))])); log('肘のお手本', len(use), '姿勢', b.N, '点')
