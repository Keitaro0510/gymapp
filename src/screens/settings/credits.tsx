// データの出典。体のデータの表示の決まりは src/avatar/CREDITS.md（1行目の英文は、変えずにそのまま出す）
import { Icon, Sheet } from '../../react/index.ts';

const LINKS = [
  ['配布元（BodyParts3D）', 'https://dbarchive.biosciencedbc.jp/en/bodyparts3d/desc.html'],
  ['利用許諾', 'https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html'],
  ['CC BY 4.0', 'https://creativecommons.org/licenses/by/4.0/deed.ja'],
] as const;

export function CreditsSheet({ open, onClose }: { open: boolean; onClose(): void }) {
  return (
    <Sheet open={open} onClose={onClose} title="データの出典">
      <p className="text-15">アプリの中の体は、次のデータを加工して作りました。</p>
      <p lang="en" className="mt-3 text-14 text-ice select-text">BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International</p>
      <p className="mt-3 text-14 text-ice">形をなめらかにして、筋肉を14の部位に分け、もとのデータにない広背筋などの形を足しています。色と光も、このアプリで付けたものです。</p>
      <div className="mt-3">
        {LINKS.map(([label, href]) => <a key={href} href={href} target="_blank" rel="noopener noreferrer" className="row min-h-[52px]"><span className="flex-1 text-16">{label}</span><span className="text-ice opacity-70"><Icon name="external" size={20} /></span></a>)}
      </div>
    </Sheet>
  );
}
