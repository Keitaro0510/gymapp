# 頂点の重み（1つの頂点に、関節4つまで）。
# 1. 体の中を 4mm の升目にして、本物の骨を固定点に、「胴・鎖骨と肩甲骨・腕・脚」のどれに属するかを、熱の広がりで解く。
#    皮ふ・筋肉・芯のどれも同じ場から読むので、曲げても互いに食い違わない。正中は胴だけにする（左右の継ぎ目が裂けない）
# 2. 肩と股は、1の場を「胴 → 補助の関節 → 腕（脚）」の並びに置き換える。肘・膝・手首・足首・指・背骨は、骨の軸に沿って分ける
# 使い方: python -I weights.py <このフォルダ> <OBJの場所> <ボクセル vox.npz> <出力 field.npz>（1の場を解いて、残しておく）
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
FINGERS = [('FJ3322', 'FJ3303', 'FJ3193'), ('FJ3325', 'FJ3306', 'FJ3196'), ('FJ3326', 'FJ3292', 'FJ3197'), ('FJ3323', 'FJ3304', 'FJ3194')]   # 人差し指から小指
TOES = 'FJ3310 FJ3319 FJ3320 FJ3321 FJ3324'.split()
PATELLA = 'FJ3381'
lo = np.array([-346., -262., -92.]); h = 2.0   # ボクセルの原点と大きさ（mm）
def ss(a, b, x): t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)

def solve(OBJ, vox, out):
    F = np.load(vox)['a']; G = 2; H = h * G
    n = [s // G for s in F.shape]; F4 = F[:n[0] * G, :n[1] * G, :n[2] * G].reshape(n[0], G, n[1], G, n[2], G)
    org = lo + (G - 1) * h / 2; inside = (F4 > 0).mean((1, 3, 5)) >= 0.5
    xc = org[0] + H * np.arange(n[0]); inside &= (xc < 2.1)[:, None, None]
    lab = np.zeros(n, np.int8)
    def stamp(ids, k):
        for i in ids:
            v, f = load_obj(os.path.join(OBJ, i + '.obj')); tri = v[f]; a = np.linalg.norm(np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]), axis=1) / 2
            rng = np.random.default_rng(1); m = max(400, int(a.sum() / 3)); c = rng.choice(len(f), m, p=a / a.sum()); u = rng.random((m, 2)); u = np.where(u.sum(1, keepdims=True) > 1, 1 - u, u)
            p = np.vstack([v, tri[c, 0] + u[:, :1] * (tri[c, 1] - tri[c, 0]) + u[:, 1:] * (tri[c, 2] - tri[c, 0])])
            q = np.round((p - org) / H).astype(int); q = q[np.all((q >= 0) & (q < n), 1)]; lab[tuple(q.T)] = k
    stamp(TRUNK, 1); stamp(BLADE, 2); stamp(ARM, 3); stamp(LEG, 4)
    lab[inside & (np.abs(xc) < 4.1)[:, None, None]] = 1   # 正中は胴
    lab[~inside] = 0
    ix = np.argwhere(inside); N = len(ix); idx = -np.ones(n, np.int64); idx[tuple(ix.T)] = np.arange(N)
    r, c = [], []
    for ax in range(3):
        a = [slice(None)] * 3; b = [slice(None)] * 3; a[ax] = slice(0, -1); b[ax] = slice(1, None); p, q = idx[tuple(a)], idx[tuple(b)]; m = (p >= 0) & (q >= 0); r += [p[m], q[m]]; c += [q[m], p[m]]
    r, c = np.concatenate(r), np.concatenate(c); W = sp.csr_matrix((np.ones(len(r)), (r, c)), shape=(N, N)); deg = np.asarray(W.sum(1)).ravel()
    nc, comp = sp.csgraph.connected_components(W, directed=False); keep = comp == np.bincount(comp).argmax()   # つながっていない小さな島は使わない
    l = lab[tuple(ix.T)]; K = np.where(l > 0, 8.0, 1e-5)   # 骨は、ほぼ固定
    A = sp.diags(deg + K) - W; M = sp.diags(1 / (deg + K)); sol = []
    for k in (2, 3, 4): x, info = spl.cg(A, K * (l == k), rtol=1e-5, maxiter=4000, M=M); assert info == 0; sol.append(np.clip(x, 0, 1))
    # 少しならして、骨のきわで急に変わらないようにする（体の中だけで広げる。幅は約2cm）
    B = sp.identity(N, format='csr') + (18.0 / H) ** 2 / 2 * (sp.diags(deg) - W); MB = sp.diags(1 / B.diagonal())
    sol = [np.clip(spl.cg(B, x, x0=x, rtol=1e-5, maxiter=500, M=MB)[0], 0, 1) for x in sol]
    vol = np.zeros(tuple(n) + (3,), np.float32); vol[tuple(ix[keep].T)] = np.stack(sol, 1)[keep]
    ok = np.zeros(n, bool); ok[tuple(ix[keep].T)] = True
    i2 = ndi.distance_transform_edt(~ok, return_distances=False, return_indices=True); vol = vol[tuple(i2)]
    np.savez(out, vol=vol, org=org, H=H); print('升目', N, '使う', int(keep.sum()))

