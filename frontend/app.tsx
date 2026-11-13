import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ConnectedApp } from './connected';

type Campaign = { id?: string; name: string; marketplace: string; niche: string; keywords: string; status?: string };
type Section = 'overview' | 'offers' | 'campaigns' | 'automations' | 'channels' | 'marketplaces' | 'ai' | 'settings';

const nav: { id: Section; title: string; icon: string; group: string }[] = [
  { id: 'overview', title: 'Visão geral', icon: '◫', group: 'Operação' },
  { id: 'offers', title: 'Ofertas', icon: '◇', group: 'Operação' },
  { id: 'campaigns', title: 'Campanhas', icon: '▤', group: 'Operação' },
  { id: 'automations', title: 'Automações', icon: '⟳', group: 'Operação' },
  { id: 'channels', title: 'Canais', icon: '◉', group: 'Conexões' },
  { id: 'marketplaces', title: 'Marketplaces', icon: '▦', group: 'Conexões' },
  { id: 'ai', title: 'Inteligência artificial', icon: '✳', group: 'Configurações' },
  { id: 'settings', title: 'Configurações', icon: '⚙', group: 'Configurações' },
];

function App() {
  const [section, setSection] = useState<Section>('overview');
  const [drawer, setDrawer] = useState(false);
  const [message, setMessage] = useState('');
  const campaigns: Campaign[] = [];
  const email = 'Prévia da plataforma';
  const setShowCampaignForm = (_open: boolean) => setMessage('O salvamento de campanhas será liberado após a implementação de acesso seguro.');
  const setCampaignDraft = (_draft: Campaign) => {};

  const title = nav.find(n => n.id === section)?.title || 'Visão geral';
  const grouped = ['Operação', 'Conexões', 'Configurações'];
  return <div className="min-h-screen bg-ink">
    {drawer && <button aria-label="Fechar menu" aria-hidden="true" tabIndex={-1} className="fixed inset-0 z-30 bg-black/60 lg:hidden" onClick={() => setDrawer(false)} />}
    <aside id="primary-navigation" aria-label="Navegação principal" className={`fixed inset-y-0 left-0 z-40 w-[260px] border-r border-line bg-[#0d121d] transition-transform lg:translate-x-0 ${drawer ? 'translate-x-0' : '-translate-x-full'}`}>
      <div className="flex h-[76px] items-center gap-3 border-b border-line px-6">
        <div className="grid h-9 w-9 place-items-center rounded-xl bg-lime text-lg font-black text-ink">O</div>
        <div><div className="font-semibold tracking-tight">oferta<span className="text-lime">filiado</span></div><div className="text-[10px] uppercase tracking-[.22em] text-slate-500">central de operação</div></div>
        <button aria-label="Fechar menu" className="ml-auto text-slate-500 lg:hidden" onClick={() => setDrawer(false)}>✕</button>
      </div>
      <nav className="scrollbar h-[calc(100vh-146px)] overflow-y-auto px-3 py-5">
        {grouped.map(group => <div key={group} className="mb-6"><div className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-[.18em] text-slate-600">{group}</div>
          {nav.filter(n => n.group === group).map(item => <button key={item.id} onClick={() => { setSection(item.id); setDrawer(false); setMessage(''); }} className={`mb-1 flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[13px] transition focus-ring ${section === item.id ? 'bg-lime/10 text-lime' : 'text-slate-400 hover:bg-white/[.04] hover:text-white'}`}><span className="w-5 text-center text-base">{item.icon}</span>{item.title}{item.id === 'automations' && <span className="ml-auto rounded-md border border-line px-1.5 py-0.5 text-[9px] text-slate-500">BETA</span>}</button>)}
        </div>)}
      </nav>
      <div className="absolute bottom-0 w-full border-t border-line p-5 text-xs text-slate-400">Prévia navegável · sem dados de conta</div>
    </aside>
    <main className="min-h-screen lg:pl-[260px]">
      <header className="sticky top-0 z-20 flex h-[76px] items-center justify-between border-b border-line bg-ink/90 px-4 backdrop-blur-xl sm:px-7 lg:px-9"><div className="flex items-center gap-3"><button aria-label="Abrir menu" aria-controls="primary-navigation" aria-expanded={drawer} onClick={() => setDrawer(true)} className="grid h-9 w-9 place-items-center rounded-lg border border-line text-slate-300 lg:hidden">☰</button><div><div className="text-sm font-semibold">{title}</div><div className="mt-0.5 text-[11px] text-slate-500">Sua operação de afiliado em um só lugar</div></div></div><div className="flex items-center gap-2"><span className="hidden rounded-full border border-amber-400/20 bg-amber-400/[.07] px-3 py-1.5 text-[10px] text-amber-300 sm:inline-flex">● Prévia navegável</span><button onClick={() => setSection('settings')} className="grid h-9 w-9 place-items-center rounded-lg border border-line text-slate-400 hover:text-white" aria-label="Configurações">⚙</button></div></header>
      <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-7 lg:px-9 lg:py-8 fade-in">
        <div role="status" className="mb-5 rounded-xl border border-amber-400/20 bg-amber-400/[.06] px-4 py-3 text-sm text-amber-200">Prévia da interface: acesso, dados e integrações ainda não estão disponíveis.</div>
        {message && <div role="status" className="mb-5 rounded-xl border border-amber-400/20 bg-amber-400/[.06] px-4 py-3 text-sm text-amber-200">{message}<button className="float-right" onClick={() => setMessage('')}>×</button></div>}
        {section === 'overview' && <Overview {...{ campaigns, setSection }} />}
        {section === 'campaigns' && <Campaigns {...{ campaigns, setShowCampaignForm, setCampaignDraft, setSection }} />}
        {section === 'offers' && <Offers {...{ setSection }} />}
        {section === 'automations' && <Coming title="Automações" description="Agendamento e distribuição automática entram depois da validação dos canais, limites e permissões." />}
        {section === 'channels' && <Channels />}
        {section === 'marketplaces' && <Marketplaces />}
        {section === 'ai' && <Coming title="Inteligência artificial" description="Conecte um provedor e defina limites antes de ativar geração de conteúdo." />}
        {section === 'settings' && <Settings {...{ email }} />}
      </div>
    </main>

  </div>;
}

