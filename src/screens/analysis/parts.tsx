// 分析の画面で、くり返し使う形
import type { ReactNode } from 'react';
import { IconButton, Sheet } from '../../react/index.ts';

/** 1つの場面。id は、上に出る目次の行き先 */
export function Scene({ id, title, right, children }: { id: string; title: string; right?: ReactNode; children: ReactNode }) {
  return (
    <section id={`an-${id}`} data-scene={id} className="an-scene" aria-label={title}>
      <div className="an-scene-head"><h2>{title}</h2>{right}</div>
      {children}
    </section>
  );
}

/** グラフの数字を表で見るボタンと、その表。色や形が見分けにくいとき・細かい値を見たいときのため */
export interface Table { title: string; head: readonly string[]; rows: readonly (readonly ReactNode[])[] }
export const TableButton = ({ onClick }: { onClick(): void }) => <IconButton name="list" label="表で見る" size={22} onClick={onClick} />;
export function TableSheet({ open, onClose, table }: { open: boolean; onClose(): void; table: () => Table }) {
  return <Sheet open={open} onClose={onClose} title={open ? table().title : ''}><TableBody table={table} /></Sheet>;
}
function TableBody({ table }: { table: () => Table }) {
  const { title, head, rows } = table();
  return (
    <table className="an-table" aria-label={title}>
      <thead><tr>{head.map(h => <th key={h} scope="col">{h}</th>)}</tr></thead>
      <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, k) => k ? <td key={k}>{c}</td> : <th key={k} scope="row">{c}</th>)}</tr>)}</tbody>
    </table>
  );
}
