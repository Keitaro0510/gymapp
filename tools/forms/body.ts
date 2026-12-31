// 確かめる画像に出す体の、ただ1つの入口。本物の体（src/avatar/）ができたら、ここを差し替える
import type { FormBody } from '../../src/forms/body.ts';
import { createMannequin } from './mannequin.ts';

export async function createBody(): Promise<FormBody> { return createMannequin(); }
