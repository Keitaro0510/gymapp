# BodyParts3D の OBJ から、アバター用の「右半身」メッシュ（筋肉・芯・皮ふ）を作る。
# 使い方: python -I build.py <toolsの場所> <OBJの場所> <骨の一覧> <出力先>               今日の画面の体（立ち姿のまま動かない）
#         python -I build.py <toolsの場所> <OBJの場所> <骨の一覧> <出力先> <作業フォルダ>  フォーム用の体（骨で曲がる。carve.py・soft.py の結果を使う）
import sys; sys.path.insert(0, sys.argv[1])
import os, json, time
import numpy as np
from scipy import ndimage as ndi
from scipy.spatial import cKDTree
import scipy.sparse as sp, scipy.sparse.linalg as spl
import trimesh, pymeshlab
from trimesh.ray.ray_pyembree import RayMeshIntersector
from skimage import measure
from objio import load_obj
from parts import *
OBJ, BONES, OUT = sys.argv[2], sys.argv[3], sys.argv[4]
FORM = sys.argv[5] if len(sys.argv) > 5 else None
os.makedirs(OUT, exist_ok=True)
T0 = time.time()
def log(*a): print('[%5.1fs]' % (time.time() - T0), *a, flush=True)
rng = np.random.default_rng(7)
np.random.seed(7)

def mesh(v, f, merge=True):
    m = trimesh.Trimesh(v, f, process=False)
    if merge:
        m.merge_vertices(digits_vertex=3)
        m.update_faces(m.nondegenerate_faces()); m.remove_unreferenced_vertices()
    return m
def load(n):
    v, f = load_obj(os.path.join(OBJ, n + '.obj')); return mesh(v, f)
def unit3(a): return a / np.linalg.norm(a)
def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def cut_half(m):  # x<=0 だけ残す（左右を合わせたときに重ならないように）
    if m.vertices[:, 0].max() <= 0.0: return m
    q = trimesh.intersections.slice_mesh_plane(m, plane_normal=(-1, 0, 0), plane_origin=(0, 0, 0), cap=False); q.merge_vertices(digits_vertex=3); q.update_faces(q.nondegenerate_faces()); q.remove_unreferenced_vertices(); return q
def ml(m): 
    ms = pymeshlab.MeshSet(); ms.add_mesh(pymeshlab.Mesh(np.asarray(m.vertices, float), np.asarray(m.faces, np.int32))); return ms
def unml(ms):
    c = ms.current_mesh(); return trimesh.Trimesh(c.vertex_matrix(), c.face_matrix(), process=False)
def decimate(m, n, bw=2.0, keep=None):   # keep: 頂点ごとの、細かく残したい度合い
    if len(m.faces) <= n: return m
    ms = ml(m) if keep is None else pymeshlab.MeshSet()
    if keep is not None: ms.add_mesh(pymeshlab.Mesh(np.asarray(m.vertices, float), np.asarray(m.faces, np.int32), v_scalar_array=np.asarray(keep, float)))
    ms.meshing_decimation_quadric_edge_collapse(targetfacenum=int(n), qualityweight=keep is not None, qualitythr=0.4, preserveboundary=True, boundaryweight=bw, preservenormal=True, preservetopology=False, optimalplacement=True, planarquadric=True, planarweight=0.002, autoclean=True)
    return unml(ms)
def taubin(m, n=10):
    trimesh.smoothing.filter_taubin(m, lamb=0.5, nu=0.53, iterations=n); return m

# ---------- 読み込み ----------
parts = {k: load(k) for k in MUSCLES}
core_only = {k: load(k) for k in CORE_ONLY}
bones = {}
for k in open(BONES).read().split():
    v, f = load_obj(os.path.join(OBJ, k + '.obj'))
    if v[:, 0].min() < 14: bones[k] = mesh(v, f, False)
skin = load('FJ2810')
log('loaded', len(parts), 'muscles', sum(len(m.faces) for m in parts.values()), 'faces;', len(bones), 'bones; skin', len(skin.faces))

# ---------- 皮ふ: 股のあたりを、まわりをつなぐ膜でなめらかに置き換える ----------
def neutralize(m, sel, k1):   # 選んだ所を、まわりをつなぐ膜に置き換える
    v = np.array(m.vertices)
    e = m.edges_unique
    n = len(v)
    W = sp.coo_matrix((np.ones(len(e) * 2), (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]])), shape=(n, n)).tocsr()
    L = sp.diags(np.asarray(W.sum(1)).ravel()) - W
    I = np.where(sel)[0]; B = np.where(~sel)[0]
    # 膜（1次）で形を出し、2次を少し混ぜて、つなぎ目を折れないようにする
    LL = (L @ L) * (1 - k1) + L * k1
    A_ = LL[I][:, I].tocsc(); rhs = -LL[I][:, B] @ v[B]
    lu = spl.splu(A_); v[I] = np.c_[[lu.solve(rhs[:, k]) for k in range(3)]].T
    m2 = trimesh.Trimesh(v, m.faces, process=False)
    return m2, I
sv = skin.vertices
skin, repl = neutralize(skin, (np.abs(sv[:, 0]) < 52) & (sv[:, 2] > 668) & (sv[:, 2] < 812) & (sv[:, 1] < -96), 0.4)
log('neutralized', len(repl))

# ---------- ボクセル ----------
h = 2.0
lo = np.array([-346., -262., -92.]); shp = tuple(((np.array([16., 62., 1660.]) - lo) / h).astype(int) + 1)
def mark(meshes, dens=1.6):
    occ = np.zeros(shp, bool)
    for m in meshes:
        n = max(64, int(m.area / (h * h) * dens))
        p, _ = trimesh.sample.sample_surface(m, n, seed=1)
        p = np.vstack([p, m.vertices]); q = p.copy(); q[:, 0] *= -1; p = np.vstack([p, q])
        i = np.round((p - lo) / h).astype(int)
        ok = np.all((i >= 0) & (i < shp), 1); i = i[ok]; occ[i[:, 0], i[:, 1], i[:, 2]] = True
    return occ
def solid(occ, r):  # すき間を半径 r で閉じた立体の、符号つき距離（中が正）
    d = ndi.distance_transform_edt(~occ).astype(np.float32) * h
    lab, _ = ndi.label(d > r); out = lab == lab[0, 0, 0]
    ins = ndi.distance_transform_edt(~out).astype(np.float32) * h
    ext = ndi.distance_transform_edt(out).astype(np.float32) * h
    return np.where(out, -ext, ins).astype(np.float32) - r
def at(F, p, order=1):
    return ndi.map_coordinates(F, ((np.asarray(p) - lo) / h).T, order=order, mode='nearest')
def grad(F, p, e=2.0):
    g = np.stack([at(F, p + e * np.eye(3)[k]) - at(F, p - e * np.eye(3)[k]) for k in range(3)], 1)
    return g / (np.linalg.norm(g, axis=1, keepdims=True) + 1e-9)

VOX = os.path.join(OUT, '..', 'vox.npz')
if os.path.exists(VOX):
    z_ = np.load(VOX); Fskin, Fcore, Ftor = z_['a'], z_['b'], z_['c']; log('voxel cache')
else:
  occ_skin = mark([skin], 9.0)
  for rr in (2.5, 4.5, 7.0, 10.0):     # 目や鼻の穴から中へ漏れないよう、漏れたら閉じる半径を広げる
      Fskin = solid(occ_skin, rr); chk = [float(at(Fskin, np.array([p]))[0]) for p in ((-60, -100, 1100), (-30, -90, 1560), (-110, -80, 600))]
      if min(chk) > 12: break
  Fskin = ndi.gaussian_filter(Fskin, 0.7); log('skin sdf r=', rr, chk)
  allm = list(parts.values()) + list(core_only.values()) + list(bones.values())
  Fcore = ndi.gaussian_filter(solid(mark(allm), 9.0), 1.0); log('core sdf')
  Ftor = solid(mark([parts.get(k, core_only.get(k)) for k in TORSO] + [b for b in bones.values() if b.vertices[:, 0].min() > -190 and b.vertices[:, 2].min() > 700 and b.vertices[:, 2].max() < 1420]), 16.0)
  Ftor = ndi.gaussian_filter(Ftor, 1.2); log('torso sdf')
  np.savez(VOX, a=Fskin, b=Fcore, c=Ftor)

# ---------- 皮ふは厚み約2mmの二重の殻なので、外側の面だけを取り出し、目とへそのくぼみを閉じる ----------
def outer_skin(m):
    c = m.triangles_center; g = np.stack([at(Fskin, c + 4 * np.eye(3)[k]) - at(Fskin, c - 4 * np.eye(3)[k]) for k in range(3)], 1)
    q = m.copy(); q.update_faces((g * m.face_normals).sum(1) < 0); q.remove_unreferenced_vertices()
    cc = trimesh.graph.connected_components(q.face_adjacency, nodes=np.arange(len(q.faces))); big = max(cc, key=len)
    mk = np.zeros(len(q.faces), bool); mk[big] = True; q.update_faces(mk); q.remove_unreferenced_vertices()
    ms = ml(q); ms.meshing_repair_non_manifold_edges(); ms.meshing_close_holes(maxholesize=400, refinehole=True); return unml(ms)
skin = outer_skin(skin); log('outer skin', len(skin.faces), 'open edges', int((np.unique(np.sort(skin.edges, 1), axis=0, return_counts=True)[1] == 1).sum()))
for c_, r_ in (((-33, 1534), 21), ((33, 1534), 21), ((0, 959), 19)):
    sv = skin.vertices; skin, _ = neutralize(skin, (np.hypot(sv[:, 0] - c_[0], sv[:, 2] - c_[1]) < r_) & (sv[:, 1] < -100), 0.004)

