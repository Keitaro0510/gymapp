# 体を球の集まりで表したデータ（src/forms/balls.ts）を作る。当たりの確かめ（src/forms/check.ts）が使う。
# 皮ふからはみ出さない、できるだけ大きい球を、まだおおえていない皮ふがいちばん多く減る順に置いていく（右半身だけ。左は鏡）。
# 球の動かし方（関節の重み）は、いろいろな姿勢で、そばの皮ふが本当に動く先に、いちばん近くなるように決める。
# 使い方（$W は、フォーム用の体の作業フォルダ。tools/avatar/）: python -I balls.py $W/form-mesh $W/form.npz $W/poses.json > $W/balls.ts && mv $W/balls.ts src/forms/balls.ts
import json, sys
import numpy as np
from scipy import ndimage as ndi
from scipy.optimize import nnls
from scipy.spatial import cKDTree

mesh, vox, poses = sys.argv[1:4]
OFF = np.array([0, .078, -.0788]); lo = np.array([-346., -262., -92.]); h = 2.0   # skeleton.ts の MODEL_OFFSET・升目の原点と大きさ（mm）
to_w = lambda p: np.stack([p[:, 0], p[:, 2], -p[:, 1]], 1) / 1000 + OFF
z = np.load(vox); F = z['F' if 'F' in z else 'a']                                 # 皮ふまでの距離（mm。中が＋）
read = lambda name, t, n: np.fromfile(f'{mesh}/skin.{name}', t).reshape(-1, n)
S = to_w(read('pos', '<f4', 3)); SKIN = 1.7                                       # 皮ふのメッシュは、距離 0 の面の 1.7mm 内側にある
D = json.load(open(poses)); bones = D['bones']

# 細かく分けた補助の関節（src/avatar/skin.ts）に、近い動きをする RigFrame の関節
HALF = {'scp': 'clav sh', 'sh1': 'clav sh', 'sh2': 'sh', 'sh3': 'sh arm', **{f'at{k}': 'sh arm' for k in range(4)}, 'elb1': 'arm elb', 'elb2': 'elb', 'elb3': 'elb fore', 'tw1': 'fore twist', 'tw2': 'twist', 'tw3': 'twist', 'wr1': 'twist', 'wr2': 'twist hand',
        'hip1': 'pelvis hipj', 'hip2': 'hipj', 'hip3': 'hipj thigh', **{b: 'pelvis hipj thigh' for b in ('asis', 'pubis', 'isch')}, 'kne1': 'thigh kne', 'kne2': 'kne', 'kne3': 'kne shin',
        **{f + k: 'fingA' if k == 'A' else 'fingB' for f in ('idx', 'mid', 'rng', 'lit') for k in 'ABC'}, **{'thu' + k: 'thumb' for k in 'ABC'}}
CENTER = 'pelvis spine1 spine2 chest neck head'.split()
JOINTS = CENTER + 'clav sh arm elb fore twist hand fingA fingB thumb hipj thigh kne shin foot toes'.split()
table = np.zeros((len(bones), len(JOINTS)))
for i, b in enumerate(bones):
    to = [b] if b in CENTER else HALF.get(b[:-1], b[:-1]).split()
    for j in to: table[i, JOINTS.index(j)] += 1 / len(to)
jnt, wts = read('jnt', 'u1', 4), read('wts', 'u1', 4) / 255
W = sum(table[jnt[:, k]] * wts[:, k:k + 1] for k in range(4))
near_skin = cKDTree(S)
def share(w, names): return w[..., [JOINTS.index(n) for n in names.split()]].sum(-1)

