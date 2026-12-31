# フォーム用の体の、頂点の重み（1つの頂点に、関節4つまで）。
# 1. 体の中を 4mm の升目にして、本物の骨を固定点に、「胴・鎖骨と肩甲骨・腕・脚」のどれに属するかを、熱の広がりで解く。
#    皮ふ・筋肉・芯のどれも同じ場から読むので、曲げても互いに食い違わない。正中は胴だけにする（左右の継ぎ目が裂けない）
# 2. 肩と、股の後ろと横は、1の場を「胴 → 補助の関節 → 腕（脚）」の並びに置き換える。股の前と内は、骨盤に付いたまま太ももと同じ向きに回る関節へ付ける（hips）。肘・膝・手首・足首・指・背骨は、骨の軸に沿って分ける
# 3. 肩のまわりは、soft.py が計算したお手本に合わせた分（shoulder.npz）を足す
# 使い方: python -I weights.py <このフォルダ> <OBJの場所> <作業フォルダ>             form.npz（carve.py）から 1 の場を解いて field.npz に残す
#         python -I weights.py <このフォルダ> <OBJの場所> <作業フォルダ> <メッシュ>  build.py の出力の重みだけを、付け直す
import json, os, sys
if __name__ == '__main__': sys.path.insert(0, sys.argv[1])
import numpy as np
from scipy import ndimage as ndi
from scipy.spatial import cKDTree
import scipy.sparse as sp, scipy.sparse.linalg as spl
from objio import load_obj

TRUNK = 'FJ3154 FJ3155 FJ3156 FJ3157 FJ3158 FJ3159 FJ3160 FJ3161 FJ3162 FJ3163 FJ3164 FJ3165 FJ3166 FJ3167 FJ3168 FJ3169 FJ3170 FJ3171 FJ3172 FJ3173 FJ3174 FJ3175 FJ3176 FJ3177 FJ3152 FJ3393 FJ3330 FJ3331 FJ3332 FJ3334 FJ3336 FJ3338 FJ3340 FJ3342 FJ3344 FJ3346 FJ3347 FJ3348 FJ3289 FJ3309 FJ3386 FJ3380 FJ3200 FJ3392 FJ3375 FJ3290 FJ3178 FJ3153'.split()
BLADE = 'FJ3362 FJ3384'.split()   # 鎖骨・肩甲骨
ARM = 'FJ3368 FJ3349 FJ3391 FJ3361 FJ3367 FJ3374 FJ3382 FJ3383 FJ3388 FJ3389 FJ3390 FJ3350 FJ3352 FJ3354 FJ3356 FJ3358'.split()
LEG = 'FJ3365 FJ3381 FJ3387 FJ3366 FJ3385 FJ3360'.split()
THUMB = 'FJ3350 FJ3327 FJ3198'.split()
PALM = 'FJ3361 FJ3367 FJ3374 FJ3382 FJ3383 FJ3388 FJ3389 FJ3390 FJ3352 FJ3354 FJ3356 FJ3358'.split()
FINGERS = dict(idx='FJ3193', mid='FJ3196', rng='FJ3197', lit='FJ3194')   # 指の先の骨
TOES = 'FJ3310 FJ3319 FJ3320 FJ3321 FJ3324'.split()
PATELLA = 'FJ3381'
HIPBONE = 'FJ3152'
BUTTOCK = [0, 15, 30, 50, 75, 100, 130], [775, 762, 748, 737, 717, 700, 690]   # 大臀筋の下の縁の線。正中から外へ（mm）と、高さ（mm）
GRAD = 160.0   # _GRT・_GRB が 1 のときの、重みの変わり方（1m あたり）。src/avatar/skin.ts と同じ
FIX = 0.254    # _FIX が 1 のときの、補正の形のずれ（m。1目盛りが 2mm）。同じ
lo = np.array([-346., -262., -92.]); h = 2.0   # 体の中の場（中が正）の、原点と升目（mm）
def ss(a, b, x): t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def unit(a): return a / np.linalg.norm(a)
def at_field(F, p): return ndi.map_coordinates(F, ((p - lo) / h).T, order=1, mode='nearest')
def inward(F, v, depth, reach=4, out=0):
    """皮ふから depth より浅い点を、その深さまで中へ動かす。せまいすき間の、向こう側の値を読まないため。out を付けると、深い点を外へも動かす"""
    q = v.copy()
    for _ in range(3):
        g = np.stack([at_field(F, q + 3 * e) - at_field(F, q - 3 * e) for e in np.eye(3)], 1); g /= np.linalg.norm(g, axis=1, keepdims=True) + 1e-6
        q += g * np.clip(depth - at_field(F, q), -out, reach)[:, None]
    return q
KNOB = np.array([[-236, -64, 1047], [-208, -50, 1042], [-181, -64, 1046.]])   # 肘の骨の出っぱり: 外・後ろ（肘頭）・内
def knob(x, y, z):   # 肘の骨の出っぱりをつないだ線からの遠さ（mm）
    def seg(a, e): t = np.clip(sum((q - o) * k for q, o, k in zip((x, y, z), a, e)) / (e @ e), 0, 1); return np.sqrt(sum((q - o - t * k) ** 2 for q, o, k in zip((x, y, z), a, e)))
    return np.minimum(seg(KNOB[0], KNOB[1] - KNOB[0]), seg(KNOB[1], KNOB[2] - KNOB[1]))
def bony(F, v, core):
    """肘の先の、曲げきったときのお手本を読む場所。伸ばしている間は、筋肉がひとつづきに見え、曲げるほど、骨を包む芯が筋肉の上へ出てくる（筋肉のままだと、引きのばされて、裂けたリボンと穴に見える）。
    芯は、骨の出っぱりのそばほど皮ふの近く（5.5mm 内側。3.5mm だと、深く曲げたとき、とがった先で皮ふの外へ出て、輪郭の光が欠ける）へ上げ、筋肉は、その 5mm 下へもぐらせる"""
    k = knob(*v.T); d = at_field(F, v); t = 5.5 + np.maximum(k - 16, 0) ** 2 / 45; to = np.maximum(np.minimum(d, t) - np.maximum(8 - np.abs(d - t), 0) ** 2 / 32, 4.6) if core else d + np.maximum(t + 5 - d, 0) * ss(36, 26, k)
    return np.where(((k < 45) & (v[:, 0] < -160))[:, None], inward(F, v, to, 8, 8), v)
