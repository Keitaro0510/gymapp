// 体を写す枠の縦横の比。3Dのカメラ（avatar.ts）と静止画（AvatarStill）が同じ枠を使うので、入れ替えてもずれない。
// 枠は、置く場所の中にはみ出さない大きさいっぱいに、真ん中に置く。静止画の位置と引き出し線の先は、この単位で持つ
export const FRAME = { width: 600, height: 1380 } as const;