const inputClass = 'focus-ring w-full rounded-lg border border-line bg-[#0c111a] px-3 py-2.5 text-sm text-slate-100 placeholder:text-slate-600';

function Overview({ campaigns, setSection }: any) {
  return <><div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end"><div><div className="text-xs text-slate-500">PRÉVIA DA PLATAFORMA</div><h1 className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">Sua operação, em um só lugar</h1><p className="mt-2 text-sm text-slate-400">Comece conectando os serviços que você já usa.</p></div><button onClick={() => setSection('settings')} className="rounded-lg border border-line px-4 py-2.5 text-sm text-slate-300 hover:border-lime/40 hover:text-lime">Configurar plataforma ↗</button></div>
    <div className="mt-7 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{[['Campanhas','—','Dados indisponíveis na prévia','▤'],['Ofertas coletadas','—','Conecte um marketplace','◇'],['Canais conectados','—','Dados indisponíveis na prévia','◉'],['Publicações','—','Histórico ainda indisponível','↗']].map((x,i)=><div key={x[0]} className="rounded-2xl border border-line bg-panel/65 p-5"><div className="flex items-center justify-between text-xs text-slate-400"><span>{x[0]}</span><span className="grid h-8 w-8 place-items-center rounded-lg bg-white/[.045] text-base text-lime">{x[3]}</span></div><div className="mt-4 text-3xl font-semibold tracking-tight">{x[1]}</div><div className="mt-1 text-[11px] text-slate-500">{x[2]}</div></div>)}</div>
    <div className="mt-5 grid gap-4 xl:grid-cols-[1.35fr_.85fr]"><div className="rounded-2xl border border-line bg-panel/65 p-5 sm:p-6"><div className="flex items-center justify-between"><div><h2 className="font-semibold">Atividade da operação</h2><p className="mt-1 text-xs text-slate-500">As métricas aparecem após conectar fontes reais.</p></div><span className="rounded-md border border-line px-2 py-1 text-[10px] text-slate-500">SEM DADOS</span></div><div className="grid-bg mt-6 grid h-[205px] place-items-center rounded-xl border border-dashed border-line"><div className="text-center"><div className="mx-auto grid h-11 w-11 place-items-center rounded-full bg-lime/[.08] text-lg text-lime">⌁</div><div className="mt-3 text-sm text-slate-300">Seu painel começa com dados autorizados</div><div className="mt-1 text-xs text-slate-500">Conecte um marketplace para acompanhar ofertas.</div><button onClick={() => setSection('marketplaces')} className="mt-4 text-xs font-medium text-lime hover:underline">Ver conexões disponíveis →</button></div></div></div>
    <div className="rounded-2xl border border-line bg-panel/65 p-5 sm:p-6"><h2 className="font-semibold">Primeiros passos</h2><p className="mt-1 text-xs text-slate-500">Configure sua central com segurança.</p><div className="mt-5 space-y-3">{[['01','Conecte um marketplace','Acesse ofertas pela API oficial'],['02','Configure um canal','Envie apenas para destinos autorizados'],['03','Monte sua primeira campanha','Organize nicho e palavras-chave']].map((x,i)=><button key={x[0]} onClick={() => setSection(['marketplaces','channels','campaigns'][i])} className="flex w-full gap-3 rounded-xl border border-line/80 p-3 text-left hover:border-lime/30"><span className="mt-0.5 text-[10px] font-semibold text-lime">{x[0]}</span><span><span className="block text-xs font-medium text-slate-200">{x[1]}</span><span className="mt-1 block text-[10px] text-slate-500">{x[2]}</span></span><span className="ml-auto text-slate-600">›</span></button>)}</div></div></div>
    {campaigns.length > 0 && <div className="mt-5 rounded-2xl border border-line bg-panel/65 p-5"><div className="flex justify-between"><div><h2 className="font-semibold">Campanhas recentes</h2><p className="mt-1 text-xs text-slate-500">Campanhas salvas nesta organização.</p></div><button onClick={() => setSection('campaigns')} className="text-xs text-lime">Ver todas →</button></div><CampaignTable campaigns={campaigns.slice(0,4)} /></div>}
  </>;
}

