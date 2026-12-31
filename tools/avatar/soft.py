# 肩のまわりの重みを、お手本に合わせる（shoulder.npz）。
# 腕を大きく動かすと、重みを決まった式で配るだけでは、付け根が袋のように垂れたり、首のわきに角が立ったりする。そこで、
# 1. お手本を作る: 体の中を 6mm の升目に分け、「回ってもよいが、体積は保とうとする」弾む素材とみなし、骨の所だけを動かしたときに、つり合う形を求める
#    （升目ごとに、いまの変形にいちばん近い回転と体積を保つ形を出す → その形をつないで全体の場所を解く、のくり返し）
# 2. 姿勢ごとのお手本との差が、全部の姿勢を合わせていちばん小さくなる重みを、升目の点ごとに解く（となりの点との滑らかさも入れる）
# 使い方: python -I soft.py <このフォルダ> <OBJの場所> <作業フォルダ>（poses.mjs --train の poses.json と、weights.py の field.npz が要る。5分くらい）
import json, os, sys, time
sys.path.insert(0, sys.argv[1])
from concurrent.futures import ThreadPoolExecutor
import numpy as np
import scipy.sparse as sp
from weights import ARM, BLADE, TRUNK, Weights, four, graph, lattice, matrices, surface
from scipy.spatial import cKDTree
OBJ, D = sys.argv[2:4]; G, H = 3, 6.0; T0 = time.time()
BONES = ['spine1', 'spine2', 'chest', 'neck', 'head', 'clavR', 'sh1R', 'sh2R', 'sh3R', 'armR', 'elb1R']   # 重みを配り直す関節
if os.path.exists(D + '/shoulder.npz'): os.remove(D + '/shoulder.npz')
weights = Weights(OBJ, D); toW = lambda v: np.stack([v[:, 0], v[:, 2], -v[:, 1]], 1) / 1000   # 元の座標（mm）→ 体のデータの座標（m）

poses = {k: matrices(t) for k, t in json.load(open(D + '/poses.json'))['poses'].items() if k != 'rest'}

# ---------- 升目と、骨の所 ----------
_, P, r, c, ax = lattice(weights.F, G); S = weights.at['armR']; far = np.linalg.norm((P - S) * [1, 1, .85], axis=1)
comp = sp.csgraph.connected_components(graph(r, c, len(P)), directed=False)[1]; keep = (far < 268) & (comp == np.bincount(comp).argmax())
new = -np.ones(len(P), int); new[keep] = np.arange(keep.sum()); m = keep[r] & keep[c]; P, far, r, c, ax = P[keep], far[keep], new[r[m]], new[c[m]], ax[m]; N = len(P)
near = graph(r, c, N); deg = np.asarray(near.sum(1)).ravel(); W0 = weights(P); tree = cKDTree(P); lab = np.zeros(N, int)
for ids, k in ((TRUNK, 1), (BLADE, 2), (ARM[:1], 3)):
    for i in ids: d, j = tree.query(surface(OBJ, i, 6), distance_upper_bound=H * 0.75); lab[j[np.isfinite(d)]] = k
goal = W0.copy(); trunk = (lab == 1) | (np.abs(P[:, 0]) < H * 0.75); goal[trunk] = 0; goal[trunk, :6] = weights.trunk(P[trunk]); goal[lab == 2] = 0; goal[lab == 2, weights.ix['clavR']] = 1
hold = np.zeros((N, 3)); hold[lab == 1] = 3; hold[lab == 2] = 12; hold[lab == 3] = 60   # 骨にどれだけ固く付くか（あばらと肩甲骨は、少しすべる）
hold[np.abs(P[:, 0]) < H * 0.75, 0] = 60; hold[(lab == 1) & (np.abs(P[:, 0]) < 45) & (P[:, 1] > -90)] = 60; hold[far > 250] = 60   # 正中・背骨・範囲の端は動かさない
X = np.c_[toW(P), np.ones(N)]; bend = lambda M, W: np.einsum('nb,bij,nj->ni', W, M, X, optimize=True)

# ---------- お手本 ----------
diff = []   # 軸ごとの、となりとの差（変形の見積もり）
for k in range(3):
    m = ax == k; a, b = r[m], c[m]; o = np.ones(len(a)); n = np.bincount(np.r_[a, b], minlength=N); diff.append((sp.diags(1 / np.maximum(n, 1) / H * 1000) @ sp.csr_matrix((np.r_[o, o, -o, -o], (np.r_[a, b, a, b], np.r_[b, b, a, a])), shape=(N, N)), n == 0))
