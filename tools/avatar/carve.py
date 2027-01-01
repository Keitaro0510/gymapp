# フォーム用の皮ふを作る: 腕と胴の間・左右の太ももの間を開く（form.npz）。
# もとの皮ふは、腕を下ろした立ち姿で、わきは付け根より 13cm も下まで、股は 5cm 下まで、となりとくっついている。
# そのまま曲げると、腕を上げたときに膜が張り、しゃがんだときに内もものひだが垂れる。そこで、本物の付け根の高さまで切れ目を入れて、張り直す
# 使い方: python -I carve.py <このフォルダ> <OBJの場所> <作業フォルダ>（build.py が残した vox.npz・skin.npz と、poses.mjs が書いた poses.json を使う。2分くらい）
import json, sys, time
sys.path.insert(0, sys.argv[1])
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from scipy import ndimage as ndi
from scipy.spatial import cKDTree
import scipy.sparse as sp, scipy.sparse.linalg as spl
import trimesh, vtk
from vtk.util.numpy_support import numpy_to_vtk, numpy_to_vtkIdTypeArray, vtk_to_numpy
from skimage import measure
from objio import load_obj
from weights import ARM, FINGERS, TRUNK, at_field, h, lo, ss, surface, unit
OBJ, D = sys.argv[2:4]; T0 = time.time()
def log(*a): print('[%5.1fs]' % (time.time() - T0), *a, flush=True)
ARM_SIDE = 'FJ1478 FJ1512 FJ1486 FJ1477 FJ1479 FJ1480 FJ1488 FJ1468 FJ1467 FJ1513 FJ1485'.split() + ARM[:1]   # 二の腕・三角筋・上腕骨
TRUNK_SIDE = 'FJ1464 FJ1447 FJ1446 FJ1452 FJ1459 FJ1507 FJ1508 FJ1504 FJ1500 FJ1456 FJ1536 FJ1520 FJ1451 FJ1455'.split() + TRUNK   # 胸・腹・背中・骨

F = np.load(D + '/vox.npz')['a']; S = np.load(D + '/skin.npz'); axes = [lo[k] + h * np.arange(F.shape[k]) for k in range(3)]
def distance(V, T, F, near):
    """場 F のうち、面から near（mm）までの所を、面（V・T）までのちょうどの距離に置き換える（中が正）"""
    m = trimesh.Trimesh(V, T, process=False); m.merge_vertices(digits_vertex=3)
    if m.volume < 0: m.invert()
    k = np.argwhere(np.abs(F) < near); k = k[axes[0][k[:, 0]] < 9]
    def part(p):
        pts = vtk.vtkPoints(); pts.SetData(numpy_to_vtk(np.asarray(m.vertices, float), deep=1)); f = np.asarray(m.faces, np.int64); tri = vtk.vtkCellArray(); tri.ImportLegacyFormat(numpy_to_vtkIdTypeArray(np.c_[np.full(len(f), 3), f].ravel(), deep=1))
        s = vtk.vtkPolyData(); s.SetPoints(pts); s.SetPolys(tri); d = vtk.vtkImplicitPolyDataDistance(); d.SetInput(s); o = vtk.vtkDoubleArray(); d.FunctionValue(numpy_to_vtk(p, deep=1), o); return vtk_to_numpy(o)
    with ThreadPoolExecutor(3) as run: d = -np.concatenate(list(run.map(part, np.array_split(lo + h * k, 12))))
    ok = np.abs(d) < near + 2; F = F.copy(); F[tuple(k[ok].T)] = d[ok]
    for a in np.where(axes[0] > 8.5)[0]: F[a] = F[int(round((-axes[0][a] - lo[0]) / h))]   # 正中の向こう側は、鏡
    return F.astype(np.float32)
skin = distance(S['V'], S['T'], F, 7.0); log('もとの皮ふまでの距離')
X, Y, Z = np.meshgrid(*axes, indexing='ij', sparse=True)
def smin(a, b, k): t = np.maximum(k - np.abs(a - b), 0); return np.minimum(a, b) - t * t / (4 * k)   # なめらかにつなぐ min