function Campaigns({ campaigns, setShowCampaignForm, setCampaignDraft, setSection }: any) {
  return <><div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end"><div><div className="text-xs text-slate-500">OPERAÇÃO / CAMPANHAS</div><h1 className="mt-2 text-2xl font-semibold">Campanhas</h1><p className="mt-2 text-sm text-slate-400">Defina nichos e palavras-chave para organizar suas ofertas.</p></div><button onClick={() => { setCampaignDraft({ name: '', marketplace: 'shopee', niche: '', keywords: '' }); setShowCampaignForm(true); }} className="rounded-lg bg-lime px-4 py-2.5 text-sm font-semibold text-ink">＋ Nova campanha</button></div>
    <div className="mt-6 rounded-2xl border border-line bg-panel/65 p-5 sm:p-6"><div className="flex items-center justify-between"><div className="text-sm font-medium">Todas as campanhas <span className="ml-1 text-slate-500">{campaigns.length}</span></div><span className="text-[10px] text-slate-500">FUSO HORÁRIO: BRASÍLIA</span></div>{campaigns.length ? <CampaignTable campaigns={campaigns} /> : <Empty icon="▤" title="Nenhuma campanha por enquanto" text="Crie um rascunho para organizar sua primeira operação." action="Criar campanha" onAction={() => setShowCampaignForm(true)} />}</div>
  </>;
}