# ---------- 広背筋（元のデータにないので、下の筋肉と骨の表面から形を起こす） ----------
def make_lat():
    R = 115.0; cy = -95.0
    al = np.radians(np.arange(-6, 112, 0.6)); zz = np.arange(850, 1306, 1.6)
    AL, ZZ = np.meshgrid(al, zz, indexing='ij')
    dirs = np.stack([-np.sin(AL), np.cos(AL)], -1)
    rho = np.arange(235, 20, -1.0)
    def first(F, lev):
        P = np.stack([dirs[..., None, 0] * rho, cy + dirs[..., None, 1] * rho, np.broadcast_to(ZZ[..., None], ZZ.shape + rho.shape)], -1)
        s = at(F, P.reshape(-1, 3)).reshape(P.shape[:-1]) > lev
        k = s.argmax(-1); r = rho[k]; r[~s.any(-1)] = np.nan; return r
    r0 = first(Ftor, 0.0)
    rs = first(Fskin, 2.0)
    r0 = np.where(np.isnan(r0), 60, r0)
    big = ndi.gaussian_filter(ndi.grey_closing(r0, size=(25, 25)), (7, 7))
    base = np.maximum(big, ndi.gaussian_filter(r0, 1.5))
    from matplotlib.path import Path
    poly = np.array([(-9,1197),(20,1199),(46,1208),(66,1228),(84,1260),(96,1296),(109,1296),(104,1240),(96,1170),(86,1100),(75,1035),(63,966),(48,946),(34,922),(18,888),(6,866),(-9,860)], float)
    uv = np.stack([np.degrees(AL) * 2.0, ZZ], -1); pp = poly * [2.0, 1.0]
    inside = Path(pp).contains_points(uv.reshape(-1, 2)).reshape(AL.shape)
    inside &= np.degrees(AL) > -5.9
    du, dz = 0.6 * 2.0, 1.6
    dist = ndi.distance_transform_edt(np.pad(inside, ((60, 0), (0, 0)), mode='edge'), sampling=(du, dz))[60:]
    # 厚み: 背骨の側は薄い膜、わきの側ほど厚い
    a = np.degrees(AL)
    lateral = smoothstep(18, 78, a) * smoothstep(930, 1120, ZZ)
    T = 3.0 + 9.0 * lateral
    th = -2.0 + (T + 2.0) * smoothstep(0, 26, dist) ** 0.8
    r = base + th
    r = np.where(np.isnan(rs), r, np.minimum(r, rs - 1.0))
    r = ndi.gaussian_filter(r, (2.0, 2.0))
    # 僧帽筋の下へ入れる
    trap = trimesh.util.concatenate([parts['FJ1520'], parts['FJ1554']])
    it = RayMeshIntersector(trap)
    o = np.stack([dirs[..., 0] * 300, cy + dirs[..., 1] * 300, ZZ], -1).reshape(-1, 3); d = np.stack([-dirs[..., 0], -dirs[..., 1], 0 * ZZ], -1).reshape(-1, 3)
    loc, ir, _ = it.intersects_location(o, d, multiple_hits=False)
    rt = np.full(len(o), 999.0); rt[ir] = 300 - np.linalg.norm((loc - o[ir])[:, :2], axis=1); rt = rt.reshape(AL.shape)
    lim = ndi.minimum_filter(rt, size=(5, 5)) - 3.0
    r = np.minimum(r, lim)
    keep = (dist > 0.1)
    P = np.stack([dirs[..., 0] * r, cy + dirs[..., 1] * r, ZZ], -1)
    ni, nj = AL.shape; idx = np.arange(ni * nj).reshape(ni, nj)
    q = keep[:-1, :-1] & keep[1:, :-1] & keep[:-1, 1:] & keep[1:, 1:]
    a0, b0, c0, d0 = idx[:-1, :-1][q], idx[1:, :-1][q], idx[1:, 1:][q], idx[:-1, 1:][q]
    F = np.vstack([np.c_[a0, b0, c0], np.c_[a0, c0, d0]])
    m = trimesh.Trimesh(P.reshape(-1, 3), F, process=False)
    # 面を外向きに
    c = m.triangles_center; nrm = m.face_normals; outw = np.c_[c[:, 0], c[:, 1] - cy, 0 * c[:, 0]]
    if (nrm * outw).sum(1).mean() < 0: m.invert()
    m.remove_unreferenced_vertices()
    return cut_half(m)
lat = make_lat(); log('lat', len(lat.faces), lat.bounds.round(0).tolist())
parts['LAT'] = lat
MUSCLES['LAT'] = ('lats', 'fan', dict(P=(-188, -70, 1300), a=(0.35, 1, 0)), 1.4)

# ---------- 腹（外腹斜筋 + 腹直筋の鞘）: 薄い二重の面を、外側の1枚のなめらかな板に張り直す ----------
def resheet(m):
    cy = -95.0; al = np.radians(np.arange(0, 150, 0.55)); zz = np.arange(790, 1216, 1.5)
    AL, ZZ = np.meshgrid(al, zz, indexing='ij'); dirs = np.stack([-np.sin(AL), -np.cos(AL)], -1)
    o = np.stack([dirs[..., 0] * 300, cy + dirs[..., 1] * 300, ZZ], -1).reshape(-1, 3); d = np.stack([-dirs[..., 0], -dirs[..., 1], 0 * ZZ], -1).reshape(-1, 3)
    loc, ir, _ = RayMeshIntersector(m).intersects_location(o, d, multiple_hits=False)
    r = np.full(len(o), np.nan); r[ir] = 300 - np.linalg.norm((loc - o[ir])[:, :2], axis=1); r = r.reshape(AL.shape)
    H = ~np.isnan(r); H[:3] |= H[3:12].any(0)          # 正中まで張る
    P_ = np.pad(H, ((12, 12), (12, 12)), mode='edge'); P_[:12] = P_[12]; P_[:, :12] = False; P_[:, -12:] = False; P_[-12:] = False
    K = ndi.binary_fill_holes(ndi.binary_closing(P_, iterations=4)); K = ndi.binary_opening(K, iterations=2)[12:-12, 12:-12]; K[0] = K[1]
    idx = ndi.distance_transform_edt(np.isnan(r), return_distances=False, return_indices=True); rf = r[tuple(idx)]
    rf = ndi.median_filter(rf, size=5)
    rs_ = ndi.gaussian_filter(rf, (1.6, 1.6), mode='nearest')
    x_ = np.sin(AL) * rs_; rs_ = rs_ - 2.2 * np.exp(-(x_ / 5.0) ** 2)   # 正中の浅い溝
    Q = np.stack([dirs[..., 0] * rs_, cy + dirs[..., 1] * rs_, ZZ], -1); ni, nj = AL.shape; ii = np.arange(ni * nj).reshape(ni, nj)
    q = K[:-1, :-1] & K[1:, :-1] & K[:-1, 1:] & K[1:, 1:]
    a0, b0, c0, d0 = ii[:-1, :-1][q], ii[1:, :-1][q], ii[1:, 1:][q], ii[:-1, 1:][q]
    w = trimesh.Trimesh(Q.reshape(-1, 3), np.vstack([np.c_[a0, b0, c0], np.c_[a0, c0, d0]]), process=False)
    c = w.triangles_center; ow = np.c_[c[:, 0], c[:, 1] - cy, 0 * c[:, 0]]
    if (w.face_normals * ow).sum(1).mean() < 0: w.invert()
    w.remove_unreferenced_vertices(); return w
parts['FJ1452'] = resheet(parts['FJ1452']); parts.pop('FJ1448', None); log('abs sheet', len(parts['FJ1452'].faces))
if FORM:   # ここから先は、わきと股を開いた皮ふ（carve.py）で作る
    from weights import BUTTOCK, Weights, graph, knob, matrices
    z_ = np.load(FORM + '/form.npz'); skin = trimesh.Trimesh(z_['V'], z_['T'], process=False); Fskin = z_['F']; W = Weights(OBJ, FORM); wall = trimesh.Trimesh(z_['wall'], z_['T'], process=False)
    # 手: 手首で切りそろえずに、腱を指の付け根まで続け、手の中の筋肉（光らせない）を足す
    for k in HAND: MUSCLES[k] = (None, 'spindle', {}, 2.0); parts[k] = load(k)
    KNUCKLE = np.array([W.at[k + 'AR'] for k in ('lit', 'rng', 'mid', 'idx')])[::-1]; THUMB_ = [W.at['thuBR'], W.at['thuCR'], W.thumbtip]
    def beyond(x, y, z):   # 指の付け根の関節から、指の先の方へ何 mm か（親指は、付け根から2つめの関節から）。手でない所は、大きな負の数
        u = 0.88 * (np.interp(x, KNUCKLE[:, 0], KNUCKLE[:, 2]) - z) - 0.47 * (y + 140); a, b = THUMB_[0], unit3(THUMB_[2] - THUMB_[0]); p = [q - o for q, o in zip((x, y, z), a)]
        t = sum(q * o for q, o in zip(p, b)); r = np.sqrt(np.maximum(sum(q * q for q in p) - t * t, 0)); return np.where((x < -170) & (z < 850), np.where((r < 17) & (x < -292), t, u), -999.0)
    # おしりの下: 大臀筋の下の縁から下は、筋肉が皮ふから 3〜4cm も奥にあって、前に倒れたりしゃがんだりすると、中の空いた袋と、浮いた縁に見える。
    # 縁の線（BUTTOCK）で皮ふの 15mm 内側、離れるほど深くなる面 plump まで、筋肉を外へ寄せ（swell）、芯もふくらませる（make_core）
    def plump(x, y, z):
        u = z - np.interp(-x, *BUTTOCK); k = smoothstep(680, 725, z); return 15 + .09 * np.maximum(-u, 0) + .22 * np.maximum(u, 0) + 14 * k * smoothstep(-84, -118, x) + 40 * (1 - smoothstep(-122 - 28 * k, -84 - 38 * k, x) * smoothstep(-132, -92, y) * smoothstep(560, 620, z))   # 大臀筋の下の外のかど（k）では、ももの横のくぼみまで
    a_ = [np.arange(o, e, 4.) for o, e in ((-160, 17), (-170, 58), (540, 900))]; p_ = np.stack(np.meshgrid(*a_, indexing='ij'), -1); s_ = at(Fskin, p_.reshape(-1, 3)).reshape(p_.shape[:3])
    over = s_ - at(Fcore, p_.reshape(-1, 3)).reshape(s_.shape) - plump(*np.moveaxis(p_, -1, 0)); over = np.where(over > 3, over, np.maximum(over + 3, 0) ** 2 / 12)   # いちばん外の筋肉が、plump よりどれだけ奥か
    d_ = np.stack(np.gradient(ndi.gaussian_filter(s_, 2)), -1); d_ /= np.linalg.norm(d_, axis=-1, keepdims=True) + 1e-6; SWELL = [ndi.gaussian_filter(-d_[..., k] * over, 1.5) for k in range(3)]
    def swell(v): i = ((v - [a[0] for a in a_]) / 4).T; return np.stack([ndi.map_coordinates(f, i, order=1, mode='constant') for f in SWELL], 1)
    CORNER = [45, 60, 75, 85, 95, 105, 115, 125, 135], [700, 708, 723, 740, 762, 786, 809, 832, 860]   # 大臀筋の外の縁の線。正中から外へ（mm）と、高さ（mm）
    def buttock(m):   # 大臀筋を、正中と股の下まで続く1枚の面にする。左右が離れたままだと、前に倒れたとき、間が逆さの V 字の穴に見える
        b = tuple(slice(int((p - o) / h), int((q - o) / h)) for (p, q), o in zip(((-170, 16), (-160, 60), (600, 980)), lo)); x, y, z = np.meshgrid(*[lo[k] + h * np.arange(b[k].start, b[k].stop) for k in range(3)], indexing='ij', sparse=True)
        o = [x[0, 0, 0], y[0, 0, 0], z[0, 0, 0]]; shape = np.broadcast_shapes(x.shape, y.shape, z.shape); p = np.vstack([trimesh.sample.sample_surface(m, int(m.area), seed=1)[0], m.vertices]); i = np.round((np.vstack([p, p * [-1, 1, 1]]) - o) / h).astype(int); i = i[np.all((i >= 0) & (i < shape), 1)]
        occ = np.zeros(shape, bool); occ[tuple(i.T)] = True; d = ndi.distance_transform_edt(~occ) * h; lab, _ = ndi.label(d > 3); out = lab == lab[0, 0, 0]; A = ndi.gaussian_filter(np.where(out, -ndi.distance_transform_edt(out), ndi.distance_transform_edt(~out)) * h - 3, 1.)
        A = A - 45 * smoothstep(-6, 32, np.interp(-x, *CORNER) - z) - 14 * smoothstep(-4, 18, z - np.interp(-x, [0, 10, 20, 30, 40, 48, 56], [812, 820, 838, 858, 880, 910, 960]))   # 外の下のかどは丸く、仙骨のわきの V 字の縁はまっすぐに、もぐらせる
        u = z - np.interp(-x, *BUTTOCK); deep = plump(x, y, z) - 1 + 8 * smoothstep(4, -8, np.where(x < -30, u, 9)) + 50 * smoothstep(-20, -30, x) * smoothstep(-40, -60, y) + 14 * smoothstep(-122, -142, y) + 50 * smoothstep(-8, -28, u) * (x < -30) + 50 * smoothstep(20, 60, u) + 50 * smoothstep(-58, -78, x)
        # 股の下をまたいで、内ももの上の端まで（内転筋の上の端の、切れ端のような先をおおう）
        web = 9 - 1.5 * smoothstep(-60, -95, y) + 16 * smoothstep(748, 724, z - 22 * smoothstep(-100, -132, y)) + (5 + 11 * smoothstep(-10, -22, x)) * smoothstep(-126, -144, y) + 50 * smoothstep(-30, -44, x) + 50 * smoothstep(795, 835, z) + 20 * smoothstep(-30, -5, y)
        s = Fskin[b]
        for e in deep, web: P = np.minimum(s - e, e + 9 - s); A = np.maximum(A, P) + np.maximum(6 - np.abs(A - P), 0) ** 2 / 24
        v, f, _, _ = measure.marching_cubes(A.astype(np.float32), 0.0); q = max(trimesh.Trimesh(v * h + o, f, process=False).split(only_watertight=False), key=lambda q: len(q.faces))
        if q.volume < 0: q.invert()
        return taubin(cut_half(q), 8)
    def ribs(x, y, z):   # わき腹の、前鋸筋（FJ1459）の先が、指のように並ぶ所で 1
        a = np.degrees(np.arctan2(-x, -(y + 95))); return smoothstep(58, 66, a) * smoothstep(104, 96, a) * smoothstep(1085, 1102, z) * smoothstep(1255, 1235, z) * smoothstep(-172, -164, x)
    RIDGE = cKDTree(np.vstack([bones['FJ3362'].vertices, np.linspace((-92, -2, 1316), (-142, -30, 1336), 30)]))
    def ridge(v): return smoothstep(18, 8, RIDGE.query(v)[0])   # 鎖骨と、肩甲骨のとげ（三角筋と僧帽筋の間）に沿った所で 1
    def bare(v): return np.maximum(ribs(*v.T), ridge(v))   # 筋肉の切れ目から、下の芯がのぞく所
    def elbow(v): return smoothstep(42, 34, knob(*v.T)) * (v[:, 0] < -160)   # 肘の先の、曲げると芯が筋肉の上へ出てくる所（weights.py の bony）