# 皮ふの点（6mm おき）。指は、握った形で変わるので入れない。皮ふのメッシュから離れた所（なめらかにならした所）も除く
P = to_w(lo + np.argwhere((F > 1) & (F <= 3)) * h); P = P[P[:, 0] <= .001]
P = P[np.random.default_rng(1).permutation(len(P))]; P = P[near_skin.query(P)[0] < .013]
P = P[np.unique(np.floor(P / .006).astype(int), axis=0, return_index=True)[1]]; PW = W[near_skin.query(P)[1]]
P, PW = P[share(PW, 'fingA fingB') < .5], PW[share(PW, 'fingA fingB') < .5]
back = lambda p, z: (p[:, 0] > -.17) & (p[:, 1] > .78) & (p[:, 1] < 1.46) & (p[:, 2] < z)   # 寝る・座る・寄りかかるときに、台に触れる側（背中とお尻の裏）
tol = np.where(share(PW, 'pelvis spine1 spine2 chest neck head clav') > .5, .010, .008)   # 胴は 10mm、手足は 8mm まで足りなくてよい
tol[back(P, -.055)] = .006; worth = np.where(back(P, -.055), 2, 1)                        # 台に触れる側は 6mm まで。2倍に数える

# 球の候補: 体の中で、皮ふからいちばん遠い所の近く。台に触れる側は、ゆるいふくらみにも合うように、浅い所にも
G = F[::2, ::2, ::2].copy(); G[lo[0] + 2 * h * np.arange(G.shape[0]) > 1] = 0
ix = np.argwhere(G > 4.5); g = G[tuple(ix.T)]; keep = g >= ndi.maximum_filter(G, size=3)[tuple(ix.T)] - 2.6
c = to_w(lo + ix * 2 * h); keep |= back(c, -.03) & (ix % 2 == 0).all(1); c = c[keep]; c[c[:, 0] > -.003, 0] = 0
r = np.minimum((g[keep] - SKIN) / 1000 + .0015, near_skin.query(c)[0])
near = [np.array([j for j in a if np.linalg.norm(P[j] - q) <= rr + tol[j]], int) for a, q, rr in zip(cKDTree(P).query_ball_point(c, r + tol.max()), c, r)]
inv = [[] for _ in P]
for i, a in enumerate(near):
    for j in a: inv[j].append(i)
count = np.array([worth[a].sum() for a in near]); left = np.ones(len(P), bool); balls = []
while count.max() >= 14:
    i = int(count.argmax()); new = near[i][left[near[i]]]; balls.append(i); left[new] = False
    for j in new: count[inv[j]] -= worth[j]

# それぞれの球の重み: いろいろな姿勢（poses.mjs の rigs）で、いちばん近い皮ふの点が本当に動く先へ、RigFrame の関節だけで、いちばん近く運べるもの
C, R = c[balls], r[balls]
own = np.argmin(np.stack([np.linalg.norm(P - q, axis=1) - rr for q, rr in zip(C, R)]), 0)
def turn(q):
    x, y, z, w = np.moveaxis(q, -1, 0)
    return 2 * np.stack([.5 - y * y - z * z, x * y - w * z, x * z + w * y, x * y + w * z, .5 - x * x - z * z, y * z - w * x, x * z - w * y, y * z + w * x, .5 - x * x - y * y], -1).reshape(*x.shape, 3, 3)
