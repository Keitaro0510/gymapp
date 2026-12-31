// 動く体の入口（型だけ）。仮の人型（tools/forms/mannequin.ts）と本物の体（src/avatar/）の、どちらも同じ形で使う
import type { Muscle } from '../muscles.ts';
import type { RigFrame } from './skeleton.ts';

export interface FormBody {
  readonly object: import('three').Object3D;
  /** 体を、この形に曲げる */
  setFrame(frame: RigFrame): void;
  /** 部位の光（0〜1） */
  setLevels(levels: Partial<Record<Muscle, number>>): void;
  dispose(): void;
}
