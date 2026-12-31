// 停滞の判定は、記録が多いと時間がかかるので、同じ記録・同じ日の分は覚えておく（今日の画面と、週の講評が使う）
import { plateauReport } from '../../coach/plateau.ts';
import { remember } from './view.ts';

export const plateausAt = remember(plateauReport);
