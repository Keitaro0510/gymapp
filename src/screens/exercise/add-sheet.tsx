// 種目を足すシート。よくある種目（部位つき）と、前に使っていた種目から、いくつでも選べる。ない種目は、名前を書いて足す
import { useMemo, useState } from 'react';
import { Chip, PrimaryButton, Sheet, TextField, toast } from '../../react/index.ts';
import { state } from '../../state.ts';
import { commit, currentRows, newId } from '../../sync.ts';
import { addManyChanges, candidates, matchesText, type Group } from './add.ts';

export function AddSheet({ open, onClose, onAdded }: { open: boolean; onClose(): void; onAdded(names: string[]): void }) {
  const [name, setName] = useState('');
  const [picked, setPicked] = useState<readonly string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [groups, setGroups] = useState<readonly Group[]>([]);
  const [was, setWas] = useState(open);
  if (was !== open) { // 開くたびに、最初から
    setWas(open);
    if (open) { setName(''); setPicked([]); setError(null); setGroups(candidates(currentRows())); }
  }

  const typed = name.trim();
  const shown = useMemo(() => groups.map(g => ({ ...g, names: g.names.filter(n => matchesText(n, typed)) })).filter(g => g.names.length), [groups, typed]);
  const listed = shown.some(g => g.names.includes(typed));
  /** 足す種目。書いただけの名前も入れる（候補をしぼるために途中まで書いた字は、入れない） */
  const names = typed && !listed && (!picked.length || !shown.length) ? [...picked, typed] : typed && listed && !picked.includes(typed) ? [...picked, typed] : picked;

  const toggle = (n: string): void => { setError(null); setPicked(p => (p.includes(n) ? p.filter(x => x !== n) : [...p, n])); };
  const add = (): void => {
    if (!names.length) { setError('種目名を書くか、下から選んでください'); return; }
    if (typed && names.includes(typed) && state.exercises.includes(typed)) { setError(`「${typed}」は、もう一覧にあります`); return; }
    if (!commit(rows => addManyChanges(rows, names, newId))) return;
    toast(names.length === 1 ? `「${names[0]}」を足しました` : `${names.length}種目を足しました`);
    onAdded([...names]);
    onClose();
  };

  return (
    <Sheet
      open={open} onClose={onClose} title="種目を足す" className="h-[92%]"
      footer={<PrimaryButton onClick={add}><span className="truncate">{names.length > 1 ? `${names.length}種目を足す` : names.length ? `「${names[0]}」を足す` : '足す'}</span></PrimaryButton>}
    >
      <TextField
        label="種目名" value={name} onChange={v => { setName(v); setError(null); }} error={error} maxLength={100} enterKeyHint="done" placeholder="例: ラットプルダウン"
        onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur(); }}
      />
      {typed && !listed && <p className="mt-3 text-14 text-ice">{shown.length ? '下に近い名前があります。同じ種目なら、そちらを選ぶと部位も入ります' : 'この名前で新しく足します。部位は、足したあとに種目のページで選べます'}</p>}
      {shown.map(g => (
        <section key={g.label} className="mt-6">
          <h3 className="mb-2 text-14 text-ice">{g.label}</h3>
          <div className="flex flex-wrap gap-2">
            {g.names.map(n => <Chip key={n} selected={picked.includes(n)} className="text-15" onClick={() => toggle(n)}>{n}</Chip>)}
          </div>
        </section>
      ))}
      <div className="h-4" />
    </Sheet>
  );
}