function CampaignTable({ campaigns }: any) { return <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[580px] text-left text-xs"><thead><tr className="border-b border-line text-[10px] uppercase tracking-wide text-slate-500"><th className="py-3 font-medium">Campanha</th><th className="py-3 font-medium">Marketplace</th><th className="py-3 font-medium">Nicho</th><th className="py-3 font-medium">Status</th></tr></thead><tbody>{campaigns.map((c: Campaign,i:number)=><tr key={c.id || i} className="border-b border-line/50 last:border-0"><td className="py-3.5 font-medium text-slate-200">{c.name}</td><td className="py-3.5 text-slate-400">{c.marketplace === 'mercado_livre' ? 'Mercado Livre' : 'Shopee'}</td><td className="py-3.5 text-slate-400">{c.niche}</td><td className="py-3.5"><span className="rounded-full border border-slate-500/20 bg-slate-500/[.07] px-2 py-1 text-[10px] text-slate-400">{c.status || 'Rascunho'}</span></td></tr>)}</tbody></table></div>; }

function Offers({setSection}:any) { return <><div><div className="text-xs text-slate-500">OPERAÇÃO / OFERTAS</div><h1 className="mt-2 text-2xl font-semibold">Descoberta de ofertas</h1><p className="mt-2 text-sm text-slate-400">Ofertas aparecem aqui quando a conexão oficial estiver pronta.</p></div><div className="mt-6 rounded-2xl border border-line bg-panel/65 p-6"><div className="flex flex-wrap gap-2"><input disabled placeholder="Conecte um marketplace para pesquisar" className={`${inputClass} max-w-md opacity-60`} /><button disabled className="rounded-lg bg-lime/30 px-4 py-2 text-sm text-lime/60">Buscar ofertas</button></div><Empty icon="◇" title="Marketplace não conectado" text="Não exibimos produtos, preços ou comissões fictícias. Configure uma conexão oficial para iniciar uma busca real." action="Ver marketplaces" onAction={() => setSection('marketplaces')} /></div></>; }

function Channels() { return <><Heading eyebrow="CONEXÕES / CANAIS" title="Canais de publicação" text="Gerencie destinos autorizados e confira o status de cada conexão."/><div className="mt-6 grid gap-4 md:grid-cols-2"><Connector name="Telegram" sub="Bot em canal ou grupo autorizado" icon="➤" status="Ainda não configurado"/><Connector name="WhatsApp Business" sub="Integração oficial sujeita a elegibilidade" icon="◉" status="Disponibilidade a validar"/><div className="md:col-span-2 rounded-xl border border-amber-400/15 bg-amber-400/[.04] p-4 text-xs leading-5 text-amber-200/80">Esta versão não solicita QR code, senha ou código de login do WhatsApp. A conexão só será ativada por meios oficiais e autorizados.</div></div></>; }
function Marketplaces() { return <><Heading eyebrow="CONEXÕES / MARKETPLACES" title="Marketplaces" text="Conecte fontes oficiais para trabalhar com dados reais."/><div className="mt-6 grid gap-4 md:grid-cols-2"><Connector name="Shopee Afiliados" sub="Busca depende de credenciais e elegibilidade da API" icon="S" status="Credenciais necessárias"/><Connector name="Mercado Livre" sub="OAuth de catálogo não garante link afiliado" icon="M" status="A integração afiliada não está ativa"/><div className="md:col-span-2 rounded-xl border border-line bg-panel/50 p-4 text-xs leading-5 text-slate-400">A plataforma não cria links, preços, descontos ou comissões por conta própria. Cada dado comercial será exibido com origem e horário quando uma conexão autorizada estiver disponível.</div></div></>; }
function Settings({ email }: any) { return <><Heading eyebrow="CONFIGURAÇÕES" title="Configurações da conta" text="Informações básicas e segurança da sessão."/><div className="mt-6 max-w-2xl rounded-2xl border border-line bg-panel/65 p-5 sm:p-6"><div className="text-xs text-slate-500">CONTA ATUAL</div><div className="mt-3 text-sm font-medium">{email}</div><div className="mt-1 text-xs text-slate-500">Nenhuma conta está conectada nesta prévia.</div><div className="my-5 border-t border-line"/><div className="text-xs text-slate-500">ESTADO DOS SERVIÇOS</div><div className="mt-3 space-y-3">{[['Acesso seguro','Em desenvolvimento'],['Campanhas','Indisponíveis na prévia'],['Busca de produtos','Aguardando credenciais'],['Publicações','Desativadas até validar canais']].map(x=><div key={x[0]} className="flex justify-between text-xs"><span className="text-slate-300">{x[0]}</span><span className="text-slate-500">{x[1]}</span></div>)}</div></div></>; }
function Coming({ title, description }: any) { return <><Heading eyebrow={`OPERAÇÃO / ${title.toUpperCase()}`} title={title} text={description}/><div className="mt-6 rounded-2xl border border-line bg-panel/65 p-6"><Empty icon="⟳" title="Preparando esta área" text="Os controles serão ativados quando as integrações necessárias estiverem validadas. Nenhum envio ocorre sem sua autorização." /></div></>; }
function Connector({name,sub,icon,status}:any) { return <div className="flex items-start gap-4 rounded-2xl border border-line bg-panel/65 p-5"><div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white/[.05] text-lg text-lime">{icon}</div><div className="min-w-0 flex-1"><div className="font-medium">{name}</div><div className="mt-1 text-xs leading-5 text-slate-500">{sub}</div><div className="mt-4 inline-flex rounded-full border border-amber-400/15 bg-amber-400/[.05] px-2.5 py-1 text-[10px] text-amber-200">{status}</div></div><button disabled className="rounded-lg border border-line px-3 py-2 text-xs text-slate-600">Conectar</button></div>; }
function Heading({eyebrow,title,text}:any) { return <div><div className="text-xs text-slate-500">{eyebrow}</div><h1 className="mt-2 text-2xl font-semibold">{title}</h1><p className="mt-2 text-sm text-slate-400">{text}</p></div>; }
function Empty({icon,title,text,action,onAction}:any) { return <div className="grid min-h-[240px] place-items-center text-center"><div className="max-w-md"><div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-lime/[.08] text-xl text-lime">{icon}</div><h3 className="mt-4 text-sm font-semibold">{title}</h3><p className="mt-2 text-xs leading-5 text-slate-500">{text}</p>{action && <button onClick={onAction} className="mt-4 rounded-lg border border-line px-3 py-2 text-xs text-slate-300 hover:border-lime/40 hover:text-lime">{action} →</button>}</div></div>; }
function Modal({title,close,children}:any) { useEffect(()=>{const h=(e:KeyboardEvent)=>e.key==='Escape'&&close();window.addEventListener('keydown',h);return()=>window.removeEventListener('keydown',h)},[]);return <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4" onMouseDown={e=>e.target===e.currentTarget&&close()}><div role="dialog" aria-modal="true" className="fade-in max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-line bg-[#101722] p-5 shadow-2xl sm:p-6"><div className="mb-5 flex items-center justify-between"><h2 className="font-semibold">{title}</h2><button aria-label="Fechar" onClick={close} className="text-slate-500 hover:text-white">✕</button></div>{children}</div></div>; }
function Field({label,children}:any) { return <label className="block"><span className="mb-1.5 block text-xs text-slate-400">{label}</span>{children}</label>; }

function Root() {
  const [config,setConfig]=useState<{ready:boolean;clientId?:string}>({ready:false});
  useEffect(()=>{fetch('/config').then(r=>r.ok?r.json():Promise.reject()).then(c=>setConfig({ready:true,clientId:c.enabled?c.clientId:undefined})).catch(()=>setConfig({ready:true}))},[]);
  if(!config.ready) return <main className="min-h-screen p-8 text-slate-300">Carregando…</main>;
  return config.clientId ? <ConnectedApp clientId={config.clientId}/> : <App/>;
}
createRoot(document.getElementById('root')!).render(<Root />);