else: np.savez(os.path.join(OUT, '..', 'skin.npz'), V=skin.vertices, T=skin.faces, LV=lat.vertices, LT=lat.faces)   # carve.py が使う

# ---------- 芯 ----------
BELLY = [11, 28, 47, 67, 87, 109, 129, 138], [795, 807, 812, 825, 846, 869, 894, 914]   # 腹の下の縁（鼠径部）の線。正中から外へ（mm）と、高さ（mm）
WRIST_DEEP = lambda z: np.where(z > 800, 3.2 + 0.16 * np.maximum(z - 806, 0), 70)   # 手首: 手の芯だけが浅いと、境に段ができて、手袋をはめたように見える。前腕の先の1/3から、手へ向かって少しずつ浅くする（皮ふからの深さ mm）
def make_core():
    X, Y, Z = np.meshgrid(*[lo[k] + h * np.arange(shp[k]) for k in range(3)], indexing='ij', sparse=True)
    hand = smoothstep(-172, -190, X) * smoothstep(832, 800, Z)
    foot = smoothstep(42, 8, Z)
    head = smoothstep(1392, 1432, Z)
    ins = 70 - np.maximum(np.maximum(hand, foot) * (70 - 3.2), head * (70 - 6.0))
    if FORM: ins = np.where(hand > 0, ins + hand * (0.4 - 1.4 * smoothstep(-8, 8, beyond(X, Y, Z))), ins)   # 指の芯は、皮ふのすぐ内側まで。甲と手のひらは、上に腱と筋肉がのる分、深く
    if FORM: ins = np.where(X < -172, np.minimum(ins, WRIST_DEEP(Z)), ins)
    F = np.maximum(Fcore - 3.2, Fskin - ins)
    if FORM: b = (slice(86, None), slice(None), slice(586, 676)); F[b] = np.maximum(F[b], Fcore[b] - 3.2 + 2.4 * ribs(X[b[0]], Y, Z[:, :, b[2]]))   # 前鋸筋の先の間の溝は、底を浅くする。深いと、黒いギザギザ（サメの歯）に見える
    if FORM: b = (slice(84, None), slice(60, 150), slice(690, 742)); v = np.stack([q.ravel() for q in np.meshgrid(*[lo[k] + h * np.arange(shp[k])[b[k]] for k in range(3)], indexing='ij')], 1); F[b] = np.maximum(F[b], Fcore[b] - 3.2 + 2.4 * ridge(v).reshape(F[b].shape))   # 鎖骨と、肩甲骨のとげに沿った溝も（腕を前へ出すと、肩の玉と背中の間が、三日月形に黒く開く）
    if FORM:   # もとのデータでは空洞の所を、皮ふの d mm 内側までの丸い詰め物でふさぐ: 骨盤の底（深く曲げると、後ろから穴が見える）と、下腹の中（横から、脚の付け根のすき間ごしに、向こう側が透ける）と、肘（曲げると、内側に黒いすき間が開く）と、大転子の後ろの空洞（口が、大臀筋の外の縁に出る）と、腰骨の上（広背筋と腹の間の三角のすき間から、中の空洞が見える）
        fill = [((0, -76, 808), (44, 74, 58), 14, 0, 0), ((0, -130, 900), (55, 60, 85), 20, -45, 24), ((-204, -64, 1052), (36, 32, 50), 14, 0, 0), ((-112, -44, 797), (30, 28, 28), float(at(Fskin, np.array([[-124., -33, 795]]))[0]) + 1, 0, 0), ((-84, -70, 962), (34, 46, 42), 28, 0, 0)]
        # 鼠径部（腹の下の縁に沿って、恥骨から骨盤の前の角まで）: 縁の下が深い溝だと、寝たときや丸まったときに、口が開いたように見える。腹の裏へは、深くする（丸まると、腹の上へ突き出る）
        for x, z, d in ((-28, 798, 27), (-39, 801, 32), (-50, 804, 38), (-65, 812, 43), (-80, 824, 42), (-95, 842, 38), (-110, 858, 36), (-125, 876, 34)):
            y = np.arange(-230, -60, .5); y = y[(at(Fskin, np.stack([np.full(len(y), x), y, np.full(len(y), z)], 1).astype(float)) > 0).argmax()]; fill.append(((x, y + d + 29, z), (34, 34, 34), d, 12, 12))
        fill += [((-83, -107, 384), (22, 17, 24), 9, 0, 0), ((-83, -102, 384), (36, 24, 38), 13, 0, 0), ((-82, -104, 420), (24, 15, 30), 13, 0, 0)]   # 膝の皿と、そのまわり・上の腱
        for c, r, d, up, more in fill:   # 腹の下の縁より up mm 上では（負なら、縁では）、more mm 深くする
            b = tuple(slice(max(int((p - 1.2 * q - o) / h), 0), int((p + 1.2 * q - o) / h)) for p, q, o in zip(c, r, lo)); x, y, z = X[b[0]], Y[:, b[1]], Z[:, :, b[2]]
            if up: q = (z - np.interp(-x, *BELLY)) / abs(up); d = d + more * np.clip(q if up > 0 else 1 - q, 0, 1)
            a = np.minimum(Fskin[b] - d, r[0] * (1 - np.sqrt(((x - c[0]) / r[0]) ** 2 + ((y - c[1]) / r[1]) ** 2 + ((z - c[2]) / r[2]) ** 2))); F[b] = np.maximum(F[b], a) + np.maximum(8 - np.abs(F[b] - a), 0) ** 2 / 32
        b = tuple(slice(int((p - o) / h), int((q - o) / h)) for (p, q), o in zip(((-160, 16), (-170, 58), (540, 900)), lo)); a = Fskin[b] - plump(X[b[0]], Y[:, b[1]], Z[:, :, b[2]]) - 3 - 3 * smoothstep(6, 30, Z[:, :, b[2]] - np.interp(-X[b[0]], *BUTTOCK)); F[b] = np.maximum(F[b], a) + np.maximum(8 - np.abs(F[b] - a), 0) ** 2 / 32   # おしりの下
        x, y, z = X[b[0]], Y[:, b[1]], Z[:, :, b[2]]; F[b] -= 5 * smoothstep(4, 16, z - np.interp(-x, *CORNER)) * smoothstep(-55, -75, x) * smoothstep(-138, -126, x) * smoothstep(-80, -62, y)   # 大臀筋の外の縁から中では、芯を深くする。浅い角度で交わると、曲げたとき、境の線が波うつ
    F = np.minimum(F, Fskin - (2.6 - 0.6 * (hand > 0) if FORM else 2.6))
    if FORM: b = (slice(0, 84), slice(None), slice(360, 476)); fingers = ndi.gaussian_filter(F[b].astype(np.float32), 0.6)
    F = ndi.gaussian_filter(F.astype(np.float32), 1.1)
    if FORM: F[b] += (fingers - F[b]) * hand[b[0], :, b[2]]
    k0 = int((1380 - lo[2]) / h); Fh = ndi.gaussian_filter(F[:, :, k0:], 2.0 if FORM else 4.0); w_ = smoothstep(1398, 1440, Z[:, :, k0:]); F[:, :, k0:] = F[:, :, k0:] * (1 - w_) + Fh * w_   # 頭の中は、目鼻を作らずなめらかに
    v, f, _, _ = measure.marching_cubes(F, 0.0)
    m = trimesh.Trimesh(v * h + lo, f, process=False)
    m = max(m.split(only_watertight=False), key=lambda q: len(q.faces))
    if (m.face_normals * np.array([[0, 1, 0]])).sum(1)[m.triangles_center[:, 1] > 0].mean() < 0: m.invert()
    m = cut_half(m); taubin(m, 12); return m