def under(D, V, F):
    """わきの後ろで、ほかの筋肉のすぐ下（4mm まで）にある点を、中へ入れる量（mm）。補正の形は 2mm きざみなので、1mm しか離れていない筋肉は、腕を上げると入れかわって、点々と出る"""
    g = np.fromfile(D + '/muscles.reg', np.uint8).reshape(-1, 4)[:, 2]; k = ss(1, .7, np.linalg.norm((V - [-122, -5, 1215]) / [60, 50, 90], axis=1)); on = np.where(k > 0)[0]; f = F[(k[F] > 0).all(1)]
    b = np.array([[i, j, 4 - i - j] for i in range(5) for j in range(5 - i)]) / 4; T = V[f]; n = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]); n = np.repeat(n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-9), len(b), 0); T = np.einsum('kb,nbi->nki', b, T).reshape(-1, 3)
    d, i = cKDTree(T).query(V[on], k=60); d = np.where(g[np.repeat(f[:, 0], len(b))[i]] == g[on, None], 99, d); m = d.argmin(1)[:, None]; d, i = (np.take_along_axis(v, m, 1)[:, 0] for v in (d, i))
    out = np.zeros_like(V); out[on] = -n[i] * (2 * k[on] * ss(4, 2.5, d) * (((V[on] - T[i]) * n[i]).sum(1) < .3))[:, None]; return out
def matrices(t):   # skin.ts の表（回転 x,y,z,w と移動）→ 3×4 の行列
    t = np.array(t).reshape(-1, 8); x, y, z, w = t[:, :4].T
    R = np.stack([1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)], 1).reshape(-1, 3, 3)
    return np.concatenate([R, t[:, 4:7, None]], 2)
def blend(t, j, w):
    """骨の回転を重みで混ぜた向き（src/avatar/skin.ts の bend の turn。j は重みの大きい順）へ、点を回す関数と、戻す関数"""
    o = t[j, :4]; o = (o * (w * np.where((o * o[:, :1]).sum(2) < 0, -1, 1))[..., None]).sum(1); o /= np.linalg.norm(o, axis=1, keepdims=True)
    return [lambda v, q=q: v + 2 * np.cross(q[:, :3], np.cross(q[:, :3], v) + q[:, 3:] * v) for q in (o, o * [-1, -1, -1, 1])]
GAP = {'thighR': .014, 'shinR': .010}   # 曲げた股と膝で、皮ふを筋肉へ寄せる近さ（m）。体のほかの所と同じくらい。股は、座ると座面に触れる所なので、少し厚めに残す（10mm まで寄せると、お尻が座面から 1cm 浮く）
FOLDED = 'squat hinge lunge split press crunch curlLeg thrust'.split()   # そのお手本を作る姿勢
def bent(t, V, j, w, fix=None):
    """表 t で曲げた点（W の m）。V は元の座標（mm）、fix は _FIX"""
    y = np.einsum('ni,nijk,nk->nj', w, matrices(t)[j], np.c_[V[:, 0], V[:, 2], -V[:, 1], np.full(len(V), 1000.0)] / 1000)
    if fix is None: return y
    on = fix[:, 3].astype(int); return y + blend(t, j, w)[0](fix[:, :3] / 127 * FIX) * (t[on, 7] * (on > 0))[:, None]
def dots(T, step):
    """三角形（n×3×3）を、どの辺の向きにも step より細かい点で埋める"""
    k = np.clip(np.ceil(np.linalg.norm(T - T[:, [1, 2, 0]], axis=2).max(1) / step), 1, 12).astype(int); out = [T.reshape(-1, 3)]
    for n in np.unique(k): g = np.array([[i, j, n - i - j] for i in range(n + 1) for j in range(n + 1 - i)]) / n; out.append(np.einsum('kb,nbi->nki', g, T[k == n]).reshape(-1, 3))
    return np.vstack(out)
def surface(OBJ, i, step):   # 骨の表面を、およそ step（mm²）に1つの点で埋める
    v, f = load_obj(os.path.join(OBJ, i + '.obj')); tri = v[f]; a = np.linalg.norm(np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]), axis=1) / 2
    rng = np.random.default_rng(1); m = max(400, int(a.sum() / step)); c = rng.choice(len(f), m, p=a / a.sum()); u = rng.random((m, 2)); u = np.where(u.sum(1, keepdims=True) > 1, 1 - u, u)
    return np.vstack([v, tri[c, 0] + u[:, :1] * (tri[c, 1] - tri[c, 0]) + u[:, 1:] * (tri[c, 2] - tri[c, 0])])
