import { inputClass } from './ui';

/** Entrada de termos como etiquetas; persiste a lista como texto separado por vírgulas. */
export function KeywordInput({ value, onChange, placeholder, disabled = false, label = 'Palavras-chave' }: { value: string; onChange: (value: string) => void; placeholder?: string; disabled?: boolean; label?: string }) {
  const parts = value.split(',');
  const trailingComma = /,\s*$/.test(value);
  const tags = (trailingComma ? parts : parts.slice(0, -1)).map(x => x.trim()).filter(Boolean);
  const draft = trailingComma ? '' : (parts.at(-1) ?? '').trimStart();
  const add = (raw: string) => onChange([...new Set([...tags, ...raw.split(',').map(x => x.trim()).filter(Boolean)])].join(', ').slice(0, 500) + ', ');
  const remove = (i: number) => { const remaining = tags.filter((_, n) => n !== i); onChange(remaining.length ? remaining.join(', ') + ', ' : ''); };
  return <div className={`${inputClass} flex min-h-[44px] flex-col items-stretch gap-1 py-2`}>
    {tags.length > 0 && <div className="flex flex-wrap gap-2">{tags.map((tag, i) => <span key={`${tag}-${i}`} className="inline-flex items-center gap-1 rounded-full border border-lime/30 bg-lime/10 px-2.5 py-1 text-xs text-lime">{tag}<button type="button" disabled={disabled} aria-label={`Remover palavra-chave ${tag}`} onClick={() => remove(i)} className="ml-1 rounded-full px-1 text-lime/70 hover:bg-lime/20 hover:text-white">×</button></span>)}</div>}
    <input aria-label={label} disabled={disabled} className="w-full min-w-0 border-0 bg-transparent p-1 text-sm outline-none placeholder:text-slate-600 disabled:opacity-50" value={draft} onChange={e => { const next=e.target.value; if(next.includes(',')) { const chunks=next.split(','); const complete=chunks.slice(0,-1).map(x=>x.trim()).filter(Boolean); const merged=[...new Set([...tags,...complete])]; onChange((merged.length ? merged.join(', ') + ', ' : '') + (chunks.at(-1) ?? '').trimStart()); } else onChange((tags.length ? tags.join(', ') + ', ' : '') + next); }} onKeyDown={e => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); if(draft.trim()) add(draft); } if (e.key === 'Backspace' && !draft && tags.length) remove(tags.length - 1); }} placeholder={tags.length ? 'Adicionar outra…' : placeholder} />
  </div>;
}