core = make_core(); log('core', len(core.faces))
if FORM: near_core = cKDTree(core.vertices); core_n = np.asarray(core.vertex_normals)
def surface_up(k, v):   # 手の腱と筋肉・胸鎖乳突筋の上の方は、皮ふから深くて芯に隠れるので、太さの形のまま、頂が芯から 1.5mm 出る所まで持ち上げる
    w = np.maximum((v[:, 0] < -170) * smoothstep(900, 850, v[:, 2]), (k == 'FJ1595') * smoothstep(1392, 1412, v[:, 2])); i = np.where(w > 0)[0]
    if len(i) == 0: return v
    j = near_core.query(v[i])[1]; d = ((v[i] - core.vertices[j]) * core_n[j]).sum(1); near = cKDTree(v[i]).query_ball_point(v[i], 5.0); top = np.array([d[q].max() for q in near])
    up = np.clip(1.5 - top, 0, 9) * smoothstep(-9, -6, top); up = np.array([up[q].mean() for q in near]) * w[i]; v[i] += core_n[j] * up[:, None]; return v

# ---------- 筋肉: 半分に切る・手首と足首の先を落とす・皮ふの内側へ押し込む ----------
def prep(k, m):
    if FORM and k == 'FJ1444': return None   # 大腿二頭筋の短い方: 膝の裏に切れ端だけが見えていて、膝を曲げるとかぎ形にめくれる
    m = cut_half(m)
    c = m.triangles_center
    drop = ((c[:, 0] < -170) & (c[:, 2] < 806)) | (c[:, 2] < 14)
    if FORM: drop = (beyond(*c.T) > 7) | (c[:, 2] < 14)
    if k == 'FJ1518': drop |= (m.vertices[m.faces][:, :, 0].max(1) > -201) & (c[:, 2] < 925)   # 元のデータのとげ
    if drop.any(): m.update_faces(~drop); m.remove_unreferenced_vertices()
    if len(m.faces) == 0: return None
    v = m.vertices.copy()
    if FORM and k == 'FJ1452':   # 腹の下の縁（鼠径部）を、内へ丸める。厚い前かけのように浮いていると、寝たときや丸まったときに、口が開いたように見える
        x = -v[:, 0]; up = v[:, 2] - np.interp(x, *BELLY)
        v += grad(Fskin, v) * (np.interp(x, [10, 28, 45, 110, 130, 145], [1, 5, 11, 11, 5, 0]) * np.clip(1 - up / 34, 0, 1.1) ** 2 * (v[:, 1] < -90))[:, None]
    if FORM and k in ('FJ1418', 'FJ1438', 'FJ1442'):   # おしりと、ももの横の筋肉が、腸脛靱帯の下へ入る縁: 浅い角度ですれ違うと、三角形のあらさでギザギザになるので、手前から急にもぐらせる
        v += grad(Fcore, v) * (4 * smoothstep(.6, 3, at(Fcore, v)) * smoothstep(-70, -100, v[:, 0]))[:, None]
    if FORM: v += swell(v)
    if FORM and k == 'FJ1419': v += grad(Fskin, v) * (12 * smoothstep(846, 822, v[:, 2]))[:, None]   # 中臀筋の下の先: 大臀筋の外の縁のそばに、浮いた切れ端が出ないように
    if FORM and k in ('FJ1433', 'FJ1442', 'FJ1443'):   # ももの前の筋肉の下の端: 膝の皿の上をまわるアーチの線で、丸くもぐらせる
        u = v[:, 2] - np.maximum(404 - ((v[:, 0] + 86) / 30) ** 2 * 10, 394); v += grad(Fskin, v) * (9 * smoothstep(8, -6, u) * (v[:, 1] < -60))[:, None]
    for _ in range(2):
        s = at(Fskin, v); bad = s < 2.4
        if bad.any(): v[bad] += grad(Fskin, v[bad]) * (2.4 - s[bad])[:, None]
    m.vertices = surface_up(k, v) if FORM else v
    if FORM and k in ('FJ1433', 'FJ1442', 'FJ1443'): m.update_faces(m.vertices[m.faces][:, :, 2].min(1) > 385); m.remove_unreferenced_vertices()   # 膝の皿の下の腱は、入れない（光らない台形の切れ端に見える）。形は、芯に残る
    return buttock(m) if FORM and k == 'FJ1418' else m
full = {k: prep(k, m) for k, m in parts.items()}
full = {k: m for k, m in full.items() if m is not None}

# ---------- 外から見えない面を捨てる ----------
def mirrored(m):
    q = m.copy(); v = q.vertices.copy(); v[:, 0] *= -1; q.vertices = v; q.invert(); return q
def dirs_n(n):
    i = np.arange(n) + 0.5; ph = np.arccos(1 - 2 * i / n); th = np.pi * (1 + 5 ** 0.5) * i
    return np.stack([np.cos(th) * np.sin(ph), np.sin(th) * np.sin(ph), np.cos(ph)], 1)
if not FORM:
    half = trimesh.util.concatenate(list(full.values()) + [core])
    scene = RayMeshIntersector(trimesh.util.concatenate([half, mirrored(half)]))
    log('scene', len(half.faces))
D = dirs_n(90); D = D[np.abs(D[:, 2]) < 0.75]
def visible(m, off=1.6):
    c = m.triangles_center; n = m.face_normals; vis = np.zeros(len(c), np.int16)
    for d in D:
        t = n @ d > 0.05; idx = np.where(t)[0]
        if len(idx) == 0: continue
        hit = scene.intersects_any(c[idx] + n[idx] * off, np.broadcast_to(d, (len(idx), 3)))
        vis[idx[~hit]] += 1
    return vis
# フォーム用の体は、どの姿勢でも穴があかないように、「皮ふの外まで、ほかの筋肉にさえぎられずに出られる面」を残す。
# 腕と胴のように、立ち姿では向かい合っている所も残り、大きな筋肉の真下にある面（曲げたときに突き出る）は捨てられる
def seen(ms, others=(), off=1.6):   # メッシュごとの、面の見えた回数。others は、さえぎるだけの相手
    if not FORM: return [visible(m, off) for m in ms]
    m = trimesh.util.concatenate(list(ms) + list(others)); nf = sum(len(q.faces) for q in ms); c = m.triangles_center[:nf]; n = m.face_normals[:nf]; vis = np.zeros(nf, int)
    walls = trimesh.util.concatenate([m, mirrored(m), wall, mirrored(wall)]); sc = RayMeshIntersector(walls); inner = 2 * len(m.faces)
    for d in dirs_n(90):
        i = np.where(n @ d > 0.35)[0]; hit = sc.intersects_first(c[i] + n[i] * off, np.broadcast_to(d, (len(i), 3))); vis[i[(hit < 0) | (hit >= inner)]] += 1
    log('seen', nf, int((vis >= 2).sum())); return np.split(vis, np.cumsum([len(q.faces) for q in ms])[:-1])
def smooth_border(m, it=12):   # 開いた縁のぎざぎざを、縁に沿ってならす
    e = np.sort(m.edges, 1); u, c = np.unique(e, axis=0, return_counts=True); be = u[c == 1]
    if len(be) == 0: return m
    n = len(m.vertices); W = sp.coo_matrix((np.ones(len(be) * 2), (np.r_[be[:, 0], be[:, 1]], np.r_[be[:, 1], be[:, 0]])), shape=(n, n)).tocsr()
    deg = np.asarray(W.sum(1)).ravel(); I = np.where((deg == 2) & (np.abs(m.vertices[:, 0]) > 0.05))[0]; v = np.array(m.vertices)
    for _ in range(it): v[I] = 0.5 * v[I] + 0.25 * (W[I] @ v)
    m.vertices = v; return m
def cull(m, s, need, ring, frag, hole=30):   # s: 面の見えた回数
    s = s >= need
    vm = np.zeros(len(m.vertices), bool); vm[m.faces[s].ravel()] = True; e = m.edges_unique
    for _ in range(ring):
        w = vm.copy(); w[e[:, 0]] |= vm[e[:, 1]]; w[e[:, 1]] |= vm[e[:, 0]]; vm = w
    kf = vm[m.faces].all(1)
    # 捨てる側の小さな島は、穴になるので戻す
    adj = m.face_adjacency; gone = ~kf; ga = adj[gone[adj].all(1)]
    for c in trimesh.graph.connected_components(ga, nodes=np.where(gone)[0]):
        if len(c) <= hole: kf[c] = True
    q = m.copy(); q.update_faces(kf); q.remove_unreferenced_vertices()
    if len(q.faces) == 0: return None
    ar = q.area_faces; tot = ar.sum()
    cc = [c for c in trimesh.graph.connected_components(q.face_adjacency, nodes=np.arange(len(q.faces))) if len(c) >= frag and ar[c].sum() > max(70.0, 0.03 * tot)]
    if not cc: return None
    mk = np.zeros(len(q.faces), bool); mk[np.concatenate(cc)] = True; q.update_faces(mk); q.remove_unreferenced_vertices(); return q
