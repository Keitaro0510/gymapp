// 端末にファイルを保存させる（バックアップと、送れていない変更の書き出し）

/** JSON の文字をファイルにして保存させる。名前には日付が付く（例: gym-backup-2026-11-05.json） */
export function downloadJson(name: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `${name}-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