# ---------- 皮ふの厚み: もとの皮ふは、二の腕の後ろと肘で 20mm 以上、肩の後ろで 30mm 以上、筋肉と骨から離れている（動かすと、中の空いた袋に見える）。
# 中身（筋肉と骨）をなめらかにした形から、腕は 10mm、肩の後ろと背中の上は 16mm までに寄せる ----------
def along(a, b): a, b = np.array(a, float), np.array(b, float); d = b - a; return ((X - a[0]) * d[0] + (Y - a[1]) * d[1] + (Z - a[2]) * d[2]) / (d @ d)
def draw_in(skin, to, k, w): return (skin + w * (smin(skin, to, k) - skin)).astype(np.float32)   # w は、寄せる割合。境目は広くとる（せまいと、皮ふに段ができて、光の筋に見える）
SHOULDER, ELBOW, WRIST = (-164, -76, 1315), (-209, -68, 1040), (-261, -117, 807); inner, loose = np.load(D + '/vox.npz')['b'].astype(np.float32), skin
skin = draw_in(skin, ndi.gaussian_filter(inner, 5) + 16, 12, ss(960, 1080, Z) * ss(1430, 1340, Z) * ss(-95, -60, Y) * ss(-30, -110, X))
skin = draw_in(skin, ndi.gaussian_filter(inner, 2) + 10, 8, ss(.20, .55, along(SHOULDER, ELBOW)) * ss(.95, .65, along(ELBOW, WRIST)) * ss(-135, -165, X)); del inner

# ---------- 切れ目 ----------
limb = ss(20, 60, Z) * (1 - ss(1385, 1420, Z)) * (1 - ss(860, 800, Z) * ss(-165, -180, X))   # 手・足・顔のほかは、細かいでこぼこをならす
Q = np.where(np.abs(skin) < 9, ndi.gaussian_filter(skin, 0.6) * (1 - limb) + ndi.gaussian_filter(skin, 1.6) * limb, skin)
def box(a, b): i, j = (((np.array(p) - lo) / h).astype(int) for p in (a, b)); s = tuple(map(slice, i, j + 1)); return s, np.meshgrid(*[axes[k][s[k]] for k in range(3)], indexing='ij')
# わき: 腕の側の筋肉と、胴の側の筋肉から、同じ遠さの面で切る。za は、付け根の高さ（後ろ → 前）
s, (x, y, z) = box([-280, -200, 1060], [-90, 60, 1330])
def away(points):
    p = np.vstack(points); p = p[p[:, 2] < 1262]; k = np.round((p - [x[0, 0, 0], y[0, 0, 0], z[0, 0, 0]]) / h).astype(int); k = k[np.all((k >= 0) & (k < x.shape), 1)]
    o = np.ones(x.shape, bool); o[tuple(k.T)] = False; return ndi.distance_transform_edt(o) * h
lat = trimesh.sample.sample_surface(trimesh.Trimesh(S['LV'], S['LT'], process=False), 40000, seed=1)[0]
mid = ndi.gaussian_filter((away([surface(OBJ, i, 3) for i in ARM_SIDE]) - away([surface(OBJ, i, 3) for i in TRUNK_SIDE] + [lat])) / 2, 4.0)
za = np.interp(y, [-140, -115, -60, -10, 15], [1262, 1252, 1244, 1250, 1260]); Q[s] = smin(Q[s], np.sqrt(mid ** 2 + np.maximum(0, z - (za - 1.6)) ** 2) - 1.6, 14.0)
# 股: 正中で切る。zc は、付け根の高さ（前 → 後ろ）
s, (x, y, z) = box([-120, -230, 560], [16, 60, 860])
zc = np.interp(y, [-175, -155, -140, -120, -90, -50, -22, 0], [812, 800, 787, 770, 756, 750, 757, 775]); Q[s] = smin(Q[s], np.sqrt(x ** 2 + np.maximum(0, z - (zc - 6)) ** 2) - 6, np.interp(y, [-140, -90, -50], [56, 24, 14]))
Q = np.where(np.abs(Q) < 9, ndi.gaussian_filter(Q, 0.7), Q); log('切れ目')