def trim(m, s, more=0, fold=0, low=-999, high=9999, level=0.3):   # フォーム用の cull。s を面に沿ってならし、等高線で三角形を切る（面ごとに残すか決めると、縁が階段になり、曲げたときに目立つ）。more: 等高線の先を、三角形いくつ分残すか。fold: その先を、何 mm 内へ折りこむか。low・high: それをする高さ
    f = m.faces; v = np.asarray(m.vertices); n = len(v); a = np.repeat(m.area_faces, 3); W_ = graph(*m.edges_unique.T, n); deg = np.asarray(W_.sum(1)).ravel(); on = lambda v: (v[:, 2] > low) & (v[:, 2] < high)
    x = np.bincount(f.ravel(), a * np.repeat(np.clip(s / 5, 0, 1), 3), n) / np.bincount(f.ravel(), a, n)
    for _ in range(4): x = 0.5 * x + 0.5 * (W_ @ x) / deg
    x -= level; _, g = sp.csgraph.connected_components(W_.multiply((x < 0)[:, None]).multiply((x < 0)[None]), directed=False)
    x[(x < 0) & (np.bincount(g)[g] < 12)] = 1e-3   # 小さな穴は、ふさぐ
    e = m.edges_unique; y = x.copy()
    for _ in range(more): z = y.copy(); np.maximum.at(z, e[:, 0], y[e[:, 1]]); np.maximum.at(z, e[:, 1], y[e[:, 0]]); y = z
    if fold:
        for _ in range(3): y = 0.5 * y + 0.5 * (W_ @ y) / deg
    y = np.where(on(v), y, x)
    if fold: a, b = e[(x[e[:, 0]] < 0) != (x[e[:, 1]] < 0)].T; u = (x[a] / (x[a] - x[b]))[:, None]; p = v[a] * (1 - u) + v[b] * u; HEM.append(p[on(p)]); v = v + grad(Fskin, v) * (fold * on(v) * smoothstep(-.1, -.3, x))[:, None]
    x = y; t = x[f] >= 0; k = t.sum(1); r = np.arange(len(f)); i = np.where(k == 1, t.argmax(1), (~t).argmax(1)); a, b, c = (f[r, (i + j) % 3] for j in range(3)); m1, m2 = k == 1, k == 2; cut = m1 | m2
    e = np.sort(np.r_[np.c_[a, b][cut], np.c_[a, c][cut]], 1); e, inv = np.unique(e, axis=0, return_inverse=True); inv = inv.ravel() + n; ab, ac = -np.ones((2, len(f)), int); ab[cut], ac[cut] = np.split(inv, 2)
    u = (x[e[:, 0]] / (x[e[:, 0]] - x[e[:, 1]]))[:, None]; v = np.vstack([v, v[e[:, 0]] * (1 - u) + v[e[:, 1]] * u])
    q = trimesh.Trimesh(v, np.vstack([f[k == 3], np.c_[a, ab, ac][m1], np.c_[ab, b, c][m2], np.c_[ab, c, ac][m2]]), process=False)
    if len(q.faces) == 0: return None
    q.update_faces(q.nondegenerate_faces()); ar = q.area_faces; mk = np.zeros(len(q.faces), bool)
    for c in trimesh.graph.connected_components(q.face_adjacency, nodes=np.arange(len(q.faces))): mk[c] = len(c) >= 6 and ar[c].sum() > max(70.0, 0.03 * ar.sum())
    if not mk.any(): return None
    q.update_faces(mk); q.remove_unreferenced_vertices(); q = smooth_border(q, 4)
    if not fold: return lift(q)
    v = np.array(q.vertices); r = np.array(smooth_border(q, 12).vertices); q.vertices = v; q = lift(q); q.vertices = np.where(on(v)[:, None], r, q.vertices); return q
def lift(m, gap=1.2):   # 芯のすぐ下にもぐる頂点を、芯の上へ出す（ほとんど重なる2つの面がまざって、縁がぎざぎざに見えるのを防ぐ）
    v = np.array(m.vertices); i = near_core.query(v)[1]; n = core_n[i]; h_ = ((v - core.vertices[i]) * n).sum(1); b = (h_ > -8) & (h_ < gap); v[b] += n[b] * (gap - h_[b])[:, None]; m.vertices = v; return m
def snap(m):   # 正中の縁の頂点を、ぴったり x=0 にそろえる（左右の継ぎ目を消す）
    e = np.sort(m.edges, 1); u_, c_ = np.unique(e, axis=0, return_counts=True); b = np.unique(u_[c_ == 1]); v = np.array(m.vertices)
    b = b[np.abs(v[b, 0]) < 3.0]; v[b, 0] = 0; m.vertices = v; return m
class Fine:   # 細かい元メッシュの法線を、まわりの平均で写す
    def __init__(self, m): self.t = cKDTree(m.vertices); self.n = np.array(m.vertex_normals)
    def __call__(self, v, sig, k=16):
        d, i = self.t.query(v, k=k); w = np.exp(-(d / sig) ** 2)[..., None] + 1e-6; n = (self.n[i] * w).sum(1); return n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-9)

# ---------- 簡略化してから、見えない面を捨てる ----------
# 筋肉の面の数は、手の腱が出るように。右半身の合計が 75,000 面までに収まる、いちばん大きい数にする
N_MUS, N_CORE, N_SKIN = 43000 if FORM else 46000, 11500, 16500
fine = {}; vis_area = {}
for k, m in full.items():
    m.merge_vertices(digits_vertex=2); m.update_faces(m.nondegenerate_faces()); m.remove_unreferenced_vertices()
    smooth_border(m); taubin(m, 6)
    if FORM and k == 'FJ1459': trimesh.smoothing.filter_laplacian(m, lamb=0.5, iterations=24, volume_constraint=False)   # 前鋸筋の先を、とがった歯ではなく、指先のように丸く
    fine[k] = Fine(m)
# まず粗く減らして見える割合を測り、見える面積に合わせて細かさを配る
rough = {k: decimate(m, max(200, m.area / 45.0), 1.0) for k, m in full.items()}
for (k, m), s_ in zip(rough.items(), seen(rough.values(), [decimate(core, 12000)])):
    s_ = s_ >= 2
    if s_.sum() >= 6: vis_area[k] = float(m.area_faces[s_].sum())
log('visible area', len(vis_area), round(sum(vis_area.values())))
wt = {k: MUSCLES[k][3] * (1.0 if MUSCLES[k][0] else 0.75) for k in vis_area}
def tuck(m):   # 簡略化で皮ふの外へ飛び出した頂点（とげ）を、内側へ戻す
    v = np.array(m.vertices)
    for _ in range(4):
        s_ = at(Fskin, v); b_ = s_ < 2.0
        if not b_.any(): break
        v[b_] += grad(Fskin, v[b_]) * np.minimum(2.2 - s_[b_], 12)[:, None]
    m.vertices = v; return m
HEM = []; HEMS = {'FJ1418': (3, 6), 'FJ1419': (2, 5), **{k: (2, 5, -999, 430) for k in ('FJ1433', 'FJ1442', 'FJ1443')}, **{k: (2, 0, 695) for k in ('FJ1395', 'FJ1402', 'FJ1403', 'FJ1421', 'FJ1435', 'FJ1436')}}   # 大臀筋と中臀筋の縁と、ももの前の筋肉の下の端（膝の上）は、まわりの面の下へ折りこむ（切りっぱなしだと、曲げたときに浮いて、下が見える）。もも裏と内ももの筋肉は、大臀筋の縁の下へ、少しだけ長く残す。HEM: 折り目の点
def run(scale):
    HEM.clear(); out = {}; ms = {k: decimate(full[k], max(120, full[k].area * wt[k] * scale), 1.0) for k in vis_area}
    for (k, q), s_ in zip(ms.items(), seen(ms.values(), [decimate(core, 12000)])):
        q = trim(q, s_, *HEMS.get(k, ())) if FORM else cull(q, s_, 2, 1, 6)
        if q is not None and len(q.faces) > 12: out[k] = snap(tuck(q))
    return out
scale = N_MUS / (sum(vis_area[k] * wt[k] for k in vis_area) * 1.35)
dec = run(scale); got = sum(len(m.faces) for m in dec.values()); log('try', got)
for _ in range(3):
    if 0.94 < got / N_MUS < 1.02: break
    scale *= (N_MUS / got) ** 1.15; dec = run(scale); got = sum(len(m.faces) for m in dec.values()); log('try', got)
log('muscles decimated', len(dec), got)
if FORM:   # ほかの筋肉のすぐ下（1〜3mm）を通る所は、境がぎざぎざになり、隠れていた面が顔を出す。手前から深くもぐらせる: 大円筋（FJ1507）は、広背筋の下（腕を上げると見える）。大胸筋の下の端（FJ1446 の、高さ 1165mm より下）は、腹の下（光っている腹の上の、青い切れ端になる）
    for k, l, z in ('FJ1507', 'LAT', 9999), ('FJ1446', 'FJ1452', 1145):
        m, q = dec[k], dec[l]; v = np.array(m.vertices); c, d, t = trimesh.proximity.closest_point(q, v); n = q.face_normals[t]; up = ((v - c) * n).sum(1)
        m.vertices = v - n * (6 * smoothstep(3, 0, up) * (np.abs(up) > 0.8 * d) * (d < 14) * smoothstep(z + 20, z, v[:, 2]))[:, None]
fine_core = Fine(core); n0 = 24000; FINE_CORE = None
if FORM: N_CORE += 2500; v = core.vertices; FINE_CORE = 1 + 40 * smoothstep(-178, -196, v[:, 0]) * smoothstep(850, 800, v[:, 2]) + 12 * smoothstep(38, 24, knob(*v.T))   # 手は細かく（指が、ひとかたまりに見えないように）。肘の先も
for _ in range(3):
    q = decimate(core, n0, 3.0, FINE_CORE); s_ = seen([q], dec.values())[0]; s_ = s_ + (elbow(q.triangles_center) > 0) if FORM else s_; core_d = snap(cull(q, s_, 1, 3 if FORM else 2, 60, 160)); g = len(core_d.faces); log('core try', n0, g)
    if g < N_CORE * 1.05: break
    n0 = int(n0 * N_CORE / g)
sk = cut_half(skin); taubin(sk, 6); fine_skin = Fine(sk)
def remesh(m, n):   # 曲がりに合わせた、なるべく均一な三角形に張り直す（輪郭の角ばりを防ぐ）
    L_ = 15.0
    for _ in range(5):
        ms = ml(m); ms.meshing_isotropic_explicit_remeshing(iterations=7, adaptive=True, targetlen=pymeshlab.PureValue(L_), checksurfdist=True, maxsurfdist=pymeshlab.PureValue(0.5), featuredeg=75)
        q = unml(ms); g = len(q.faces); log('remesh', round(L_, 2), g)
        if 0.93 < g / n < 1.03: break
        L_ *= (g / n) ** 1.2
    return q
sk_d = remesh(sk, N_SKIN)
if FORM:   # 肘の先と手首は、曲げると三角形が引きのばされて、輪郭が角ばるので、細かくする
    v = np.asarray(sk_d.vertices); fine_ = np.maximum(smoothstep(66, 60, np.linalg.norm(v - W.at['foreR'], axis=1)) * (v[:, 0] < -162), smoothstep(52, 46, np.linalg.norm(v - W.at['handR'], axis=1)))
    ms = pymeshlab.MeshSet(); ms.add_mesh(pymeshlab.Mesh(v.astype(float), np.asarray(sk_d.faces, np.int32), v_scalar_array=fine_.astype(float))); ms.compute_selection_by_condition_per_vertex(condselect='q > 0.5'); ms.compute_selection_transfer_vertex_to_face(inclusive=False)
    ms.meshing_isotropic_explicit_remeshing(iterations=5, selectedonly=True, targetlen=pymeshlab.PureValue(8.0), featuredeg=75); sk_d = unml(ms); log('fine skin', len(sk_d.faces))
