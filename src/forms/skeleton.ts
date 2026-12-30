// フォームの動き（設計書の 7-2）の骨組み。3Dの体（src/avatar/）と、動きの計算（src/forms/）の間の約束。
// 関節の位置は、体のもとのデータ（BodyParts3D）の骨の形から測った（骨頭に球を当てる・椎体の中心など）。左右は平均して対称にした。
//
// 世界の座標（W）: 床が y=0、立った姿勢の股関節の中心が x=0・z=0。x は本人の左が＋、y は上、z は前が＋。単位は m。身長は 1.72m
// 体のデータ（body.glb）の座標からは、MODEL_OFFSET を足すと W になる
//
// 休めの姿勢: まっすぐ立ち、腕は体の横（外へ約9度）、肘は軽く曲がり（約11度）、手のひらは前向き。指は開いている

export type Vec3 = readonly [number, number, number];
/** x, y, z, w */
export type Quat = readonly [number, number, number, number];

export const MODEL_OFFSET: Vec3 = [0, 0.078, -0.0788];

/**
 * 関節。親 → 子の順に並べる。sh・hipj・elb・kne は、曲げたときに形がつぶれないようにする補助（両隣の骨の、ちょうど中間の回転）。
 * twist は前腕の真ん中（手首のひねりの半分）。fingA・fingB は指の付け根と、指の真ん中（4本まとめて）
 */
export const CENTER_JOINTS = ['pelvis', 'spine1', 'spine2', 'chest', 'neck', 'head'] as const;
export const SIDE_JOINTS = ['clav', 'sh', 'arm', 'elb', 'fore', 'twist', 'hand', 'fingA', 'fingB', 'thumb', 'hipj', 'thigh', 'kne', 'shin', 'foot', 'toes'] as const;
export type CenterJoint = typeof CENTER_JOINTS[number];
export type SideJoint = typeof SIDE_JOINTS[number];
export type JointName = CenterJoint | `${SideJoint}L` | `${SideJoint}R`;

/** 休めの姿勢での位置（W）。左右のある関節は、左（x が＋）を書く。右は x の符号を変えたもの */
export const REST_CENTER: Readonly<Record<CenterJoint, Vec3>> = {
  pelvis: [0, 0.8894, 0],        // 左右の股関節の真ん中
  spine1: [0, 1.023, 0.004],     // 腰（L4 と L5 の間）
  spine2: [0, 1.141, 0.004],     // 胸と腰の境（T12 と L1 の間）
  chest: [0, 1.3024, -0.0327],   // T7
  neck: [0, 1.4559, 0.0024],     // C7
  head: [0, 1.5501, 0.002],      // 環椎
};
export const REST_LEFT: Readonly<Record<SideJoint, Vec3>> = {
  clav: [0.0145, 1.3984, 0.0549],   // 鎖骨の内側の端（肩甲骨も一緒に動かす）
  sh: [0.1639, 1.3928, -0.0032],
  arm: [0.1639, 1.3928, -0.0032],   // 上腕骨の頭の中心
  elb: [0.2089, 1.1182, -0.0109],
  fore: [0.2089, 1.1182, -0.0109],
  twist: [0.235, 1.0015, 0.0136],
  hand: [0.261, 0.8848, 0.0382],    // 手首
  fingA: [0.26, 0.801, 0.0615],     // 4本の指の付け根
  fingB: [0.264, 0.768, 0.08],      // 4本の指の、真ん中の関節
  thumb: [0.2767, 0.8699, 0.0509],  // 親指の付け根（手のひらが前向きなので、体の外側）
  hipj: [0.0869, 0.8894, 0],
  thigh: [0.0869, 0.8894, 0],       // 大腿骨の頭の中心
  kne: [0.0724, 0.4702, -0.0073],
  shin: [0.0724, 0.4702, -0.0073],
  foot: [0.0736, 0.0691, 0.0065],   // 足首
  toes: [0.11, 0.018, 0.103],       // 指の付け根
};

/** 休めの姿勢での、骨の向き（W。左側。右は x の符号を変える） */
export const REST_AXES = {
  /** 肘の曲げの軸（上腕骨の下の端の、幅の向き。外 → が＋x） */
  elbow: [0.998, 0.028, -0.057],
  /** 手: 手首 → 指の付け根（along）・小指側 → 人差し指側（across）・手のひらの面が向く方（palm = along × across） */
  handAlong: [-0.011, -0.963, 0.268],
  handAcross: [0.994, -0.03, -0.108],
  handPalm: [0.112, 0.265, 0.958],
} as const;

/** 体の表面の目安（W。休めの姿勢）。ベンチ・床・器具との当たりを確かめるのに使う */
export const SURFACE = {
  /** 背中側の表面の z（高さ y ごと）。後頭部・肩甲骨・腰・お尻 */
  back: [[1.62, -0.103], [1.5, -0.063], [1.4, -0.115], [1.35, -0.124], [1.3, -0.121], [1.25, -0.111], [1.2, -0.101], [1.15, -0.092], [1.1, -0.082], [1.05, -0.076], [1.02, -0.08], [0.98, -0.097], [0.94, -0.116], [0.9, -0.121], [0.86, -0.114], [0.82, -0.093]],
  /** お腹側の表面の z（高さ y ごと）。顔・首・胸・腹 */
  front: [[1.62, 0.105], [1.58, 0.124], [1.5, 0.106], [1.45, 0.05], [1.4, 0.089], [1.35, 0.123], [1.3, 0.144], [1.25, 0.145], [1.2, 0.142], [1.15, 0.141], [1.1, 0.134], [1.05, 0.128], [1.02, 0.126], [0.98, 0.123], [0.94, 0.117], [0.9, 0.107]],
  /** 骨の線から皮ふまでの半径（骨の始まりから 5%・25%・50%・75%・95% の所） */
  radius: {
    upperArm: [0.063, 0.068, 0.062, 0.057, 0.048],
    foreArm: [0.051, 0.051, 0.042, 0.038, 0.032],
    thigh: [0.117, 0.089, 0.089, 0.074, 0.064],
    shin: [0.062, 0.079, 0.068, 0.047, 0.045],
  },
  /** 足の裏: かかとの後ろ・つま先の先（z）、足の幅（x） */
  foot: { heelZ: -0.075, toeZ: 0.168, inner: 0.034, outer: 0.175 },
} as const;

/** JointName の並び。RigFrame の中の順番 */
export const JOINTS: readonly JointName[] = [
  ...CENTER_JOINTS,
  ...SIDE_JOINTS.map(j => `${j}L` as const),
  ...SIDE_JOINTS.map(j => `${j}R` as const),
];

export function restOf(joint: JointName): Vec3 {
  if ((CENTER_JOINTS as readonly string[]).includes(joint)) return REST_CENTER[joint as CenterJoint];
  const [x, y, z] = REST_LEFT[joint.slice(0, -1) as SideJoint];
  return joint.endsWith('R') ? [-x, y, z] : [x, y, z];
}

/**
 * ある瞬間の体の形。関節ごとに、W での位置 p と、休めの姿勢からの回転 q（W の軸で見た、絶対の回転）。
 * 休めの姿勢で W の点 v にあった皮ふは、関節 j にだけ付いているなら  p[j] + q[j]・(v − restOf(j))  に動く。
 * 並びは JOINTS の順（p は 3つずつ、q は x,y,z,w の4つずつ）
 */
export interface RigFrame {
  p: Float32Array;
  q: Float32Array;
}
