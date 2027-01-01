/**
 * 3D の道具（three）だけを、先に読む。このあとで、体や器具を描く部品を読む。
 * Safari は、中の部品を一度読めないと、つながったあとも、その親を読み直せない（「もう一度」が効かなくなる）
 */
export const loadThree = (): Promise<unknown> => import('three');