# ---------- 顔・足先・手 ----------
# 顔は、服屋のマネキンのように、額・眉の高さ・鼻すじ・あごだけを残す。目鼻や口の細かい形は、ガラスの映りこみが割れて、傷やどくろに見える
s, (x, y, z) = box([-130, -240, 1390], [15, 50, 1659]); n0 = int(round((0 - x[0, 0, 0]) / h))
def fill(A, r):   # 半径 r の玉が入らないくぼみを、ふさぐ
    p = int(r / h) + 3; B = np.pad(A, p, mode='edge'); return (ndi.distance_transform_edt(ndi.distance_transform_edt(B <= 0) * h < r) * h - r)[p:-p, p:-p, p:-p]
def both(A): return np.concatenate([A[:n0 + 1], A[n0 - 1::-1]])   # 正中の向こうを、鏡で足す
front = ss(-95, -125, y) * ss(1412, 1428, z); A = np.maximum(Q[s], np.where(front > 0, fill(both(Q[s]), 14)[:len(x)] - 6 * (1 - front), -99))   # 鼻の穴・口
A = -smin(-A, -np.where(y < -100, fill(both(Q[s]), 40)[:len(x)] - 0.9 * np.maximum(np.hypot(np.abs(x) - 31, z - 1521) - 24, 0), -99), 4)   # 目のくぼみ
lip = ss(42, 22, np.hypot(x, (z - 1457) * 1.4)) * ss(-120, -150, y); A = ndi.gaussian_filter(A, 2.4) * (1 - lip) + ndi.gaussian_filter(A, 4.0) * lip; w = ss(1400, 1436, z); Q[s] = Q[s] * (1 - w) + A * w
# 足の指は、1本ずつに分けずに、なめらかな足先にまとめる（細い指は、数画素のかぎや、ぎざぎざに見える）
s, (x, y, z) = box([-250, -260, -90], [14, 0, 60]); w = ss(-150, -185, y); A = np.maximum(Q[s], np.where(w > 0, fill(Q[s], 10) - 6 * (1 - w), -99)); Q[s] = Q[s] * (1 - w) + ndi.gaussian_filter(A, 2.2) * w
# 手は、指の間を付け根まで開き、甲の側に、指の付け根のこぶしと、その間の谷を付ける（升目では、となりの指とくっついて、ミトンに見える）
s, g = box([-335, -206, 644], [-206, -84, 850]); g = np.stack(g, -1); palm = unit(np.array([-0.112, -0.958, 0.265]))   # palm: 手のひらの向き
d = json.load(open(D + '/poses.json')); joint = {b: np.array([x, -(z + .0788), y - .078]) * 1000 for b, (x, y, z) in zip(d['bones'], d['rest'])}   # W（m）→ 元の座標（mm）
def tip(i, j): p = load_obj('%s/%s.obj' % (OBJ, i))[0]; return p[((p - j) @ (p.mean(0) - j)).argmax()]
D_ = [[joint[k + c + 'R'] for c in 'ABC'] + [tip(i, joint[k + 'CR'])] for k, i in FINGERS.items()]
def seg(a, b): t = np.clip(((g - a) @ (b - a)) / ((b - a) @ (b - a)), 0, 1); return np.linalg.norm(g - a - t[..., None] * (b - a), axis=-1)
far = [np.min([seg(p[0] - 45 * unit(p[1] - p[0]), p[0]), seg(p[0], p[1]), seg(p[1], p[2]), seg(p[2], p[3])], 0) for p in D_]; A = Q[s]
for a, b, p, q in zip(far, far[1:], D_, D_[1:]):
    o = g - (p[0] + q[0]) / 2; u = o @ unit(unit(p[1] - p[0]) + unit(q[1] - q[0])); mid = (a - b) / 2   # u: 付け根の関節から、指の方へ
    A = smin(A, np.sqrt(mid ** 2 + np.maximum(0, 15 - u) ** 2) - 1.5, 5.0) - 3.2 * np.exp(-(mid / 3.2) ** 2) * ss(-16, 6, u) * ss(2, -6, o @ palm)