sk_d = snap(sk_d)
log('core', len(core_d.faces), 'skin', len(sk_d.faces))

# ---------- 筋の流れ ----------
def unit(a): a = np.asarray(a, float); return a / np.linalg.norm(a)
def pencil(v, P, a):
    a = unit(a); t = unit(np.cross(a, [0.123, 0.456, 0.88])); b = np.cross(a, t)
    d = v - np.asarray(P, float); x, y = d @ t, d @ b
    # 扇の真ん中を角度0にして、つなぎ目をメッシュの外へ追い出す
    c = np.arctan2(y.mean(), x.mean()); ang = np.angle(np.exp(1j * (np.arctan2(y, x) - c)))
    return ang, np.hypot(x, y)
def fibers(k, m):
    kind, arg = MUSCLES[k][1], MUSCLES[k][2]
    v = np.asarray(m.vertices); SP = 4.4
    if kind == 'fan':
        ang, r = pencil(v, **arg)
        s = ang * np.percentile(r, 60) / SP
        t = (r - r.min()) / (np.ptp(r) + 1e-6)
        meat = np.ones(len(v))
        if k in ('FJ1464','FJ1447','FJ1446','FJ1468','FJ1467','FJ1513','FJ1419'): meat = smoothstep(0.0, 0.22, t)
        if k == 'LAT':
            meat = np.clip(smoothstep(6, 62, -v[:, 0] - (1060 - np.minimum(v[:, 2], 1060)) * 0.35 + 6), 0, 1)
        if k in ('FJ1448',): meat = np.zeros(len(v))
        return m, s, t, meat
    if kind == 'sheet':
        # 腹: まん中寄り（腹直筋）は縦、外側（腹斜筋）は斜め
        c = v[m.faces].mean(1)
        zc = np.array([780, 850, 930, 1010, 1080, 1140, 1230]); xc = np.array([20, 34, 52, 64, 70, 74, 76])
        rect = -c[:, 0] < np.interp(c[:, 2], zc, xc)
        f = m.faces.copy(); nv = len(v)
        vv = np.vstack([v, v]); ff = f.copy(); ff[rect] += nv
        m2 = trimesh.Trimesh(vv, ff, process=False)
        al = np.arctan2(-v[:, 0], -(v[:, 1] + 95)); u = al * 118
        b = np.radians(48)
        s = np.r_[(-u * np.sin(b) + v[:, 2] * np.cos(b)) / SP, v[:, 0] / SP + 300]
        t = np.r_[np.clip(u / 200, 0, 1), np.clip((v[:, 2] - 780) / 420, 0, 1)]
        meat = np.r_[np.full(nv, 0.72), np.full(nv, 1.0)]
        used = np.unique(ff); mp = -np.ones(2 * nv, int); mp[used] = np.arange(len(used))
        return trimesh.Trimesh(vv[used], mp[ff], process=False), s[used] % 4096, t[used], meat[used]
    # 紡錘形
    fv = np.asarray(full[k].vertices); c = fv.mean(0); w, V = np.linalg.eigh(np.cov((fv - c).T)); ax = V[:, 2]
    if ax[2] < 0: ax = -ax
    tt = (fv - c) @ ax; t0, t1 = tt.min(), tt.max(); nb = 22
    ed = np.linspace(t0, t1, nb + 1); mid = (ed[1:] + ed[:-1]) / 2; bi = np.clip(np.digitize(tt, ed) - 1, 0, nb - 1)
    cen = np.array([fv[bi == i].mean(0) if (bi == i).any() else [np.nan] * 3 for i in range(nb)])
    for j in range(3):
        ok = ~np.isnan(cen[:, j]); cen[:, j] = np.interp(np.arange(nb), np.where(ok)[0], cen[ok, j])
    cen = ndi.gaussian_filter1d(cen, 1.3, axis=0, mode='nearest')
    tv = (v - c) @ ax; ctr = np.stack([np.interp(tv, mid, cen[:, j]) for j in range(3)], 1)
    d = v - ctr; e1 = V[:, 1]; e2 = np.cross(ax, e1); x, y = d @ e1, d @ e2
    n = m.vertex_normals.mean(0); base = np.arctan2(n @ e2, n @ e1)
    ang = np.angle(np.exp(1j * (np.arctan2(y, x) - base)))
    rad = np.percentile(np.hypot(x, y), 65); N = max(4, round(2 * np.pi * rad / SP))
    s = ang / (2 * np.pi) * N; t = np.clip((tv - t0) / (t1 - t0), 0, 1)
    # つなぎ目をまたぐ三角形は、頂点を複製して巻き戻しをなくす
    f = m.faces.copy(); af = ang[f]; cross = np.ptp(af, axis=1) > np.pi
    vv, ss, tt2 = [v], [s], [t]; nv = len(v); mp = {}
    for fi in np.where(cross)[0]:
        for j in range(3):
            vi = f[fi, j]
            if ang[vi] < 0:
                if vi not in mp:
                    mp[vi] = nv + len(mp); vv.append(v[vi][None]); ss.append([s[vi] + N]); tt2.append([t[vi]])
                f[fi, j] = mp[vi]
    v2, s2, t2 = np.vstack(vv), np.concatenate(ss), np.concatenate(tt2)
    meat = smoothstep(0.0, 0.12, t2) * smoothstep(0.0, 0.12, 1 - t2)
    if k in ('FJ1394', 'FJ1397'): meat = smoothstep(0.02, 0.2, t2)
    if k == 'FJ1437': meat = smoothstep(0.12, 0.4, t2)
    if k == 'FJ1405': meat = np.zeros(len(t2))
    return trimesh.Trimesh(v2, f, process=False), s2, t2, meat

# ---------- 属性をまとめる ----------
def vnormals(m):   # 同じ位置の頂点（複製）をまとめて、角度の重みつきで法線を出す
    v = np.asarray(m.vertices); key = np.round(v, 3); _, inv = np.unique(key, axis=0, return_inverse=True); inv = inv.ravel()
    tri = v[m.faces]; fn = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]); fnl = np.linalg.norm(fn, axis=1, keepdims=True); fn = fn / (fnl + 1e-12)
    acc = np.zeros((inv.max() + 1, 3))
    for j in range(3):
        a = tri[:, (j + 1) % 3] - tri[:, j]; b = tri[:, (j + 2) % 3] - tri[:, j]
        an = np.arccos(np.clip((a * b).sum(1) / (np.linalg.norm(a, axis=1) * np.linalg.norm(b, axis=1) + 1e-12), -1, 1))
        np.add.at(acc, inv[m.faces[:, j]], fn * an[:, None])
    acc[np.linalg.norm(acc, axis=1) < 1e-9] = [0, 0, 1]
    n = acc[inv]; 
    n[np.abs(v[:, 0]) < 0.01, 0] = 0   # 正中の継ぎ目で、左右の法線をそろえる
    return n / np.linalg.norm(n, axis=1, keepdims=True)

def cut_edge(k): u_, c_ = np.unique(np.sort(dec[k].edges, 1), axis=0, return_counts=True); return dec[k].vertices[np.unique(u_[c_ == 1])]   # 筋肉の、切れ目の縁の点
def fade(k, v, t):   # フォームだけ。筋肉の端が、切り口や段に見える所で、芯に溶けこませる: 首の上の端・手の中・手首・鎖骨の縁
    x, y, z = v.T; a = np.zeros(len(v))
    if k == 'FJ1595': a = smoothstep(1436, 1478, z)   # 胸鎖乳突筋
    elif full[k].vertices[:, 2].max() > 1380 and z.min() > 1100: a = smoothstep(1380, 1418, z)
    a = np.maximum(a, 0.45 * (x < -170) * smoothstep(870, 794, z))   # 手の中は、うっすらと
    if k in ('FJ1447', 'FJ1468', 'FJ1513'):   # 大胸筋の上の部分と三角筋の、鎖骨・肩甲骨のとげに沿った縁（骨の 10mm 下まで）: 浮いたまま切れていると、ちぎった紙のように見える
        b = cut_edge(k); b = b[(ridge(b) > 0) & (b[:, 2] > RIDGE.data[RIDGE.query(b)[1], 2] - 10)]; a = np.maximum(a, smoothstep(8, 1, cKDTree(b).query(v)[0]))
    if k in ('FJ1484', 'FJ1487', 'FJ1489', 'FJ1490', 'FJ1494', 'FJ1495'): a = np.maximum(a, smoothstep(6, 1, cKDTree(cut_edge(k)).query(v)[0]) * smoothstep(895, 872, z))   # 親指へ行く腱の、手首での切れ目の縁: 浮いたままだと、反らした手首の内側に、とげのように出る
    if k == 'FJ1486': a = np.maximum(a, smoothstep(1045, 1020, z))   # 上腕筋の下の端: 深く曲げると、前腕の筋肉の間から、赤く光って見える
    if k in HAND: return np.maximum(a, smoothstep(0.2, 0.02, np.minimum(t, 1 - t)))
    low = full[k].vertices[:, 2].min(); return np.maximum(a, np.where(x < -170, np.maximum(smoothstep(-12, 4, beyond(x, y, z)), smoothstep(16, 2, z - low) if low < 815 else 0), 0))
M = []
for i, (k, m) in enumerate(sorted(dec.items())):
    m2, s, t, meat = fibers(k, m)
    rid = REGIONS.index(MUSCLES[k][0]) if MUSCLES[k][0] else NONE
    nn = vnormals(m2); fn_ = fine[k](np.asarray(m2.vertices), 4.0); fn_[(fn_ * nn).sum(1) < 0.2] = 0; nn = nn * 0.45 + fn_ * 0.9; nn[np.abs(np.asarray(m2.vertices)[:, 0]) < 0.01, 0] = 0; nn /= np.linalg.norm(nn, axis=1, keepdims=True)
    melt = np.zeros(len(t))   # 芯に溶けこむ度合い
    if FORM: v = np.array(m2.vertices); meat = meat * np.where(v[:, 0] < -170, smoothstep(800, 860, v[:, 2]), 1.0); melt = fade(k, v, t); j = near_core.query(v)[1]; d = ((v - core.vertices[j]) * core_n[j]).sum(1); v -= core_n[j] * ((d + 0.8) * smoothstep(0.4, 1, melt) * (d < 9))[:, None]; m2.vertices = v; nn = nn * (1 - melt)[:, None] + core_n[j] * melt[:, None]; nn /= np.linalg.norm(nn, axis=1, keepdims=True)
    M.append(dict(k=k, m=m2, n=nn, s=s, t=t, meat=meat, r=rid, id=i + 1, melt=melt))