T = np.array([a['t'] for a in D['rigs']]).reshape(len(D['rigs']), -1, 8); B = turn(T[..., :4])                      # 姿勢ごとの、皮ふを動かす関節（src/avatar/skin.ts の boneTable）
side = [D['joints'].index(j if j in CENTER else j + 'R') for j in JOINTS]; rest = np.array(D['jointRest'])[side]
at, rot = (np.array([a[k] for a in D['rigs']]).reshape(len(T), -1, n)[:, side] for k, n in (('p', 3), ('q', 4))); rot = turn(rot)
fix = read('fix', 'i1', 4); on = fix[:, 3].astype(int); fix = fix[:, :3] / 127 * D['fix']; face = to_w(read('nrm', '<f4', 3) * 1000) - OFF   # 補正の形と、皮ふの面の向き
def weigh(i):
    p, v = P[i], near_skin.query(P[i])[1]; m = np.einsum('pnkij,nk->pnij', B[:, jnt[v]], wts[v])
    to = np.einsum('pnkij,nj,nk->pni', B[:, jnt[v]], p - OFF, wts[v]) + np.einsum('pnki,nk->pni', T[:, jnt[v], 4:7], wts[v]) + np.einsum('pnij,nj,pn->pni', m, fix[v], T[:, on[v], 7] * (on[v] > 0))
    n = np.einsum('pnij,nj->pni', m, face[v]); n /= np.linalg.norm(n, axis=-1, keepdims=True); use = np.flatnonzero(W[v].max(0) > .02)
    off = at[:, None, use] + np.einsum('pjik,njk->pnji', rot[:, use], p[:, None] - rest[use]) - to[:, :, None]
    off = (off + np.einsum('pnji,pni->pnj', off, n)[..., None] * n[:, :, None]) / 2                                 # 面に沿ったずれは、当たりにあまり効かないので、半分に数える
    A = np.vstack([np.moveaxis(off, 2, 3).reshape(-1, len(use)), np.full(len(use), 1e3)]); w = np.zeros(len(JOINTS)); w[use] = nnls(A, np.r_[np.zeros(len(A) - 1), 1e3])[0]; return w
def part(p, w):
    trunk, arm, leg = share(w, 'pelvis spine1 spine2 chest neck head clav'), share(w, 'sh arm elb fore twist'), share(w, 'hipj thigh kne shin')
    if share(w, 'foot toes') > .5: return 'foot'
    if share(w, 'hand fingA fingB thumb') > .5: return 'hand'
    if arm > max(trunk, leg): return 'upperArm' if share(w, 'sh arm') + share(w, 'elb') / 2 > arm / 2 else 'foreArm'
    if leg > trunk and p[1] < .83: return 'knee' if abs(p[1] - .4702) < .05 else 'thigh' if p[1] > .47 else 'shin'
    return 'head' if p[1] > 1.53 else 'neck' if p[1] > 1.45 else 'back' if p[1] > 1.2 else 'waist' if p[1] > 1 else 'hips'
rows = []
for i, (p, rr) in enumerate(zip(C, R)):
    w = weigh(np.flatnonzero(own == i) if (own == i).any() else [np.linalg.norm(P - p, axis=1).argmin()])
    w = np.where(w < .06, 0, w); w /= w.sum(); names = [(JOINTS[j], round(float(w[j]), 2)) for j in np.argsort(-w) if w[j] > 0]
    rows.append((part(p, w), p, rr, names))
order = 'head neck back waist hips upperArm foreArm hand thigh knee shin foot'.split(); rows.sort(key=lambda a: (order.index(a[0]), -a[1][1]))
n = lambda v: ('%.3f' % v).rstrip('0').rstrip('.') if abs(v) > 5e-4 else '0'
print('''// 体を球の集まりで表したデータ。tools/forms/balls.py が、体のデータから作る（手で直さない）。
// 1行 = 場所・中心（休めの姿勢の W。x が 0 でなければ、左右の鏡で2つ）・半径・動かす関節と重み。左の値で書く''')
print("import type { BodyPart } from './shape.ts';\nimport type { CenterJoint, SideJoint } from './skeleton.ts';\n")
print('export type BallRow = readonly [BodyPart, number, number, number, number, ...(CenterJoint | SideJoint | number)[]];\nexport const BALL_ROWS: readonly BallRow[] = [')
for name, p, rr, w in rows: print(f"  ['{name}', {n(0 - p[0])}, {n(p[1])}, {n(p[2])}, {n(rr)}, " + ', '.join(f"'{j}', {n(k)}" for j, k in w) + '],')
print('];')
print('球', len(rows), '（全身', sum(1 if p[0] == 0 else 2 for _, p, _, _ in rows), '）おおえた皮ふ', round(1 - left.mean(), 3), file=sys.stderr)
