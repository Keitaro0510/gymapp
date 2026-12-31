// Supabase のクライアントを作る。接続先は src/env.ts。
// モジュールを読んだだけでは作らない（Node のテストが、ここを import する別のモジュールを読めるように）。src/bootstrap.ts が1回呼ぶ
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { ENV } from './env.ts';

let client: SupabaseClient | null = null;

export function getSupa(): SupabaseClient {
  if (!client) throw new Error('Supabase のクライアントを、作る前に使いました（src/bootstrap.ts の createSupa より前）');
  return client;
}

/**
 * ログインを更新できていない間（圏外のあと、つながった直後など）、Supabase の部品は、ログインなしの鍵で読み書きしようとする。
 * サーバーは断るので、「受け付けませんでした［この変更を捨てる］」と出てしまう。送らずに「通信できない」とみなす（記録は端末に残り、更新できたら送る）
 */
export function withoutAnonymousAccess(key: string, send: typeof fetch): typeof fetch {
  return (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const anonymous = url.includes('/rest/v1/') && new Headers(init?.headers).get('Authorization') === `Bearer ${key}`;
    return anonymous ? Promise.reject(new TypeError('Failed to fetch（ログインを更新できていません）')) : send(input, init);
  };
}

export function createSupa(env: typeof ENV): SupabaseClient {
  client = createClient(env.supaUrl, env.supaKey, {
    global: { fetch: withoutAnonymousAccess(env.supaKey, (input, init) => fetch(input, init)) },
    auth: {
      persistSession: true,
      storageKey: env.authStorageKey,
      storage: window.localStorage,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
  return client;
}