if FORM:   # 大臀筋の縁のまわり: 縁で面の向きが急に変わると、前に倒れたとき、白い線やギザギザに見える。縁に近いほど、どの面の向きも、皮ふの向きに寄せる
    hem = cKDTree(np.vstack(HEM)); Fsoft = ndi.gaussian_filter(Fskin, 2)
    def calm(v, n): k = .9 * smoothstep(15, 3, hem.query(v)[0])[:, None]; n = n * (1 - k) - grad(Fsoft, v) * k; n[np.abs(v[:, 0]) < .01, 0] = 0; return n / np.linalg.norm(n, axis=1, keepdims=True)
    for q in M: q['n'] = calm(np.asarray(q['m'].vertices), q['n'])
    def knit(v, x, w):   # 縁のまわり 16mm では、どの面の値 x も、まわりの見えている点（重み w）の平均に寄せる
        d, i = cKDTree(v).query(v, k=32); g = np.exp(-(d / 7) ** 2) * w[i] + 1e-9; k = smoothstep(16, 5, hem.query(v)[0])[:, None]; return x * (1 - k) + (x[i] * g[..., None]).sum(1) / g.sum(1, keepdims=True) * k
for q in M:
    q['edge'] = np.ones(len(q['m'].vertices))
for r in range(len(REGIONS)):
    G = [q for q in M if q['r'] == r]; B = []
    for q in G:
        src_ = dec[q['k']]; e = np.sort(src_.edges, 1); u_, c_ = np.unique(e, axis=0, return_counts=True); bv = src_.vertices[np.unique(u_[c_ == 1])]
        oth = [o_['m'].vertices for o_ in G if o_ is not q]
        if oth and len(bv): bv = bv[cKDTree(np.vstack(oth)).query(bv)[0] > 7.0]
        B.append(bv[np.abs(bv[:, 0]) > 1.0] if len(bv) else bv)
    B = np.vstack(B)
    if len(B) == 0: continue
    t_ = cKDTree(B)
    for q in G: q['edge'] = smoothstep(-2.0, 17.0, t_.query(q['m'].vertices)[0])
trees = {}
def under(v): return smoothstep(-15, -60, v[:, 1]) * smoothstep(-48, -36, v[:, 0])   # 大臀筋が股の下をまたぐ所（0〜1）。ここは光らせない。まわりの面にも、お尻の近くと数えさせない（数えると、正面から見た股が、うっすら赤くなる）
for r in range(len(REGIONS)):
    P = [q['m'].vertices[(q['meat'] > 0.5) & (under(q['m'].vertices) < (0.5 if FORM and q['k'] == 'FJ1418' else 9))] for q in M if q['r'] == r]
    P = np.vstack(P); trees[r] = cKDTree(np.vstack([P, P * [-1, 1, 1]]))
def nearest2(v, own):
    d = np.stack([trees[r].query(v)[0] for r in range(len(REGIONS))], 1)
    if own is not None: d[np.arange(len(v)), own] = np.where(own == NONE, d[np.arange(len(v)), 0], 1e6) if False else d[np.arange(len(v)), own]
    o = np.argsort(d, 1); return o, np.take_along_axis(d, o, 1)
decs = trimesh.util.concatenate([q['m'] for q in M] + [core_d])
def ao(v, n, scene, nd=96, far=70.0):
    D = dirs_n(nd); acc = np.zeros(len(v)); tot = np.zeros(len(v))
    for d in D:
        c = n @ d; idx = np.where(c > 0.08)[0]
        o = v[idx] + n[idx] * 0.9
        loc, ir, _ = scene.intersects_location(o, np.broadcast_to(d, (len(idx), 3)), multiple_hits=False)
        occl = np.zeros(len(idx)); dd = np.linalg.norm(loc - o[ir], axis=1); occl[ir] = np.clip(1 - dd / far, 0, 1) ** 0.7
        acc[idx] += c[idx] * (1 - occl); tot[idx] += c[idx]
    return acc / np.maximum(tot, 1e-6)
if FORM:   # くぼみの暗さは、代表の姿勢の平均（立ち姿だけで焼くと、腕を上げたわきや、曲げた股に、黒いしみが残る）
    MOVES = [matrices(t) for k, t in json.load(open(FORM + '/poses.json'))['poses'].items() if not k.startswith('arm')]
    LEFT = np.r_[np.arange(6), np.arange(6, W.n) + (W.n - 6) // 2]   # 右の関節の番号 → 左の番号（真ん中の6つは同じ）
    def bend(v, M, j, w):   # 右半身の点（mm）を、姿勢 M の場所へ（mm。z が上）
        x = np.c_[v[:, 0], v[:, 2], -v[:, 1], np.full(len(v), 1000.)]; y = sum(w[:, i:i + 1] / 255 * np.einsum('nij,nj->ni', M[j[:, i]], x) for i in range(4)); return np.c_[y[:, 0], -y[:, 2], y[:, 1]]
    J_, B_ = W.top4(decs.vertices)
    def shade(V, N):
        j, w = W.top4(V); out = []
        for M in MOVES[::2]:
            a, b = bend(decs.vertices, M, J_, B_), bend(decs.vertices * [-1, 1, 1], M, LEFT[J_], B_); sc = RayMeshIntersector(trimesh.Trimesh(np.vstack([a, b]), np.vstack([decs.faces, decs.faces[:, ::-1] + len(a)]), process=False))
            v = bend(V, M, j, w); n = bend(V + N, M, j, w) - v; out.append(ao(v, n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-9), sc))
        a = np.mean(out, 0); a = 1 - (1 - a) * (1 - .6 * bare(V)); return 1 - (1 - a) * (1 - 0.5 * smoothstep(-170, -190, V[:, 0]) * smoothstep(870, 794, V[:, 2]) * smoothstep(0, -12, beyond(*V.T)))   # 手の甲と手のひらは、腱の間を暗くしすぎない（穴に見える）
    def deep(V, a, on=1):   # わきの後ろの奥（肩甲骨の下のかどの前）は、広背筋の下でまだらに明るく焼けて、腕を上げると、すき間の底に白いかけらに見える。暗くそろえる
        p, q = np.array([-88, 3, 1211.]), np.array([-115, -50, 1218.]); t = np.clip((V - p) @ (q - p) / ((q - p) @ (q - p)), 0, 1)[:, None]; return a * (1 - .9 * on * np.exp(-(np.linalg.norm(V - p - t * (q - p), axis=1) / 26) ** 4))
else:
    ao_scene = RayMeshIntersector(trimesh.util.concatenate([decs, mirrored(decs)]))
    def shade(V, N): return ao(V, N, ao_scene)
def pack(name, V, N, F, r1, r2, mid, w1, w2, meat, aov, s, t, melt=None):
    bad = np.isnan(N).any(1); N = N.copy(); N[bad] = [0, -1, 0]
    V = V.astype(np.float32); N = N.astype(np.float32)
    A = np.stack([r1, r2, mid, np.zeros_like(r1) if melt is None else np.round(melt * 255)], 1).astype(np.uint8)
    B = np.stack([w1, w2, meat, aov], 1); B = np.round(np.clip(B, 0, 1) * 255).astype(np.uint8)
    C = np.stack([np.round(np.clip(s, -8000, 8000) * 4), np.round(np.clip(t, 0, 1) * 32767)], 1).astype(np.int16)
    np.savez(os.path.join(OUT, name + '.npz'), V=V, N=N, F=F.astype(np.uint32), A=A, B=B, C=C)
    V.tofile(OUT + '/%s.pos' % name); N.tofile(OUT + '/%s.nrm' % name); F.astype(np.uint32).tofile(OUT + '/%s.idx' % name); A.tofile(OUT + '/%s.reg' % name); B.tofile(OUT + '/%s.wgt' % name); C.tofile(OUT + '/%s.fib' % name)
    if FORM: W.write(OUT, name, V.astype(float), N.astype(float), F)
    log(name, 'v', len(V), 'f', len(F))
V, N, F, R, ID, S_, T_, ME, ED = [], [], [], [], [], [], [], [], []
off = 0
for q in M:
    nv = len(q['m'].vertices); V.append(q['m'].vertices); N.append(q['n']); F.append(q['m'].faces + off); off += nv
    R.append(np.full(nv, q['r'])); ID.append(np.full(nv, q['id'])); S_.append(q['s']); T_.append(q['t']); ME.append(q['meat']); ED.append(q['edge'] * (smoothstep(1150, 1172, q['m'].vertices[:, 2]) if q['k'] == 'FJ1446' else 1.0))
V, N, F = np.vstack(V), np.vstack(N), np.vstack(F); R, ID, S_, T_, ME, ED = map(np.concatenate, (R, ID, S_, T_, ME, ED))
o, d = nearest2(V, None)
same = (o[:, 0] == R); r2 = np.where(same, o[:, 1], o[:, 0]); d2 = np.where(same, d[:, 1], d[:, 0])
aom = shade(V, N); log('ao muscles')
melt = np.concatenate([q['melt'] for q in M])
if FORM: aom = aom * (1 - melt) + shade(np.asarray(core_d.vertices), vnormals(core_d))[cKDTree(core_d.vertices).query(V)[1]] * melt   # 芯に溶けこむ所は、暗さも芯に合わせる
low = np.zeros(len(V))
if FORM:   # 下腹の下の端（正中のそば）は、前に倒れた姿勢を後ろから見ると、股の奥に光る切れ端のように見える。恥骨へ向かって、なだらかに暗くする
    low = (ID == next((q['id'] for q in M if q['k'] == 'FJ1452'), -1)) * smoothstep(885, 825, V[:, 2]) * smoothstep(60, 35, -V[:, 0]) * (V[:, 1] < -120); aom = aom * (1 - .4 * low)
if FORM: aom = deep(V, aom, ID == next(q['id'] for q in M if q['k'] == 'FJ1500'))
if FORM:   # 大円筋（FJ1507）の、広背筋の下にかくれた所は、腕を上げると、境から歯のように顔を出す。光と明るさを、すぐ上の広背筋から写して、見分けがつかないようにする
    m = next(q['m'] for q in M if q['k'] == 'LAT'); k, l = (np.where(ID == next(q['id'] for q in M if q['k'] == n))[0] for n in ('FJ1507', 'LAT')); c, d, t = trimesh.proximity.closest_point(m, V[k]); up = ((V[k] - c) * m.face_normals[t]).sum(1)
    on = (up < -.5) & (np.abs(up) > .7 * d) & (d < 30); k, l = k[on], l[cKDTree(V[l]).query(c[on])[1]]
    for x in (R, r2, d2, ME, ED, aom, melt): x[k] = x[l]
W1, W2, MEAT = np.where(R == NONE, 0, (0.30 + 0.70 * ME) * (0.45 + 0.55 * ED)), np.exp(-(d2 / 9.0) ** 2) * 0.30, ME + (1 - ME) * low; R = np.where(R == NONE, 0, R)
def finen(m, fine, sig):
    v = np.asarray(m.vertices); a = vnormals(m); b = fine(v, sig); b[(a * b).sum(1) < 0.2] = 0; n = a * 0.25 + b; n[np.abs(v[:, 0]) < 0.01, 0] = 0; return n / np.linalg.norm(n, axis=1, keepdims=True)
