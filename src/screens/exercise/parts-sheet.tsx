// 種目の部位を選ぶシート。体を押すか、下の札で選ぶ。「保存」を押すまでは変わらない（閉じればやめる）
import { useState } from 'react';
import { AvatarStill } from '../../avatar/avatar-still.tsx';
import { setMusclesChanges, type ExerciseInfo } from '../../gym-rows.ts';
import { MUSCLES, type Muscle, type Parts } from '../../muscles.ts';
import { Chip, PrimaryButton, Seg, Sheet, toast } from '../../react/index.ts';
import { commit } from '../../sync.ts';
import { partLevels, sameParts, toggleSecondary, withPrimary } from './parts-edit.ts';

export function PartsSheet({ info, open, onClose }: { info: ExerciseInfo; open: boolean; onClose(): void }) {
  const [parts, setParts] = useState<Parts>(info);
  const [mode, setMode] = useState<'primary' | 'secondary'>('primary');
  const [was, setWas] = useState(open);
  if (was !== open) { // 開くたびに、今の部位から始める
    setWas(open);
    if (open) { setParts({ primary: info.primary, secondary: info.secondary }); setMode('primary'); }
  }
  const pick = (m: Muscle | null): void => {
    if (m) setParts(p => (mode === 'primary' ? withPrimary(p, m) : toggleSecondary(p, m)));
  };
  const save = (): void => {
    if (!sameParts(parts, info)) {
      if (!commit(rows => setMusclesChanges(rows, info.id, parts.primary, parts.secondary))) return;
      toast('部位を保存しました');
    }
    onClose();
  };
  const levels = partLevels(parts);
  return (
    <Sheet open={open} onClose={onClose} title={<>どこに効く種目ですか<span className="mt-0.5 block text-14 font-normal text-ice">{info.name}</span></>} footer={<PrimaryButton onClick={save}>保存</PrimaryButton>}>
      <Seg wide label="選ぶもの" value={mode} onChange={setMode} options={[{ value: 'primary', label: '主に効く所' }, { value: 'secondary', label: '補助' }]} />
      <p className="mt-2 text-center text-13 text-ice">{mode === 'primary' ? '体か、下の名前を押して、1つ選びます' : '手伝う所を、いくつでも選べます'}</p>
      <div className="mt-1 flex justify-center gap-7" data-base-ui-swipe-ignore="">
        {(['front', 'back'] as const).map(side => <AvatarStill key={side} side={side} levels={levels} onPick={pick} className="aspect-[600/1380] h-[min(290px,34dvh)]" />)}
      </div>
      <div className="mt-2 flex flex-wrap justify-center gap-x-1.5 gap-y-2" role="group" aria-label={mode === 'primary' ? '主に効く所' : '補助'}>
        {MUSCLES.map(({ id, label }) => {
          const main = parts.primary === id, sub = parts.secondary.includes(id);
          return (
            <Chip key={id} selected={mode === 'primary' ? main : sub} disabled={mode === 'secondary' && main} className="flex min-h-11 min-w-11 items-center justify-center gap-1.5 px-2.5 py-1 text-14" onClick={() => pick(id)}>
              {(main || sub) && <i className={`size-2 rounded-full bg-hot ${main ? '' : 'opacity-55'}`} />}{label}
            </Chip>
          );
        })}
      </div>
    </Sheet>
  );
}
