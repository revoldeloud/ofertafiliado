import { useEffect, useState, type ReactNode } from 'react';
import { ApiError } from './api';
import { errorText, statusText } from './messages';

export const inputClass = 'focus-ring w-full rounded-lg border border-line bg-[#0c111a] px-3 py-2.5 text-sm text-slate-100 placeholder:text-slate-600';
export const Heading = ({ eyebrow, title, text, action }: { eyebrow: string; title: string; text?: string; action?: ReactNode }) => (
  <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end"><div><div className="text-xs text-slate-500">{eyebrow}</div><h1 className="mt-2 text-2xl font-semibold tracking-tight">{title}</h1>{text && <p className="mt-2 text-sm text-slate-400">{text}</p>}</div>{action}</div>
);
export const Card = ({ children, className = '' }: { children: ReactNode; className?: string }) => <div className={`rounded-2xl border border-line bg-panel/65 p-5 sm:p-6 ${className}`}>{children}</div>;
type BtnProps = { children: ReactNode; onClick?: () => void; kind?: 'primary' | 'ghost' | 'danger'; disabled?: boolean; busy?: boolean; type?: 'button' | 'submit'; label?: string };
export function Btn({ children, onClick, kind = 'ghost', disabled, busy, type = 'button', label }: BtnProps) {
  const k = { primary: 'bg-lime text-ink font-semibold', ghost: 'border border-line text-slate-300 hover:border-lime/40 hover:text-lime', danger: 'border border-red-400/30 text-red-300 hover:bg-red-400/10' }[kind];
  return <button type={type} aria-label={label} disabled={disabled || busy} onClick={onClick} className={`focus-ring rounded-lg px-3.5 py-2 text-xs disabled:opacity-40 ${k}`}>{busy ? 'Aguarde…' : children}</button>;
}
export const Badge = ({ status, text }: { status: string; text?: string }) => {
  const tone = ['sent', 'active', 'verified'].includes(status) ? 'border-lime/30 bg-lime/10 text-lime' : ['failed', 'error'].includes(status) ? 'border-red-400/30 bg-red-400/10 text-red-300' : ['paused', 'cancelled', 'draft', 'not_configured'].includes(status) ? 'border-slate-500/30 bg-slate-500/10 text-slate-400' : 'border-amber-400/25 bg-amber-400/10 text-amber-200';
  return <span className={`inline-flex rounded-full border px-2 py-1 text-[10px] ${tone}`}>{text ?? statusText[status] ?? status}</span>;
};
export const Empty = ({ icon, title, text, children }: { icon: string; title: string; text: string; children?: ReactNode }) => (
  <div className="grid min-h-[200px] place-items-center text-center"><div className="max-w-md"><div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-lime/[.08] text-xl text-lime">{icon}</div><h3 className="mt-4 text-sm font-semibold">{title}</h3><p className="mt-2 text-xs leading-5 text-slate-500">{text}</p><div className="mt-4">{children}</div></div></div>
);
export const Notice = ({ kind = 'warn', children }: { kind?: 'warn' | 'error' | 'ok'; children: ReactNode }) => {
  const c = { warn: 'border-amber-400/20 bg-amber-400/[.06] text-amber-200', error: 'border-red-400/25 bg-red-400/[.07] text-red-200', ok: 'border-lime/25 bg-lime/[.06] text-lime' }[kind];
  return <div role={kind === 'error' ? 'alert' : 'status'} className={`mb-4 rounded-xl border px-4 py-3 text-sm ${c}`}>{children}</div>;
};
export const Field = ({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) => <label className="block"><span className="mb-1.5 block text-xs text-slate-400">{label}</span>{children}{hint && <span className="mt-1 block text-[10px] text-slate-600">{hint}</span>}</label>;
export function Modal({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  useEffect(() => { const h = (e: KeyboardEvent) => e.key === 'Escape' && close(); window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, [close]);
  return <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4" onMouseDown={(e) => e.target === e.currentTarget && close()}><div role="dialog" aria-modal="true" aria-label={title} className="fade-in max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-line bg-[#101722] p-5 shadow-2xl sm:p-6"><div className="mb-5 flex items-center justify-between"><h2 className="font-semibold">{title}</h2><button aria-label="Fechar" onClick={close} className="text-slate-500 hover:text-white">✕</button></div>{children}</div></div>;
}
/** Executa uma ação assíncrona com estado de ocupação e mensagem de erro traduzida. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async <T,>(fn: () => Promise<T>): Promise<T | undefined> => {
    setBusy(true); setError(null);
    try { return await fn(); } catch (e) { setError(e instanceof ApiError ? errorText(e.code) : errorText('NETWORK')); } finally { setBusy(false); }
  };
  return { busy, error, run, clear: () => setError(null) };
}