def heat(d, k): return np.exp(-(d[:, k] / 13.0) ** 2) * (0.8, 0.5)[k]
if FORM:
    on = ID == next(q['id'] for q in M if q['k'] == 'FJ1418'); W1 = W1 * (1 - on * under(V))
    c = np.asarray(core_d.vertices); cn = calm(c, finen(core_d, fine_core, 4.0)); aoc = shade(c, cn); o, d = nearest2(c, None); n = len(V); i = np.arange(n + len(c)); a = np.zeros((len(i), len(REGIONS) + 2))
    a[:, -2] = np.r_[aom, aoc]; a[:n, -1] = MEAT; a[i, np.r_[R, o[:, 0]]] += np.r_[W1, heat(d, 0)]; a[i, np.r_[r2, o[:, 1]]] += np.r_[W2, heat(d, 1)]
    k = np.where(hem.query(np.vstack([V, c]))[0] < 45)[0]; b = knit(np.vstack([V, c])[k], a[k], smoothstep(.1, .5, a[k, -2])); near = hem.query(np.vstack([V, c])[k])[0] < 16; k, b = k[near], b[near]; m = k < n
    t = np.argsort(-b[:, :-2], 1)[:, :2]; w = np.take_along_axis(b, t, 1); aom[k[m]] = b[m, -2]; aoc[k[~m] - n] = b[~m, -2]; MEAT[k[m]] = b[m, -1]; R[k[m]], r2[k[m]] = t[m].T; W1[k[m]], W2[k[m]] = w[m].T; KNIT = k[~m] - n, t[~m], w[~m]
    V[on & (np.abs(V[:, 0]) < .01), 0] = .8   # 正中は、左右を少し重ねて、曲げたときに細い線が見えないようにする
    on = ID == next(q['id'] for q in M if q['k'] == 'FJ1419'); aom[on] = np.maximum(aom[on], .85)   # 中臀筋の、立ち姿では大臀筋にかくれる縁。暗いままだと、しゃがんだり前に倒れたりしたとき、お尻の外の縁に、暗い点になって出てくる
pack('muscles', V, N, F, R, r2, ID, W1, W2, MEAT, aom, S_, T_, melt * (1 - bare(V)) if FORM else melt)
V, N = np.asarray(core_d.vertices), finen(core_d, fine_core, 4.0)
if FORM: N = calm(V, N)
o, d = nearest2(V, None); z = np.zeros(len(V)); cover = z
if FORM:   # 筋肉にすっかりおおわれている所ほど 255。曲げたときに筋肉の上へ突き出ないように、描くとき、奥行きを下げる（src/avatar/body.ts）
    sc = trimesh.util.concatenate(list(rough.values())); sc = RayMeshIntersector(trimesh.util.concatenate([sc, mirrored(sc)])); out = np.zeros(len(V), bool)
    for d_ in dirs_n(90): i = np.where(N @ d_ > 0.3)[0]; out[i[~sc.intersects_any(V[i] + N[i] * 0.3, np.broadcast_to(d_, (len(i), 3)))]] = True
    cover = 255 * smoothstep(1, 12, cKDTree(V[out]).query(V)[0])
    # 溝のそばで、芯が筋肉の面（縁から 2mm より中）の上へ 0.数mm 出ると、光っている筋肉の上の、暗い点に見える。そこも、4mm だけ奥にあることにする（手は、筋が芯に溶けこむ形なので、そのまま）
    q = trimesh.util.concatenate(list(dec.values())); u_, c_ = np.unique(np.sort(q.edges, 1), axis=0, return_counts=True); a, b = q.vertices[u_[c_ == 1].T]; f_ = core_d.faces
    p = np.einsum('kj,fjc->fkc', np.vstack([np.eye(3), (1 - np.eye(3)) / 2, np.full((1, 3), 1 / 3)]), V[f_]).reshape(-1, 3); c, l_, t = trimesh.proximity.closest_point(q, p); n = q.face_normals[t]; up = ((p - c) * n).sum(1)
    rim_ = cKDTree(np.vstack([a + (b - a) * s_ for s_ in np.linspace(0, 1, 9)])).query(c)[0]; same_ = ((n * np.repeat(core_d.face_normals, 7, 0)).sum(1) > .5) & ((p[:, 0] > -178) | (p[:, 2] > 836))
    on = (up > -.3) & (up > .9 * l_ - .6) & (l_ < 6) & (rim_ > 2) & same_
    k = np.unique(f_[on.reshape(-1, 7).any(1)]); cover[k] = np.maximum(cover[k], 16); log('core above muscles', on.sum(), len(k))
    # 筋肉のすぐ下（5mm まで）で、縁から 14mm より中の所も。休めの姿勢ではかくれていても、大きく曲げると、筋肉の真ん中から、黒い点になって顔を出すことがある
    on |= (up < 0) & (-up > .9 * l_ - .6) & (l_ < 5) & (rim_ > 14) & same_; k = np.unique(f_[on.reshape(-1, 7).all(1)]); cover[k] = np.maximum(cover[k], 48); log('core under muscles', len(k)); cover = cover * (1 - elbow(V))   # 肘の先は、曲げると筋肉の上へ出すので、奥へ下げない
    cover *= 1 - (V[:, 0] > -140) * (np.abs(V[:, 2] - 1240) < 160) * (V[:, 1] < -20) * (N[:, 0] > -.1) * (N[:, 1] > -.6)   # 胸の奥の、まん中を向いた壁も、下げない。左右の大胸筋の間から奥が見え、下げると、その向こうで光っている筋肉が、胸の谷間の赤い点に見える
band = z
if FORM:   # 筋肉のない広い面（太ももの横の腸脛靱帯・鼠径部・膝の皿）と、筋肉の切れ目から芯がのぞく所（前鋸筋の先の間・鎖骨・肩甲骨のとげ・肘の先）。描くとき、少し明るくし、横を向いた面には、かすかな縦の筋を入れる（src/avatar/body.ts）
    up = V[:, 2] - np.interp(-V[:, 0], *BELLY); groin = smoothstep(15, 0, up) * smoothstep(-65, -30, up) * smoothstep(15, 35, -V[:, 0]) * smoothstep(145, 125, -V[:, 0]) * smoothstep(-90, -110, V[:, 1])
    knee = np.exp(-(cKDTree(bones['FJ3381'].vertices).query(V)[0] / 12) ** 4) * smoothstep(0, .5, -N[:, 1])
    band = np.maximum(np.exp(-(cKDTree(core_only['FJ1423'].vertices).query(V)[0] / 9) ** 2) * smoothstep(0, .5, -N[:, 0]), np.maximum(np.maximum(.8 * np.maximum(groin, knee), bare(V)), .95 * elbow(V)))
r1, r2, near = o[:, 0], o[:, 1], np.stack([heat(d, 0), heat(d, 1)], 1)
if FORM:
    aoc = np.maximum(deep(V, aoc), .8 * elbow(V)); near *= (1 - .85 * ribs(*V.T))[:, None]; near *= 1 - (o[:, :2] == REGIONS.index('biceps')) * ((V[:, 0] < -160) * smoothstep(1075, 1050, V[:, 2]) * smoothstep(-105, -85, V[:, 1]))[:, None]   # 肘の後ろと前腕では、奥の二頭筋・上腕筋の色を映さない（前腕の筋肉の間から、赤く見える）
    near *= (1 + elbow(V) * (.8 * smoothstep(8, 28, knob(*V.T)) - .3))[:, None]   # 肘の先は、まわりの筋肉と同じだけ光らせ、骨の先へ向かって弱める（境が、当て布のように見えないように）
    k, t, w = KNIT; r1[k], r2[k] = t.T; near[k] = w   # お尻と膝の上の縁のそばは、筋肉とならした光（肘やわき腹とは重ならない）
else: aoc = shade(V, N)
pack('core', V, N, core_d.faces, r1, r2, cover, near[:, 0], near[:, 1], band, aoc, z, z)
V, N = np.asarray(sk_d.vertices), fine_skin(np.asarray(sk_d.vertices), 3.5)
if FORM: a_ = (smoothstep(-105, -140, V[:, 1]) * smoothstep(1410, 1440, V[:, 2]))[:, None]; N = N * (1 - a_) + fine_skin(V, 10.0, 160) * a_; matte = np.maximum(a_[:, 0] * smoothstep(1590, 1545, V[:, 2]), smoothstep(95, 45, np.linalg.norm(V - [-125, -148, 915], axis=1)))   # 顔は、映りこみが割れないように、向きをなだらかにし、映りこみそのものも弱める（matte）。腰骨の前の出っぱりも、映りこみが、うずまきのような線になるので弱める
N[np.abs(V[:, 0]) < 0.01, 0] = 0; N /= np.linalg.norm(N, axis=1, keepdims=True)
rim, cut = np.ones(len(V)), np.zeros(len(V))   # 縁の光の強さと、わきの切れ目のふち（1。描くとき、いちばん外の輪郭でない所だけ、縁の光を消す。src/avatar/body.ts）
if FORM:   # 曲げると細かく折れて、白い点や、はしごのような印になる所（点 a から b まで、半径 r）: 股の、下から前へ回りこむ面は消す。わきの切れ目の前の端は、切れ目のふちと同じに扱う
    def spot(a, b, r): a, b = np.array(a, float), np.array(b, float); t = np.clip((V - a) @ (b - a) / ((b - a) @ (b - a)), 0, 1)[:, None]; return np.exp(-(np.linalg.norm(V - a - t * (b - a), axis=1) / r) ** 4)
    rim = 1 - spot([0, -60, 742], [0, -175, 840], 42); cut = np.maximum(.7 * smoothstep(22, 4, cKDTree(z_['fold']).query(V)[0]), spot([-175, -131, 1263], [-165, -140, 1244], 24))
o, d = nearest2(V, None); z = np.zeros(len(V))
pack('skin', V, N, sk_d.faces, o[:, 0], o[:, 1], z, np.exp(-(np.maximum(d[:, 0] - 5, 0) / 20.0) ** 2), np.exp(-(np.maximum(d[:, 1] - 5, 0) / 20.0) ** 2) * 0.7, cut, rim, z, z, matte if FORM else None)
json.dump(dict(regions=REGIONS, muscles={q['id']: [q['k'], q['r']] for q in M}, center={REGIONS[r]: np.vstack([q['m'].vertices for q in M if q['r'] == r]).mean(0).round(1).tolist() for r in range(len(REGIONS))}), open(OUT + '/meta.json', 'w'))
log('done')