def shape(M):
    x, to = bend(M, W0), bend(M, goal); A = 2 * deg[:, None] + hold; mul = lambda y: A * y - 2 * (near @ y); prev = None
    for _ in range(26):
        F = np.stack([d @ x for d, _ in diff], 2)
        for k in range(3):   # となりのない向きは、ほかの2つから補う
            e = diff[k][1]; w = np.cross(F[e][:, :, (k + 1) % 3], F[e][:, :, (k + 2) % 3]); F[e, :, k] = w / (np.linalg.norm(w, axis=1, keepdims=True) + 1e-9)
        U, s, Vt = np.linalg.svd(F); flip = np.sign(np.linalg.det(U) * np.linalg.det(Vt)); U[:, :, 2] *= flip[:, None]; s[:, 2] *= flip
        q = np.clip(s, 0.15, 3); q = np.clip(q * np.clip(q.prod(1), 0.05, 20)[:, None] ** (-1 / 3), 0.4, 2.5)   # 体積を元どおりにした伸び縮み
        T = U @ Vt + (U * q[:, None, :]) @ Vt; d = 0.5 * H / 1000 * (T[r, :, ax] + T[c, :, ax]); b = hold * to; np.add.at(b, c, d); np.add.at(b, r, -d)
        e = b - mul(x); z = e / A; p = z.copy(); rz = (e * z).sum(0)
        for _ in range(10): Ap = mul(p); a = rz / ((p * Ap).sum(0) + 1e-30); x += a * p; e -= a * Ap; z = e / A; n = (e * z).sum(0); p = z + n / (rz + 1e-30) * p; rz = n
    return x
def error(M):   # 関節ごとに「その関節だけに付いたときの、お手本からのずれ」（mm）。重みを掛けて足すと、全体のずれになる
    e = ((np.einsum('bij,nj->nbi', M[[weights.ix[b] for b in BONES]], X) - shape(M)[:, None]) * 1000).astype(np.float32); return np.einsum('nbi,nci->nbc', e, e)
with ThreadPoolExecutor(3) as run: E = sum(run.map(error, poses.values())) / len(poses)
print('お手本', len(poses), '姿勢', N, '点', round(time.time() - T0), '秒', flush=True)

# ---------- 重み（0以上・合計1・4つまで）: ずれの2乗 ＋ となりとの差 ＋ もとの重みとの差 を、いちばん小さく ----------
def simplex(v): u = -np.sort(-v, 1); s = np.cumsum(u, 1) - 1; k = (u - s / np.arange(1, v.shape[1] + 1) > 0).sum(1); return np.maximum(v - (s[np.arange(len(v)), k - 1] / k)[:, None], 0)
B = W0[:, [weights.ix[b] for b in BONES]]; B /= np.maximum(B.sum(1, keepdims=True), 1e-6); size = lambda w: np.sqrt(np.maximum(np.einsum('ni,nij,nj->n', w, E, w), 0))
SMOOTH, STAY = 60.0, 2.0; rho = 0.15 * np.einsum('nii->n', E) / len(BONES) + SMOOTH * 3
inv = np.linalg.inv(E + np.eye(len(BONES)) * (SMOOTH * deg + STAY + rho)[:, None, None]).astype(np.float32); w = B.copy(); u = np.zeros_like(w)
for i in range(600):
    x = np.einsum('nij,nj->ni', inv, (SMOOTH * (near @ w) + STAY * B + rho[:, None] * (w - u)).astype(np.float32)); w = simplex(x + u) if i < 300 else four(simplex(x + u)); u = np.clip(u + x - w, -.5, .5)
print('お手本とのずれ（mm。平均・95%点）', [(round(size(q).mean(), 2), round(np.percentile(size(q), 95), 1)) for q in (B, w)])
fade = np.clip((248 - far) / 40, 0, 1)[:, None]; dW = np.zeros_like(W0); dW[:, [weights.ix[b] for b in BONES]] = w; dW = (dW - W0) * fade * fade * (3 - 2 * fade)
np.savez(D + '/shoulder.npz', P=P, r=r, c=c, H=H, dW=dW.astype(np.float32), bones=list(weights.ix)); print(round(time.time() - T0), '秒')