def spline(s, n):
    """並んだ n 個の関節に、位置 s（0 が最初だけ、n-1 が最後だけ）の重みを、2次の B スプラインで配る"""
    t = np.clip(np.asarray(s, float), 0, n - 1) * (n / (n - 1)) - 0.5; w = np.zeros((len(t), n)); i = np.floor(t + 0.5).astype(int); f = t - i
    for d, b in ((-1, 0.5 * (0.5 - f) ** 2), (0, 0.75 - f ** 2), (1, 0.5 * (0.5 + f) ** 2)): np.add.at(w, (np.arange(len(t)), np.clip(i + d, 0, n - 1)), b)
    return w

class Weights:
    def __init__(self, OBJ, field, vox, poses):
        d = json.load(open(poses)); self.ix = {b: i for i, b in enumerate(d['bones'])}; self.n = len(self.ix)
        self.at = {b: np.array([x, -(z + .0788), y - .078]) * 1000 for b, (x, y, z) in zip(d['bones'], d['rest'])}   # W（m）→ 元の座標（mm）
        z = np.load(field); self.vol, self.org, self.H = z['vol'], z['org'], float(z['H']); self.F = np.load(vox)['a']
        V = lambda i: load_obj(os.path.join(OBJ, i + '.obj'))[0]
        self.palm = cKDTree(np.vstack([V(i) for i in PALM])); self.thumb = cKDTree(np.vstack([V(i) for i in THUMB])); self.patella = cKDTree(V(PATELLA)); self.fing = []
        for ids in FINGERS:   # 指ごとの、付け根・真ん中の関節・先
            a, b, c = map(V, ids); ax = a.mean(0) - c.mean(0); top = lambda p, q: p[(p @ q) > (p @ q).max() - 3].mean(0)
            self.fing.append((top(a, a.mean(0) - b.mean(0)), top(b, a.mean(0) - c.mean(0)), c[(c @ ax).argmin()]))
        self.toe = np.array([(lambda p: p[p[:, 1] > p[:, 1].max() - 3].mean(0))(V(i)) for i in TOES])
    def skin(self, p): return ndi.map_coordinates(self.F, ((p - lo) / h).T, order=1, mode='nearest')
    def cluster(self, v):   # 皮ふから中へ少し入った所の値を読む（腕とわき腹のような、せまいすき間をまたがない）
        q = v.copy()
        for _ in range(3):
            s = self.skin(q); g = np.stack([self.skin(q + 3 * e) - self.skin(q - 3 * e) for e in np.eye(3)], 1); g /= np.linalg.norm(g, axis=1, keepdims=True) + 1e-6; q += g * np.clip(6.0 - s, 0, 4)[:, None]
        c = ((q - self.org) / self.H).T; return np.stack([ndi.map_coordinates(self.vol[..., k], c, order=1, mode='nearest') for k in range(3)], 1)
    def __call__(self, v):
        v = np.asarray(v, float); n = len(v); W = np.zeros((n, self.n)); at = self.at; R = lambda k: self.ix[k + 'R']
        C, A, L = self.cluster(v).T
        # ---- 胴: 背骨の関節ごとに、少し傾けた面で分ける（肋骨とあごは前下がり） ----
        def plane(z0, y0, tilt, wid): return ss(-wid, wid, (v[:, 2] - z0 + (y0 - v[:, 1]) * tilt) / np.sqrt(1 + tilt * tilt))
        b = [plane(945, -83, .05, 50), plane(1063, -83, .25, 56), plane(1224, -46, .72, 64), plane(1376, -62, .62, 38), plane(1468, -66, .58, 26)]
        trunk = np.ones((n, 6))
        for i in range(6):
            for j in range(5): trunk[:, i] *= b[j] if j < i else (1 - b[j]) if j == i else 1
        # ---- 肩: 胴 → 鎖骨 → 中間3つ → 上腕。股: 胴 → 中間3つ → 太もも ----
        leg = L > A; sA = spline(C + 5 * A, 6)
        # わきの下は、中間の関節をはさまずに、胴と腕を直接まぜる。腕を上げると関節の方へ引き込まれて、くぼみになる（はさむと、膜が張ったようになる）
        pit = PIT * ss(PIT0, PIT1, at['armR'][2] - v[:, 2])[:, None]; t = ss(0, 1, (C * 0.2 + A) / np.maximum(1e-6, 1)); sA = sA * (1 - pit) + np.stack([1 - t, 0 * t, 0 * t, 0 * t, 0 * t, t], 1) * pit
        sA = sA * ~leg[:, None]; sL = spline(4 * L, 5) * leg[:, None]
        for i, k in enumerate(('pelvis', 'spine1', 'spine2', 'chest', 'neck', 'head')): W[:, self.ix[k]] += (sA[:, 0] + sL[:, 0]) * trunk[:, i]
        for i, k in enumerate(('clav', 'sh1', 'sh2', 'sh3')): W[:, R(k)] += sA[:, i + 1]
        for i, k in enumerate(('hip1', 'hip2', 'hip3')): W[:, R(k)] += sL[:, i + 1]
        unit = lambda a: a / np.linalg.norm(a)
        def hinge(root, mid, end, zone):   # 真ん中の関節の前後 zone（mm）で、5つに分ける
            nb = unit(unit(mid - root) + unit(end - mid)); return spline(4 * np.clip(((v - mid) @ nb) / (2 * zone) + 0.5, 0, 1), 5)
        # ---- 腕に沿って: 肘 → 前腕のひねり → 手首。曲がる内側（前）ほど、広い範囲で曲げる ----
        S, E, H_ = at['armR'], at['foreR'], at['handR']; el = hinge(S, E, H_, 46 + 16 * np.clip((E[1] - v[:, 1]) / 40, -1, 1)) * sA[:, 5:]
        for i, k in enumerate(('arm', 'elb1', 'elb2', 'elb3')): W[:, R(k)] += el[:, i]
        q = ((v - E) @ unit(H_ - E)) / np.linalg.norm(H_ - E)
        fs = spline(np.interp(q, [0.10, 0.30, 0.50, 0.70, 0.86, 1.0, 1.10], range(7)), 7) * el[:, 4:]
        for i, k in enumerate(('fore', 'tw1', 'tw2', 'tw3', 'wr1', 'wr2')): W[:, R(k)] += fs[:, i]
        # ---- 手 ----
        dp, dt = self.palm.query(v)[0], self.thumb.query(v)[0]
        th = ss(-0.35, 0.55, (dp - dt) / (dp + dt + 1e-6)) * ss(8, -14, v[:, 2] - at['thumbR'][2])
        best = np.full(n, 1e9); fa = np.zeros(n); fb = np.zeros(n)
        for m, p, t in self.fing:
            a1, a2 = unit(p - m), unit(t - p)
            def seg(a, b): k = np.clip(((v - a) @ (b - a)) / ((b - a) @ (b - a)), 0, 1); return np.linalg.norm(v - a - k[:, None] * (b - a), axis=1)
            dd = np.minimum(seg(m - a1 * 50, p), seg(p, t)); k = dd < best; best[k] = dd[k]
            fa[k] = ss(-9, 10, (v - m) @ a1)[k]; fb[k] = ss(-8, 8, (v - p) @ unit(a1 + a2))[k]
        hw = fs[:, 6]; fa *= 1 - th; fb *= 1 - th
        for k, w in (('thumb', th), ('hand', (1 - th) * (1 - fa)), ('fingA', (1 - th) * fa * (1 - fb)), ('fingB', (1 - th) * fa * fb)): W[:, R(k)] += hw * w
        # ---- 脚に沿って: 膝 → 足首 → つま先。膝の皿は、形を保つ ----
        P, K_, N_ = at['thighR'], at['shinR'], at['footR']; kn = hinge(P, K_, N_, 58 + 16 * np.clip((v[:, 1] - K_[1]) / 50, -1, 1))
        pat = ss(26, 8, self.patella.query(v)[0])[:, None]; kn = (kn * (1 - pat) + np.array([0, 0, 1.0, 0, 0]) * pat) * sL[:, 4:]
        for i, k in enumerate(('thigh', 'kne1', 'kne2', 'kne3')): W[:, R(k)] += kn[:, i]
        f = ss(-34, 30, (v - N_) @ unit(np.array([0, -0.45, -0.9])))
        to = ss(-10, 13, np.interp(-v[:, 0], -self.toe[:, 0], self.toe[:, 1]) - v[:, 1]) * ss(20, 0, v[:, 2])
        for k, w in (('shin', 1 - f), ('foot', f * (1 - to)), ('toes', f * to)): W[:, R(k)] += kn[:, 4] * w
        W = np.clip(W, 0, None); return W / W.sum(1, keepdims=True)
    def top4(self, v):
        W = self(v); o = np.argsort(-W, 1)[:, :4]; w = np.take_along_axis(W, o, 1); w[w < 0.012] = 0; w /= w.sum(1, keepdims=True)
        q = np.floor(w * 255).astype(int); rem = 255 - q.sum(1); fr = np.argsort(-(w * 255 - q), 1)
        for k in range(4): m = rem > k; q[np.where(m)[0], fr[m, k]] += 1
        return np.where(q > 0, o, 0).astype(np.uint8), q.astype(np.uint8)

    def slopes(self, v, n, j):
        """面に沿った2つの向きの、重みの変わり方（1mm あたり ÷ GRAD×1000 を int8 に）。向きの決め方は src/avatar/skin.ts の bend と同じ"""
        x, y, z = (n[:, 0], n[:, 2], -n[:, 1]); s = np.where(z >= 0, 1.0, -1.0); k = -1 / (s + z); m = x * y * k   # W の向き
        out = []
        for t in (np.stack([1 + s * x * x * k, s * m, -s * x], 1), np.stack([m, s + y * y * k, -y], 1)):
            t = np.stack([t[:, 0], -t[:, 2], t[:, 1]], 1); e = 2.5
            d = np.take_along_axis(self(v + e * t) - self(v - e * t), j.astype(int), 1) / (2 * e)
            out.append(np.round(np.clip(d * 1000 / GRAD, -1, 1) * 127).astype(np.int8))
        return out
GRAD = 60.0
PIT, PIT0, PIT1 = 0.85, 15.0, 75.0

if __name__ == '__main__': solve(*sys.argv[2:5])