def lattice(F, G):
    """場 F を、G 升ぶんずつまとめた格子にする。返り値: 点の番号の表・点の場所・となりどうし（間が切れている組は除く）の番号と軸"""
    H = G * h; n = [s // G for s in F.shape]; org = lo + (G - 1) * h / 2
    inside = (F[:n[0] * G, :n[1] * G, :n[2] * G].reshape(n[0], G, n[1], G, n[2], G) > 0).mean((1, 3, 5)) >= 0.5; inside &= (org[0] + H * np.arange(n[0]) < H * 0.55)[:, None, None]
    ix = np.argwhere(inside); P = org + H * ix; idx = -np.ones(n, np.int64); idx[tuple(ix.T)] = np.arange(len(ix)); r, c, ax = [], [], []
    for k in range(3):
        a = [slice(None)] * 3; b = [slice(None)] * 3; a[k] = slice(0, -1); b[k] = slice(1, None); p, q = idx[tuple(a)], idx[tuple(b)]; m = (p >= 0) & (q >= 0); p, q = p[m], q[m]
        m = np.min([at_field(F, P[p] + H * t * np.eye(3)[k]) for t in np.linspace(0, 1, 5)], 0) > -0.2; r.append(p[m]); c.append(q[m]); ax.append(np.full(m.sum(), k))
    return ix, P, *map(np.concatenate, (r, c, ax))
def graph(r, c, n): return sp.csr_matrix((np.ones(2 * len(r)), (np.r_[r, c], np.r_[c, r])), shape=(n, n))
def around(F, n):   # 頂点ごとの、となりの頂点の平均を出す行列
    e = np.unique(np.sort(np.vstack([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]), 1), axis=0); link = graph(*e.T, n); return sp.diags(1 / np.maximum(np.asarray(link.sum(1)).ravel(), 1)) @ link
def slit(v):   # 皮ふの、わきの切れ目の前の端ほど 1
    a, b = np.array([-175., -131, 1263]), np.array([-165., -140, 1244]); t = np.clip((v - a) @ (b - a) / ((b - a) @ (b - a)), 0, 1)[:, None]; return ss(50, 24, np.linalg.norm(v - a - t * (b - a), axis=1))

def solve(OBJ, F, out):
    G = 2; H = h * G; ix, P, r, c, _ = lattice(F, G); N = len(P); W = graph(r, c, N); deg = np.asarray(W.sum(1)).ravel(); lab = np.zeros(N, int)
    n = tuple(s // G for s in F.shape); org = lo + (G - 1) * h / 2; idx = -np.ones(n, np.int64); idx[tuple(ix.T)] = np.arange(N)
    sit = np.zeros(N, bool)
    for ids, k in ((TRUNK, 1), (BLADE, 2), (ARM, 3), (LEG, 4)):
        for i in ids:
            s = surface(OBJ, i, 3); q = np.round((s - org) / H).astype(int); m = np.all((q >= 0) & (q < n), 1); j = idx[tuple(q[m].T)]; lab[j[j >= 0]] = k
            if i == HIPBONE: s = s[m][j >= 0]; sit[j[j >= 0][(s[:, 1] > -72) & (s[:, 2] < 795)]] = True
    lab[(np.abs(P[:, 0]) < 4.1) & (P[:, 2] > 735)] = 1   # 正中は胴（股より下は、左右の太ももが触れているだけ）
    nc, comp = sp.csgraph.connected_components(W, directed=False); keep = comp == np.bincount(comp).argmax()   # つながっていない小さな島は使わない
    K = np.where(lab > 0, 8.0, 1e-5)   # 骨は、ほぼ固定
    A = sp.diags(deg + K) - W; M = sp.diags(1 / (deg + K)); sol = []
    for k in (2, 3, 4): x, info = spl.cg(A, K * (lab == k), rtol=1e-5, maxiter=4000, M=M); assert info == 0; sol.append(np.clip(x, 0, 1))
    # おしりの外側（大臀筋と皮ふ）の、脚の割合: 座骨の上をすべるので、座骨には固定しない（固定すると、深く曲げたとき、おしりが玉のようにぶら下がる）
    K = np.where((lab > 0) & ~sit, 8.0, 1e-5); x, info = spl.cg(sp.diags(deg + K) - W, K * (lab == 4), rtol=1e-5, maxiter=4000, M=sp.diags(1 / (deg + K))); assert info == 0; sol.append(np.clip(x, 0, 1))
    # 少しならして、骨のきわで急に変わらないようにする（体の中だけで広げる。幅は約2cm）
    B = sp.identity(N, format='csr') + (18.0 / H) ** 2 / 2 * (sp.diags(deg) - W); MB = sp.diags(1 / B.diagonal())
    sol = [np.clip(spl.cg(B, x, x0=x, rtol=1e-5, maxiter=500, M=MB)[0], 0, 1) for x in sol]
    vol = np.zeros(n + (4,), np.float32); vol[tuple(ix[keep].T)] = np.stack(sol, 1)[keep]; ok = np.zeros(n, bool); ok[tuple(ix[keep].T)] = True
    i2 = ndi.distance_transform_edt(~ok, return_distances=False, return_indices=True)
    np.savez(out, vol=vol[tuple(i2)], org=org, H=H); print('升目', N, '使う', int(keep.sum()))

def spline(s, n):
    """並んだ n 個の関節に、位置 s（0 が最初だけ、n-1 が最後だけ）の重みを、2次の B スプラインで配る"""
    t = np.clip(np.asarray(s, float), 0, n - 1) * (n / (n - 1)) - 0.5; w = np.zeros((len(t), n)); i = np.floor(t + 0.5).astype(int); f = t - i
    for d, b in ((-1, 0.5 * (0.5 - f) ** 2), (0, 0.75 - f ** 2), (1, 0.5 * (0.5 + f) ** 2)): np.add.at(w, (np.arange(len(t)), np.clip(i + d, 0, n - 1)), b)
    return w

def four(w):
    """大きい4つだけを残す。5番目の大きさを引いてから落とすと、残す組が変わる所でも、重みが急に変わらない"""
    w = np.maximum(w - np.sort(w, 1)[:, -5:-4], 0); return w / w.sum(1, keepdims=True)

class Sampler:
    """格子の点の値を、好きな場所で読む（まわりの点から、1次式まで正確に）。切れ目の向こうの点は使わない"""
    def __init__(self, F, P, r, c, H): self.F, self.P, self.H, self.tree = F, P, H, cKDTree(P); self.near = graph(r, c, len(P)) + sp.identity(len(P), format='csr')
    def __call__(self, v):
        n = len(v); i = self.tree.query(inward(self.F, v, self.H * 0.9, 5))[1]; S = sp.csr_matrix((np.ones(n), (np.arange(n), i)), shape=(n, len(self.P)))
        for _ in range(3): S = S @ self.near; S.data[:] = 1
        S = S.tocoo(); a, b = S.row, S.col; d = (self.P[b] - v[a]) / self.H; w = np.exp(-0.55 * (d ** 2).sum(1)) + 1e-9; ph = np.c_[np.ones(len(a)), d]
        M = np.stack([np.stack([np.bincount(a, w * ph[:, i] * ph[:, j], n) for j in range(4)], 1) for i in range(4)], 1); M += (np.eye(4) * [1e-4, 2e-2, 2e-2, 2e-2]) * M[:, :1, :1]
        l = np.linalg.solve(M, np.eye(4)[None, :, :1].repeat(n, 0))[..., 0]; return sp.csr_matrix(((l[a] * ph).sum(1) * w, (a, b)), shape=S.shape)

class Weights:
    def __init__(self, OBJ, D):
        """D: 作業フォルダ（poses.json・form.npz・field.npz。あれば shoulder.npz）"""
        d = json.load(open(D + '/poses.json')); self.ix = {b: i for i, b in enumerate(d['bones'])}; self.n = len(self.ix); self.folded = [np.array(d['poses'][p]).reshape(-1, 8) for p in FOLDED]
        self.at = {b: np.array([x, -(z + .0788), y - .078]) * 1000 for b, (x, y, z) in zip(d['bones'], d['rest'])}   # W（m）→ 元の座標（mm）
        z = np.load(D + '/field.npz'); self.vol, self.org, self.H = z['vol'], z['org'], float(z['H']); self.F = np.load(D + '/form.npz')['F']
        V = lambda i: load_obj(os.path.join(OBJ, i + '.obj'))[0]
        self.palm = cKDTree(np.vstack([V(i) for i in PALM])); self.thumb = cKDTree(np.vstack([V(i) for i in THUMB])); self.patella = cKDTree(V(PATELLA))
        def end(i, j): p = V(i); return p[((p - j) @ (p.mean(0) - j)).argmax()]   # 骨の、関節 j から遠い方の端
        self.tips = {k: end(i, self.at[k + 'CR']) for k, i in FINGERS.items()}; self.thumbtip = end(THUMB[2], self.at['thuCR'])
        self.toe = np.array([(lambda p: p[p[:, 1] > p[:, 1].max() - 3].mean(0))(V(i)) for i in TOES])
        self.fix = None; self.made = []   # made: 補正の形のもと（格子を読む関数・姿勢ごとの骨の表とお手本・範囲（0〜1）を出す関数・効き具合を持つ関節）
        for name, center, reach, bone in (('shoulder', 'armR', 248, 'clavR'), ('elbow', 'foreR', 132, 'foreR')):
            if not os.path.exists(D + '/%s.npz' % name): continue
            z = np.load(D + '/%s.npz' % name); far = lambda v, c=self.at[center], r=reach: ss(r, r - 40, np.linalg.norm((v - c) * [1, 1, .85], axis=1))
            self.made.append((Sampler(self.F, z['P'], z['r'], z['c'], float(z['H'])), [(np.array(d['poses'][str(k)]).reshape(-1, 8), x) for k, x in zip(z['names'], z['made'])], far, self.ix[bone]))
        if os.path.exists(D + '/shoulder.npz'):
            z = np.load(D + '/shoulder.npz'); assert list(z['bones']) == list(self.ix), '関節が変わったので、soft.py をやり直す'
            self.fix = Sampler(self.F, z['P'], z['r'], z['c'], float(z['H'])), z['dW']
    def cluster(self, v):   # 皮ふから中へ少し入った所の値を読む
        c = ((inward(self.F, v, 6.0) - self.org) / self.H).T; return np.stack([ndi.map_coordinates(self.vol[..., k], c, order=1, mode='nearest') for k in range(4)], 1)
    def trunk(self, v):   # 胴: 背骨の関節ごとに、少し傾けた面で分ける（肋骨とあごは前下がり）。おなかの側は、丸めたときに1か所で折れないように、広く分ける
        def plane(z0, y0, tilt, wid, front=0): w = wid + front * ss(0, 90, y0 - v[:, 1]); return ss(-w, w, (v[:, 2] - z0 + (y0 - v[:, 1]) * tilt) / np.sqrt(1 + tilt * tilt))
        b = [plane(945, -83, .05, 50, 45), plane(1063, -83, .25, 56, 40), plane(1224, -46, .72, 64), plane(1376, -62, .62, 38), plane(1468, -66, .58, 26)]
        trunk = np.ones((len(v), 6))
        for i in range(6):
            for j in range(5): trunk[:, i] *= b[j] if j < i else (1 - b[j]) if j == i else 1
        return trunk
    def hips(self, v, L, G, skin):
        """脚の付け根（下の flex）。おしりのまわりでは、皮ふと同じ動き（座骨の上をすべる）と、もも裏の筋肉の動き（座骨に付いたまま）を、大臀筋の下の縁をまたいで、なだらかに混ぜる。
        層ごとに分けると、前に倒れたとき、大臀筋の縁だけが浮いて、左右の間に穴、もも裏との間に段ができる"""
        H = self.at['thighR']; psi = np.degrees(np.arctan2(H[0] - v[:, 0], H[1] - v[:, 1]))
        low = np.interp(-v[:, 0], *BUTTOCK); o = np.where(skin, 1, ss(-90, 60, v[:, 2] - low) * (1 - ss(-85, -50, psi) * (1 - ss(70, 105, psi))))[:, None]
        return o * self.flex(v, L, G, True) + (1 - o) * self.flex(v, L, G, False)
    def flex(self, v, L, G, outer):
        """脚の付け根。返り値は、胴・hip1〜3・thigh・asis・pubis・isch の割合
        おしりと横: 熱の場（L。大臀筋と皮ふは G）のとおりに、股関節のまわりへ巻きつけるように、少しずつ回す
        前と、付け根より下: 付け根の線（前は鼠径部、内は恥骨から座骨）で骨盤から切りかえる。その線は骨盤に付いたまま（asis・pubis・isch）、膝へ向かって少しずつ太ももの骨に付ける。
        こうすると、筋肉と皮ふが付け根で折りたたまれず、太ももの全体で均等に縮む・のびる
        線は、骨盤の前の角から外では、股関節の中心へ向かって下げ、広く曲げる（中心より前にある面は、せまく曲げると裏返る）"""
        H = self.at['thighR']; l, f, u = H[0] - v[:, 0], H[1] - v[:, 1], v[:, 2] - H[2]; t = np.clip(-u / 419, 0, 1); psi = np.degrees(np.arctan2(l + 14.5 * t, f + 7.3 * t)); z = np.zeros(len(v))   # 外・前・上（mm）と、太ももの軸のまわりの向き（0 = 前、90 = 外、±180 = 後ろ、-90 = 内）
        mid = -v[:, 0]
        G = G + (np.clip((G - .03) / .97, 0, 1) ** .55 - G) * ss(105, 150, np.abs(psi)) * ss(70, 0, u) * ss(5, 45, mid)
        wrap = np.pad(spline(4 * np.where(outer, G, L), 5), ((0, 0), (0, 3)))
        side, inner, near = ss(0, 40, psi), ss(-150, -115, psi) * ss(-20, -60, psi), np.clip(f / 60, 0, 1)   # 横・内もも・股関節の中心よりどれだけ前か
        fold = outer * ss(-60, -20, psi) * (1 - side)   # 皮ふの前。広く曲げて裏返りをなくし、その分だけ下げる（腹の筋肉が、皮ふを突き抜けないように）
        ring = np.interp(psi, [-180, -120, -90, -47, -20, 0, 20, 35, 180], [-50, -45, -33, -12, 17, 35, 54, 66, 66]) * (1 - side) + 65 * near * side - 40 * fold; wide = 18 + 90 * side + 50 * fold + 25 * inner   # 付け根の線の高さと、曲げる幅（mm）
        w = np.clip((ring - u) / wide / 2 + .5, 0, 1) * ss(125, 85, u); t = np.clip((u + 300) / (ring + 300), 0, 1); a = np.where(t < .3, t * t / .6, t - .15) / .85 * (1 - .35 * inner)   # a: 骨盤に付く強さ。付け根の線で 1、太ももの真ん中より下で 0
        lin, b = np.clip((l + 61) / 99, 0, 1), np.clip((f + 38) / 88, 0, 1)   # 鼠径部の線（恥骨 → 骨盤の前の角）と、恥骨の下の枝（座骨 → 恥骨）の、どのあたりか
        A = lin * np.where(psi > 0, 1 - side + side * near, ss(0, 40, f)); B = np.where(psi > 0, (1 - lin) * (1 - ss(20, 60, psi)), (1 - A) * b); C = np.where(psi > 0, ss(105, 160, psi), (1 - A) * (1 - b))
        slide = np.stack([1 - w, z, z, z, w * (1 - a * (A + B + C)), w * a * A, w * a * B, w * a * C], 1)
        back = (1 - np.where(outer, ss(-80, -40, psi), ss(-160, -125, psi)) * (1 - ss(70, 105, psi))) * (1 - np.where(outer, 0, ss(-30, -80, u)))   # おしりと横
        k = ((1 - back) * np.maximum(ss(5, 35, mid), ss(-55, -85, u)))[:, None]   # 正中は、左右の継ぎ目が裂けないように、熱の場のまま
        return k * slide + (1 - k) * wrap
    def base(self, v, skin=False):
        n = len(v); W = np.zeros((n, self.n)); at = self.at; R = lambda k: self.ix[k + 'R']
        C, A, L, G = self.cluster(v).T; trunk = self.trunk(v)
        # ---- 肩: 胴 → 鎖骨 → 中間3つ → 上腕。股: 胴 → 中間3つ → 太もも ----
        leg = (L > A)[:, None]; sA = spline(C + 5 * A, 6) * ~leg; sL = self.hips(v, L, G, skin) * leg
        for i, k in enumerate(('pelvis', 'spine1', 'spine2', 'chest', 'neck', 'head')): W[:, self.ix[k]] += (sA[:, 0] + sL[:, 0]) * trunk[:, i]
        for i, k in enumerate(('clav', 'sh1', 'sh2', 'sh3')): W[:, R(k)] += sA[:, i + 1]
        for i, k in ((1, 'hip1'), (2, 'hip2'), (3, 'hip3'), (5, 'asis'), (6, 'pubis'), (7, 'isch')): W[:, R(k)] += sL[:, i]
        def hinge(root, mid, end, zone):   # 真ん中の関節の前後 zone（mm）で、5つに分ける
            nb = unit(unit(mid - root) + unit(end - mid)); return spline(4 * np.clip(((v - mid) @ nb) / (2 * zone) + 0.5, 0, 1), 5)
        # ---- 腕に沿って: 肘 → 前腕のひねり → 手首。曲がる内側（前）ほど、広い範囲で曲げる ----
        S, E, H_ = at['armR'], at['foreR'], at['handR']; el = hinge(S, E, H_, 46 + 16 * np.clip((E[1] - v[:, 1]) / 40, -1, 1)) * sA[:, 5:]
        for i, k in enumerate(('elb1', 'elb2', 'elb3')): W[:, R(k)] += el[:, i + 1]
        # 上腕のひねり: 肩の先で 0、骨の長さの 68% で全部
        roll = spline(np.interp(((v - S) @ unit(E - S)) / np.linalg.norm(E - S), [0.02, 0.68], [0, 4]), 5) * el[:, :1]
        for i, k in enumerate(('at0', 'at1', 'at2', 'at3', 'arm')): W[:, R(k)] += roll[:, i]
        q = ((v - E) @ unit(H_ - E)) / np.linalg.norm(H_ - E)
        fs = spline(np.interp(q, [0.10, 0.30, 0.50, 0.70, 0.86, 1.0, 1.10], range(7)), 7) * el[:, 4:]; hand = fs[:, 6]
        for i, k in enumerate(('fore', 'tw1', 'tw2', 'tw3', 'wr1', 'wr2')): W[:, R(k)] += fs[:, i]
        # ---- 手: 甲と手のひら → いちばん近い指の、付け根・真ん中・先 ----
        def seg(a, b): k = np.clip(((v - a) @ (b - a)) / ((b - a) @ (b - a)), 0, 1); return np.linalg.norm(v - a - k[:, None] * (b - a), axis=1)
        def along(j, wide):   # 関節の並び j（付け根・真ん中・先・指の先）の、曲がる所の前後 wide（mm）で分ける
            d = [unit(b - a) for a, b in zip(j, j[1:])]; f = [ss(-w, w, (v - p) @ unit(a + b)) for p, a, b, w in zip(j, d[:1] + d, d, wide)]
            return [1 - f[0], f[0] * (1 - f[1]), f[0] * f[1] * (1 - f[2]), f[0] * f[1] * f[2]]
        digits = {k: [at[k + x + 'R'] for x in 'ABC'] + [tip] for k, tip in self.tips.items()}
        far = np.stack([np.min([seg(j[0] - 50 * unit(j[1] - j[0]), j[1]), seg(j[1], j[2]), seg(j[2], j[3])], 0) for j in digits.values()], 1)   # 甲の骨から先の、指ごとの近さ
        dp, dt = np.minimum(self.palm.query(v)[0], far.min(1)), self.thumb.query(v)[0]; thumb = hand * ss(-0.35, 0.55, (dp - dt) / (dp + dt + 1e-6)) * ss(8, -14, v[:, 2] - at['thuAR'][2])
        for i, (k, j) in enumerate(digits.items()):
            for bone, w in zip(('hand', k + 'A', k + 'B', k + 'C'), along(j, (10, 8, 6))): W[:, R(bone)] += (hand - thumb) * (far.argmin(1) == i) * w
        t = along([at['thuAR'], at['thuBR'], at['thuCR'], self.thumbtip], (1, 9, 7))
        for bone, w in (('thuA', t[0] + t[1]), ('thuB', t[2]), ('thuC', t[3])): W[:, R(bone)] += thumb * w
        # ---- 脚に沿って: 膝 → 足首 → つま先。膝の皿は、形を保つ ----
        P, K_, N_ = at['thighR'], at['shinR'], at['footR']; kn = hinge(P, K_, N_, 58 + 16 * np.clip((v[:, 1] - K_[1]) / 50, -1, 1))
        pat = ss(26, 8, self.patella.query(v)[0])[:, None]; kn = (kn * (1 - pat) + np.array([0, 0, 1.0, 0, 0]) * pat) * sL[:, 4:5]
        for i, k in enumerate(('thigh', 'kne1', 'kne2', 'kne3')): W[:, R(k)] += kn[:, i]
        d = v - N_; f = ss(-34, 30, -0.9 * d[:, 2] - np.where(d[:, 1] < 0, 0.45, -0.1) * d[:, 1])   # 前は甲の付け根、後ろはかかとの骨のすぐ上で分ける（かかとがすねに引かれると、つま先を伸ばしたとき、とがる）
        to = ss(-10, 13, np.interp(-v[:, 0], -self.toe[:, 0], self.toe[:, 1]) - v[:, 1]) * ss(20, 0, v[:, 2])
        for k, w in (('shin', 1 - f), ('foot', f * (1 - to)), ('toes', f * to)): W[:, R(k)] += kn[:, 4] * w
        W = np.clip(W, 0, None); return W / W.sum(1, keepdims=True)
    def __call__(self, v, skin=False):
        v = np.asarray(v, float); W = self.base(v, skin)
        if self.fix:   # 肩のお手本に合わせた分
            read, dW = self.fix; k = np.linalg.norm((v - self.at['armR']) * [1, 1, .85], axis=1) < 262; W[k] = np.clip(W[k] + read(v[k]) @ dW, 0, None)
        return four(W / W.sum(1, keepdims=True))
    def top4(self, v, skin=False, F=None):
        """番号4つと、重み（合計がちょうど255）。F: 皮ふの面。渡すと、わきの切れ目の前の端の重みを、となりの点とならす（切れ目の先の点だけが腕の側に付いていて、腕を開くと、つののようにとがる）"""
        W = self(v, skin)
        if F is not None:
            for _ in range(16): W += .5 * slit(v)[:, None] * (around(F, len(v)) @ W - W)
            W = four(W)
        W[:, [self.ix[b + 'R'] for b in ('clav', 'scp', 'sh1', 'sh2', 'sh3')]] *= ss(0, 14, np.abs(v[:, 0]))[:, None]   # 正中では、肩の側の動きを 0 にする（腕を上げると、左右の僧帽筋の間が、背骨に沿って細く裂ける）
        o = np.argsort(-W, 1)[:, :4]; w = np.take_along_axis(W, o, 1); w[w < 0.006] = 0; w /= w.sum(1, keepdims=True)
        q = np.floor(w * 255).astype(int); rem = 255 - q.sum(1); fr = np.argsort(-(w * 255 - q), 1)
        for k in range(4): m = rem > k; q[np.where(m)[0], fr[m, k]] += 1
        return np.where(q > 0, o, 0).astype(np.uint8), q.astype(np.uint8)
    def along(self, V, N, F):
        """頂点ごとの値が、面に沿った2つの向きにどれだけ変わるか（1m あたり）を出す関数。となりの頂点との差から、最小2乗で。向きの決め方は src/avatar/skin.ts の bend と同じ"""
        x, y, z = (N[:, 0], N[:, 2], -N[:, 1]); s = np.where(z >= 0, 1.0, -1.0); k = -1 / (s + z); m = x * y * k   # W の向き
        T = [np.stack([t[:, 0], -t[:, 2], t[:, 1]], 1) for t in (np.stack([1 + s * x * x * k, s * m, -s * x], 1), np.stack([m, s + y * y * k, -y], 1))]
        e = np.unique(np.vstack([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]], F[:, [1, 0]], F[:, [2, 1]], F[:, [0, 2]]]), axis=0); a, b = e.T
        d = (V[b] - V[a]) / 1000; w = 1 / ((d ** 2).sum(1) + 1e-9); u = [(d * t[a]).sum(1) for t in T]; add = lambda v: np.bincount(a, w * v, len(V))
        A, B, C = add(u[0] * u[0]) + 0.02, add(u[0] * u[1]), add(u[1] * u[1]) + 0.02; det = A * C - B * B
        def slope(diff):   # diff(a, b): 頂点 a から見た、となり b との差
            d = diff(a, b); r = [np.stack([add(k * d[:, i]) for i in range(d.shape[1])], 1) for k in u]
            return (C[:, None] * r[0] - B[:, None] * r[1]) / det[:, None], (A[:, None] * r[1] - B[:, None] * r[0]) / det[:, None]
        return slope
    def snug(self, D, V, F, j, w):
        """深く曲げると、筋肉は骨に引かれて動くのに、皮ふが付いてこないで、中の空いた袋になる所（股の下と内もも・膝の上）の、お手本。
        縮もうとする膜を、筋肉と芯（この D に、もう書き出してある）の GAP だけ外で止めた形にする。もともともっと近い所は、その近さ（GAP の 0.7 倍まで）で止める"""
        H, K, C, S = self.at['thighR'], self.at['shinR'], self.ix['clavR'], self.ix['clavL'] - self.ix['clavR']; x, y, z = V.T; o = H + (K - H) * np.clip((H[2] - z) / (H[2] - K[2]), 0, 1)[:, None]; turn = np.degrees(np.arctan2(o[:, 0] - x, o[:, 1] - y))   # 太ももの軸のまわりの向き（0 = 前、90 = 外、±180 = 後ろ、-90 = 内）
        zone = {'thighR': ss(60, 120, turn % 360) * ss(300, 275, turn % 360) * ss(550, 640, z) * ss(890, 740, z) * np.maximum(ss(8, 45, -x), ss(745, 715, z)),   # 股の正中は動かさない（片脚だけを曲げたとき、左右の継ぎ目が裂けないように）
                'shinR': ss(75, 40, np.abs(turn)) * ss(350, 385, z) * ss(640, 500, z)}
        body = []
        for m in ('muscles', 'core'): r = lambda e, t: np.fromfile('%s/%s.%s' % (D, m, e), t).reshape(-1, 4); v = np.load('%s/%s.npz' % (D, m)); body.append((v['V'].astype(float), v['F'].astype(int), r('jnt', np.uint8).astype(int), r('wts', np.uint8) / 255, r('fix', np.int8).astype(float)))
        link = around(F, len(V)); made = {b: [] for b in zone}
        for t in [a for t in self.folded for a in (t, t[np.r_[:C, C + S:self.n, C:C + S]] * [1, -1, -1, 1, -1, 1, 1, 1])]:   # 左脚を曲げた姿勢は、左右を入れかえて読む
            if max(t[self.ix[b], 7] for b in zone) < .3: continue
            q = []
            for v, f, a, b, c in body:
                for left in (0, 1): g = bent(t, v * [1 - 2 * left, 1, 1], np.where((a >= C) & (left > 0), a + S, a), b, None if left else c)[f[(v[f][:, :, 2] < 1000).all(1)]]; q.append(dots(g, .006))
            tree = cKDTree(np.vstack(q)); g = bent(t, V, j, w)
            for b, m in zone.items():
                if t[self.ix[b], 7] < .3: continue
                on = np.where(m > 0)[0]; k = m[on, None]; hold_ = .3 * (1 - k) ** 3 / (k + .02); gap = np.clip(tree.query(g[on])[0], .7 * GAP[b] * m[on], GAP[b]); x = g.copy()   # 範囲の端へ向かって、もとの場所へ引きもどす力を強める（段ができないように）
                for r in range(400):   # 縮めてから、角をならす（しわが残ると、輪郭の光がぎざぎざになる）
                    u = x[on]; u = u + ([.5, -.53][r % 2] * k if r >= 300 else .5) * (link[on] @ x - u)
                    if r < 300: u += (g[on] - u) * np.minimum(1, hold_)
                    d, i = tree.query(u); x[on] = u + (u - tree.data[i]) * (np.maximum((gap if r < 300 else .7 * gap) - d, 0) / np.maximum(d, 1e-6))[:, None]
                made[b].append((t, x))
        return [(None, made[b], lambda v, m=m: m, self.ix[b]) for b, m in zone.items()]
    def fixes(self, V, N, F, slope, j, q, hold, wide, smooth, aim, more=()):   # more: snug のお手本。smooth: お手本（効かせる関節）ごとの、面をならす所。aim: お手本の、面の向きを読む場所と、行き先を読む場所（ふつうは、どちらも V）
        """骨4つの重みで作れない形を足す分: お手本とのずれと、お手本の法線。どちらも、骨の回転を重みで混ぜた向きから見たもの（src/avatar/skin.ts の bend）。
        姿勢ごとの効き具合は、表の移動の w に入っている。全部の姿勢を合わせて、いちばんずれが小さくなる1つの形を求める"""
        link = around(F, len(V))
        fix, nor = np.zeros((2, len(V), 4)); X, own = (np.stack([v[:, 0], v[:, 2], -v[:, 1]], 1) for v in (V / 1000, N)); w = q / 255
        for read, made, area, bone in [*self.made, *more]:
            f = area(V)[:, None]; near = f[:, 0] > 0; S, to = (read(v[near]) if read else None for v in aim.get(bone, (V, V))); d, n, o, total = np.zeros_like(X), np.zeros_like(X), 0, 0; plain = np.zeros_like(X)
            for t, x in made:
                k = t[bone, 7]
                if k < 0.02: continue
                y = bent(t, V, j, w); goal = y.copy(); back = blend(t, j, w)[1]; push = np.zeros_like(X)
                if read: goal[near] += (S @ x - y[near]) * f[near]; push[near] = (to @ x - S @ x) * f[near]
                else: goal = x
                R = matrices(t)[self.ix['chest']]; v = (goal - R[:, 3]) @ R[:, :3]; v[:, 0] += .85 * hold * np.maximum(-v[:, 0] - wide, 0); goal = v @ R[:, :3].T + R[:, 3]
                for i in range(24 if bone in smooth else 0): goal += (.5 if i % 2 == 0 else -.53) * smooth[bone] * (link @ goal - goal)
                u = slope(lambda a, b: goal[b] - goal[a]); m = np.cross(*u); l = np.linalg.norm(m, axis=1, keepdims=True); d += k * back(goal + push - y); n += k * k * back(m / (l + 1e-12)); o += k * k * (l[:, 0] / np.maximum(1, np.maximum(*[(v * v).sum(1) for v in u])) if read else 1); total += k * k   # 寄せた皮ふは、しわがないので、縁の光を消さない
                m = np.cross(*slope(lambda a, b: y[b] - y[a])); plain += k * k * back(m / (np.linalg.norm(m, axis=1, keepdims=True) + 1e-12))
            d /= total; n, plain = (v / (np.linalg.norm(v, axis=1, keepdims=True) + 1e-12) for v in (n, plain))
            need = np.maximum(np.linalg.norm(d, axis=1) / .003, np.degrees(np.arccos(np.clip((n * plain).sum(1), -1, 1))) / 9)   # 1 が、3mm か 9度のずれ。ほとんど変わらない所は、補正なしにして、データを軽くする
            for _ in range(3): need = .5 * need + .5 * (link @ need)
            f = f[:, 0] * ss(.3, 1, need); f = np.round(7 * f) / 7; mine = (f > 0) & (np.linalg.norm(d, axis=1) >= np.linalg.norm(fix[:, :3], axis=1))   # 肩と肘の範囲が重なる所は、ずれの大きい方
            fix[mine] = np.c_[d * ss(.3, 1, need)[:, None], np.full(len(d), bone)][mine]; nor[mine] = np.c_[(n - own) / 4 * 127, 28 * f + np.round(3 * np.clip(o / total, 0, 1))][mine]
        fix[:, 0] *= ss(0, 14, np.abs(V[:, 0])); assert np.abs(fix[:, :3]).max() < FIX; return np.round(fix * ([127 / FIX] * 3 + [1])).astype(np.int8), np.round(nor).astype(np.int8)
    def write(self, D, name, V, N, F):
        """メッシュ1つの、法線・番号・重み・重みの変わり方を、pack.mjs が読む形で書き出す"""
        N = np.array(N, float); f = np.abs(N[:, 1]) < 0.004; N[f, 1] = np.where(N[f, 1] > 0, 0.004, -0.004); N /= np.linalg.norm(N, axis=1, keepdims=True)   # 接線の決め方が変わる境（W の z=0）に、ちょうど乗らないように
        j, q = self.top4(V, name == 'skin', F if name == 'skin' else None); i = j.astype(int); slope = self.along(V, N, F); W = np.zeros((len(V), self.n)); np.add.at(W, (np.arange(len(V))[:, None], i), q / 255)
        a, b = [np.round(np.sign(v) * np.sqrt(np.clip(np.abs(v) / GRAD, 0, 1)) * 127).astype(np.int8) for v in slope(lambda a, b: W[b[:, None], i[a]] - W[a[:, None], i[a]])]
        x, y, z = V.T; body = W[:, [self.ix[b] for b in ('spine1', 'spine2', 'chest', 'clavR', 'scpR', 'sh1R')]].sum(1)
        hold = ss(.3, .8, body) * ss(1120, 1170, z) * ss(1340, 1300, z) * ss(-130, -90, y); wide = .16 if name == 'skin' else .155   # 腕を上げると、肩甲骨の下のかどが、あばらの幅より外へ出て、広背筋の上のかどが角（つの）のように見える。出すぎる分をおさえる
        flat = {self.ix['clavR']: np.maximum(ss(-75, -35, y) * ss(1090, 1150, z) * ss(1430, 1390, z) * ss(175, 135, np.abs(x)) * ss(6, 30, np.abs(x)), slit(V))[:, None], self.ix['foreR']: ss(80, 50, np.linalg.norm(V - self.at['foreR'], axis=1))[:, None]} if name == 'skin' else {}   # 肩甲骨といっしょに回る皮ふの、折れ目（背中に、明るい帯に見える）と、わきの切れ目の前の端のとがりと、曲げた肘の細かいしわ（輪郭の光が、ぎざぎざになる）をならす
        to = bony(self.F, V, name == 'core'); aim = {} if name == 'skin' else {self.ix['foreR']: (to if name == 'core' else V, to)}   # 筋肉は、芯の下へもぐる所でも、面の向きは変えない（境に、影の線が出ないように）
        if name == 'muscles': aim[self.ix['clavR']] = V, V + under(D, V, F)
        c, d = self.fixes(V, N, F, slope, i, q, hold, wide, flat, aim, self.snug(D, V, F, i, q / 255) if name == 'skin' else ())
        for x, ext in ((N.astype(np.float32), 'nrm'), (j, 'jnt'), (q, 'wts'), (a, 'grt'), (b, 'grb'), (c, 'fix'), (d, 'fxn')): x.tofile('%s/%s.%s' % (D, name, ext))

if __name__ == '__main__':
    OBJ, D = sys.argv[2:4]
    if len(sys.argv) < 5: solve(OBJ, np.load(D + '/form.npz')['F'], D + '/field.npz')
    else:
        w = Weights(OBJ, D)
        for m in ('muscles', 'core', 'skin'):
            z = np.load('%s/%s.npz' % (sys.argv[4], m)); w.write(sys.argv[4], m, z['V'].astype(float), z['N'].astype(float), z['F'].astype(int)); print(m, len(z['V']))