for p in D_: A = A + 1.6 * np.exp(-(np.linalg.norm(g - p[0] + palm * 9 + unit(p[1] - p[0]) * 2, axis=-1) / 9) ** 2)
Q[s] = A; log('顔・足先・手')

# ---------- 張り直して、切れ目のふちの段をならす ----------
v, f, _, _ = measure.marching_cubes(Q, 0.0); m = max(trimesh.Trimesh(v * h + lo, f[:, ::-1], process=False).split(only_watertight=False), key=lambda q: len(q.faces))
if m.face_normals[m.triangles_center[:, 1] > 20].mean(0)[1] < 0: m.invert()
trimesh.smoothing.filter_taubin(m, lamb=0.5, nu=0.53, iterations=12); V = np.array(m.vertices); n = len(V)
e = at_field(skin, V); d = cKDTree(V[(e > 1.2) & (e < 8)]).query(V, distance_upper_bound=80)[0]   # e: もとの皮ふからの深さ。d: 切れ目のふちまで
move = (d < 62) & (V[:, 2] > 640) & (V[:, 2] < 1345) & ~((V[:, 0] < -190) & (V[:, 2] < 900)); edge = 1 - ss(14, 40, d)
width = np.where(V[:, 2] > 900, np.interp(V[:, 2], [1190, 1235], [22, 9]), 10) * edge + np.where(e > 2.5, 5, 0.6) * (1 - edge)   # ならす幅（mm）
E = m.edges_unique; A = sp.csr_matrix((np.ones(2 * len(E)), (np.r_[E[:, 0], E[:, 1]], np.r_[E[:, 1], E[:, 0]])), shape=(n, n)); L = sp.identity(n, format='csr') - sp.diags(1 / np.asarray(A.sum(1)).ravel()) @ A; LL = (L.T @ L).tocsr()
a = 1 / np.maximum(width / 1.75, .3) ** 4; I, B = np.where(move)[0], np.where(~move)[0]; V[I] = spl.splu((LL[I][:, I] + sp.diags(a[I])).tocsc()).solve(a[I][:, None] * V[I] - LL[I][:, B] @ V[B]); m.vertices = V
e = at_field(skin, V); fold = V[(e > 1.5) & (e < 8) & (V[:, 2] > 1040) & (V[:, 2] < 1262) & (V[:, 0] < -90)]   # わきの切れ目のふち（build.py が、縁の光を弱める）
m = trimesh.intersections.slice_mesh_plane(m, plane_normal=(-1, 0, 0), plane_origin=(0, 0, 0), cap=False); m.merge_vertices(digits_vertex=3); m.update_faces(m.nondegenerate_faces()); m.remove_unreferenced_vertices(); log('張り直し', len(m.faces))
V, T = np.asarray(m.vertices), np.asarray(m.faces); wall = V + m.vertex_normals * np.clip(at_field(loose, V) - at_field(skin, V), 0, 40)[:, None]   # 寄せる前の皮ふ（build.py が、外から見える面を選ぶのに使う）
Q = distance(np.vstack([V, V * [-1, 1, 1]]), np.vstack([T, T[:, ::-1] + len(V)]), Q.astype(np.float32), 11.0)
np.savez(D + '/form.npz', F=Q, V=V.astype(np.float32), T=T.astype(np.int32), wall=wall.astype(np.float32), fold=fold.astype(np.float32)); log('できた')
