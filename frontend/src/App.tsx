import { useState } from 'react';
import type { Ctx, Me, Section } from './types';
import { useResource } from './hooks';
import { errorText } from './messages';
import { Notice } from './ui';
import Overview from './pages/Overview';
import Offers from './pages/Offers';
import Campaigns from './pages/Campaigns';
import Publications from './pages/Publications';
import Channels from './pages/Channels';
import Marketplaces from './pages/Marketplaces';
import Templates from './pages/Templates';
import Settings from './pages/Settings';
import { Info } from './pages/Info';
import SearchMonitors from './pages/SearchMonitors';

const nav: { id: Section; title: string; icon: string; group: string }[] = [
  { id: 'overview', title: 'Início', icon: '◫', group: 'Principal' },
  { id: 'marketplaces', title: '1 · Conectar lojas', icon: '▦', group: 'Preparar' },
  { id: 'channels', title: '2 · Conectar grupos', icon: '◉', group: 'Preparar' },
  { id: 'campaigns', title: '3 · Criar automação', icon: '⟳', group: 'Preparar' },
  { id: 'offers', title: 'Buscar ofertas', icon: '◇', group: 'Acompanhar' },
  { id: 'search_monitors', title: 'Buscas monitoradas', icon: '◷', group: 'Acompanhar' },
  { id: 'publications', title: 'Envios e aprovações', icon: '↗', group: 'Acompanhar' },
  { id: 'templates', title: 'Modelo da mensagem', icon: '▤', group: 'Ajustes' },
  { id: 'settings', title: 'Configurações', icon: '⚙', group: 'Ajustes' },
  { id: 'ai', title: 'IA (em planejamento)', icon: '✳', group: 'Ajustes' },
];
export default function App() {
  const me = useResource<Me>('/v1/me');
  const [section, setSection] = useState<Section>('overview');
  const [drawer, setDrawer] = useState(false);
  const [version, setVersion] = useState(0);
  const [orgIdx, setOrgIdx] = useState(0);
  if (me.loading) return <div className="grid min-h-screen place-items-center text-sm text-slate-400" role="status">Carregando OfertaFiliado…</div>;
  if (me.error || !me.data || !me.data.memberships.length) {
    return <div className="grid min-h-screen place-items-center p-6"><div className="max-w-md"><Notice kind="error">{errorText(me.error ?? 'NOT_PROVISIONED')}</Notice></div></div>;
  }
  const m = me.data.memberships[Math.min(orgIdx, me.data.memberships.length - 1)];
  const ctx: Ctx = { orgId: m.organization_id, role: m.role, base: `/v1/orgs/${m.organization_id}`, canWrite: m.role !== 'viewer', isOwner: m.role === 'owner', go: (s) => { setSection(s); setDrawer(false); }, refresh: () => setVersion((v) => v + 1), version };
  const title = nav.find((n) => n.id === section)?.title ?? '';
  return <div className="min-h-screen bg-ink">
    {drawer && <button aria-label="Fechar menu" className="fixed inset-0 z-30 bg-black/60 lg:hidden" onClick={() => setDrawer(false)} />}
    <aside className={`fixed inset-y-0 left-0 z-40 w-[260px] border-r border-line bg-[#0d121d] transition-transform lg:translate-x-0 ${drawer ? 'translate-x-0' : '-translate-x-full'}`}>
      <div className="flex h-[76px] items-center gap-3 border-b border-line px-6"><div className="grid h-9 w-9 place-items-center rounded-xl bg-lime text-lg font-black text-ink">O</div><div><div className="font-semibold tracking-tight">oferta<span className="text-lime">filiado</span></div><div className="text-[10px] uppercase tracking-[.22em] text-slate-500">central de operação</div></div></div>
      <nav aria-label="Navegação principal" className="scrollbar h-[calc(100vh-146px)] overflow-y-auto px-3 py-5">{['Principal', 'Preparar', 'Acompanhar', 'Ajustes'].map((g) => <div key={g} className="mb-6"><div className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-[.18em] text-slate-500">{g}</div>
        {nav.filter((n) => n.group === g).map((n) => <button key={n.id} aria-current={section === n.id ? 'page' : undefined} onClick={() => ctx.go(n.id)} className={`mb-1 flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[13px] focus-ring ${section === n.id ? 'bg-lime/10 text-lime' : 'text-slate-400 hover:bg-white/[.04] hover:text-white'}`}><span className="w-5 text-center text-base">{n.icon}</span>{n.title}</button>)}</div>)}</nav>
      <div className="absolute bottom-0 w-full truncate border-t border-line p-5 text-xs text-slate-400" title={me.data.user.email}>{me.data.user.email}</div>
    </aside>
    <main className="min-h-screen lg:pl-[260px]">
      <header className="sticky top-0 z-20 flex h-[76px] items-center justify-between border-b border-line bg-ink/90 px-4 backdrop-blur-xl sm:px-7 lg:px-9">
        <div className="flex items-center gap-3"><button aria-label="Abrir menu" onClick={() => setDrawer(true)} className="grid h-9 w-9 place-items-center rounded-lg border border-line text-slate-300 lg:hidden">☰</button><div><div className="text-sm font-semibold">{title}</div><div className="mt-0.5 text-[11px] text-slate-500">{m.organization_name} · {m.role === 'owner' ? 'Proprietário' : m.role === 'operator' ? 'Operador' : 'Leitor'}</div></div></div>
        {me.data.memberships.length > 1 && <select aria-label="Organização" value={orgIdx} onChange={(e) => setOrgIdx(Number(e.target.value))} className="rounded-lg border border-line bg-[#0c111a] px-2 py-1.5 text-xs">{me.data.memberships.map((x, i) => <option key={x.organization_id} value={i}>{x.organization_name}</option>)}</select>}
      </header>
      <div key={`${ctx.orgId}-${section}`} className="fade-in mx-auto max-w-[1440px] px-4 py-6 pb-28 sm:px-7 lg:px-9 lg:py-8">
        {section === 'overview' && <Overview ctx={ctx} />}{section === 'offers' && <Offers ctx={ctx} />}{section === 'campaigns' && <Campaigns ctx={ctx} />}
        {section === 'publications' && <Publications ctx={ctx} />}{section === 'search_monitors' && <SearchMonitors ctx={ctx} />}{section === 'channels' && <Channels ctx={ctx} />}{section === 'marketplaces' && <Marketplaces ctx={ctx} />}
        {section === 'templates' && <Templates ctx={ctx} />}{section === 'settings' && <Settings ctx={ctx} />}{section === 'automations' && <Info kind="automations" ctx={ctx} />}{section === 'ai' && <Info kind="ai" ctx={ctx} />}
      </div>
      <nav aria-label="Atalhos no celular" className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-4 border-t border-line bg-[#0d121d]/95 px-2 pb-[max(.5rem,env(safe-area-inset-bottom))] pt-2 backdrop-blur-xl lg:hidden">
        {([{id:'overview',label:'Início',icon:'◫'},{id:'offers',label:'Ofertas',icon:'◇'},{id:'campaigns',label:'Automação',icon:'⟳'},{id:'publications',label:'Envios',icon:'↗'}] as const).map(x=><button key={x.id} onClick={()=>ctx.go(x.id)} aria-current={section===x.id?'page':undefined} className={`flex min-h-12 flex-col items-center justify-center gap-1 rounded-lg text-[11px] focus-ring ${section===x.id?'bg-lime/10 text-lime':'text-slate-400'}`}><span aria-hidden="true" className="text-lg leading-none">{x.icon}</span>{x.label}</button>)}
      </nav>
    </main>
  </div>;
}

