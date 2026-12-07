import { useState } from 'react';
import type { Campaign, Ctx, Destination } from '../types';
import { api } from '../api';
import { useResource } from '../hooks';
import { Heading, Card, Btn, Empty, Field, Modal, Notice, Badge, inputClass, useAction } from '../ui';
import { fmtDate, errorText } from '../messages';
import { KeywordInput } from '../KeywordInput';

type Draft = { ranking_mode: 'best_deal' | 'lowest_price'; category_id: string; min_discount: string; min_commission: string; min_rating: string; name: string; marketplace: string; niche: string; keywords: string; exclude_keywords: string; min_price: string; max_price: string; interval_minutes: string; destination_id: string; auto_approve: boolean };
const blank: Draft = { ranking_mode: 'best_deal', category_id: '', min_discount: '', min_commission: '', min_rating: '', name: '', marketplace: 'shopee', niche: '', keywords: '', exclude_keywords: '', min_price: '', max_price: '', interval_minutes: '60', destination_id: '', auto_approve: false };
const toDraft = (c: Campaign): Draft => ({ ranking_mode: c.ranking_mode ?? 'best_deal', category_id: c.category_id ?? '', min_discount: c.min_discount?.toString() ?? '', min_commission: c.min_commission == null ? '' : String(c.min_commission * 100), min_rating: c.min_rating?.toString() ?? '', name: c.name, marketplace: c.marketplace, niche: c.niche, keywords: c.keywords, exclude_keywords: c.exclude_keywords, min_price: c.min_price?.toString() ?? '', max_price: c.max_price?.toString() ?? '', interval_minutes: String(c.interval_minutes), destination_id: c.destination_id ?? '', auto_approve: c.auto_approve === 1 });
const toBody = (d: Draft) => ({ ranking_mode: d.ranking_mode, category_id: d.category_id || null, min_discount: d.min_discount === '' ? null : Number(d.min_discount), min_commission: d.min_commission === '' ? null : Number(d.min_commission) / 100, min_rating: d.min_rating === '' ? null : Number(d.min_rating), name: d.name, marketplace: d.marketplace, niche: d.niche, keywords: d.keywords, exclude_keywords: d.exclude_keywords, min_price: d.min_price === '' ? null : Number(d.min_price), max_price: d.max_price === '' ? null : Number(d.max_price), interval_minutes: d.interval_minutes.trim() === '' ? 60 : Number(d.interval_minutes), destination_id: d.destination_id || null, auto_approve: d.auto_approve });

function Form({ ctx, editing, dests, close, saved }: { ctx: Ctx; editing: Campaign | null; dests: Destination[]; close: () => void; saved: (message: string) => void }) {
  const activeDestinations = dests.filter((x) => ['telegram','whatsapp'].includes(x.channel) && x.enabled === 1 && Boolean(x.verified_at));
  const [d, setD] = useState<Draft>(() => ({ ...(editing ? toDraft(editing) : blank), destination_id: editing?.destination_id ?? activeDestinations[0]?.id ?? '' }));
  const [advanced, setAdvanced] = useState(Boolean(editing));
  const act = useAction();
  const set = (k: keyof Draft) => (e: { target: { value: string } }) => setD((prev) => ({ ...prev, [k]: e.target.value }));
  const selected = dests.find((x) => x.id === d.destination_id);
  const destinationReady = Boolean(selected && ['telegram','whatsapp'].includes(selected.channel) && selected.enabled === 1 && selected.verified_at);
  const canActivate = destinationReady && editing?.status !== 'paused';
  const willAutoPublish = ctx.isOwner && d.auto_approve;
  const submit = () => act.run(async () => {
    const name = d.name.trim() || 'Ofertas de ' + (d.niche.trim() || d.keywords.trim());
    const campaign = await api<Campaign>(editing ? 'PATCH' : 'POST', ctx.base + '/campaigns' + (editing ? '/' + editing.id : ''), toBody({ ...d, name }));
    if (canActivate && campaign.status === 'draft') {
      try {
        await api('POST', ctx.base + '/campaigns/' + campaign.id + '/activate');
        saved('Automação ativada. A busca seguirá o intervalo definido; os envios ' + (willAutoPublish ? 'serão automáticos.' : 'aguardarão sua aprovação.'));
        return;
      } catch {
        saved('Automação salva como rascunho, mas não foi possível ativá-la. Verifique a conexão do marketplace escolhido e o grupo em Canais; depois toque em Ativar.');
        return;
      }
    }
    saved(editing?.status === 'paused'
      ? 'Alterações salvas. A automação permanece pausada.'
      : 'Automação salva como rascunho. Conecte e habilite um destino autorizado para ativá-la.');
  });
  return <Modal title={editing ? 'Editar automação' : 'Nova automação'} close={close}>
    {act.error && <Notice kind="error">{act.error}</Notice>}
    <p className="mb-5 text-xs leading-5 text-slate-400">Configure uma vez. O marketplace será consultado periodicamente, e cada oferta elegível terá sua mensagem montada automaticamente.</p>
    <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <div className="rounded-xl border border-line bg-[#0b111a] p-3">
        <div className="flex items-center justify-between gap-2">
          <div><div className="text-xs font-semibold text-slate-200">1. Buscar ofertas</div><p className="mt-1 text-[11px] text-slate-500">Fonte: {d.marketplace === 'shopee' ? 'Shopee' : d.marketplace === 'mercado_livre' ? 'Mercado Livre' : 'AliExpress'}</p></div>
          <span className="text-xs text-slate-400">Conexão validada na ativação</span>
        </div>
        {d.marketplace === 'mercado_livre' && <Notice kind="warn">A busca requer API autorizada. Gere o link no portal oficial de afiliados e vincule-o à oferta; itens sem link autorizado não são publicados.</Notice>}
        {d.marketplace === 'aliexpress' && <Notice kind="warn">A busca e o link promocional usam a Affiliate API aprovada. Configure App Key, App Secret e Tracking ID em Marketplaces.</Notice>}
        <div className="mt-4">
          <Field label="Nicho (opcional)">
            <input className={inputClass} value={d.niche} onChange={set('niche')} list="niches-suggestions" maxLength={100} placeholder="Ex.: Informática" />
          </Field>
          <datalist id="niches-suggestions"><option value="Informática" /><option value="Casa e cozinha" /><option value="Eletrônicos" /><option value="Beleza" /><option value="Moda" /></datalist>
          <p className="mt-2 text-[11px] text-slate-500">O nicho ajuda a organizar. Apenas as palavras-chave determinam quais produtos aparecem.</p>
          <div className="mt-3"><Field label="Palavras-chave" hint="Obrigatório: digite uma palavra ou frase e pressione vírgula ou Enter para adicionar outra. Os resultados devem conter todas as palavras digitadas."><KeywordInput value={d.keywords} onChange={keywords=>setD(prev=>({...prev,keywords}))} placeholder="Ex.: SSD" /></Field></div>
          <div className="mt-3"><Field label="Priorizar ofertas" hint="Melhor oferta prioriza queda histórica observada, desconto, nota, vendas e comissão quando informados. Menor preço escolhe primeiro os itens mais baratos que atendem aos filtros.">
            <select className={inputClass} value={d.ranking_mode} onChange={e=>setD(prev=>({...prev,ranking_mode:e.target.value as Draft['ranking_mode']}))}>
              <option value="best_deal">Melhor oferta: desconto, avaliação e vendas</option>
              <option value="lowest_price">Menor preço primeiro</option>
            </select>
          </Field></div>
        </div>
      </div>

      <div className="rounded-xl border border-line bg-[#0b111a] p-3">
        <div className="text-xs font-semibold text-slate-200">2. Escolher onde publicar</div>
        <div className="mt-3"><Field label="Grupo ou canal autorizado">
          <select className={inputClass} value={d.destination_id} onChange={set('destination_id')}>
            <option value="">Nenhum grupo selecionado</option>
            {dests.filter((x) => ['telegram','whatsapp'].includes(x.channel)).map((x) => <option key={x.id} value={x.id} disabled={x.enabled !== 1 || !x.verified_at}>{x.title ?? x.external_id}{x.enabled !== 1 || !x.verified_at ? ' (precisa habilitar/verificar)' : ''}</option>)}
          </select>
        </Field></div>
        {activeDestinations.length === 0
          ? <div className="mt-3 rounded-lg bg-amber-400/[.08] p-3 text-xs text-amber-200">Ainda não existe um destino habilitado e verificado. Você pode salvar um rascunho ou <button type="button" className="font-semibold underline" onClick={() => ctx.go('channels')}>conectar um grupo em Canais</button>.</div>
          : !destinationReady && <p className="mt-2 text-xs text-amber-200">Selecione um grupo habilitado para ativar a automação.</p>}
        <p className="mt-2 text-[11px] text-slate-500">Destinos Telegram e WhatsApp verificados são reutilizados nas campanhas. O WhatsApp requer uma sessão conectada no Cloudflare e grupos autorizados.</p>
      </div>

      <div className="rounded-xl border border-line bg-[#0b111a] p-3">
        <div className="text-xs font-semibold text-slate-200">3. Escolher como enviar</div>
        {ctx.isOwner
          ? <label className="mt-3 flex cursor-pointer items-start gap-3 text-xs text-slate-200">
              <input type="checkbox" className="mt-0.5 h-4 w-4 accent-lime" checked={d.auto_approve} onChange={(e) => setD((prev) => ({ ...prev, auto_approve: e.target.checked }))} />
              <span><strong>Publicar automaticamente, sem aprovar cada oferta</strong><span className="mt-1 block leading-5 text-slate-500">Desativado por padrão. Quando ativado, publica apenas em destinos autorizados, respeitando intervalo e limites.</span></span>
            </label>
          : <p className="mt-2 text-xs text-slate-400">As ofertas ficam aguardando aprovação. Somente o proprietário pode habilitar o envio sem aprovação.</p>}
      </div>

      <div className="rounded-xl border border-lime/20 bg-lime/[.035] p-4">
        <div className="flex items-center justify-between gap-2"><h3 className="text-xs font-semibold text-slate-200">Prévia do modelo de publicação</h3><span className="text-[10px] text-slate-500">Padrão</span></div>
        <div className="mt-3 whitespace-pre-line text-xs leading-6 text-slate-200">
          <p>🔥 <strong>OFERTA IMPERDÍVEL!</strong></p>
          <p className="mt-2">💾 <strong>SSD SATA 3 DarkPlayer Pro Gamer 1TB</strong></p>
          <p className="mt-2">❌ <strong>De (monitorado):</strong> <s>R$ 399,90</s></p>
          <p>🔥 <strong>Por: R$ 249,90</strong></p>
          <p>🎟️ <strong>Cupom:</strong> PROMO10</p>
          <p className="mt-2">🔗 <strong>Link do produto:</strong></p>
          <p className="break-all text-lime">[link de afiliado]</p>
        </div>
        <p className="mt-3 text-[10px] leading-4 text-slate-500">Apenas exemplo, com preços e cupom fictícios. Nas mensagens reais, “De” e cupom só aparecem se esses dados forem fornecidos e estiverem disponíveis. O link deve ser de afiliado válido.</p>
      </div>

      <div>
        <button type="button" aria-label="Opções avançadas" aria-expanded={advanced} aria-controls="campaign-advanced" className="flex w-full items-center justify-between rounded-xl border border-line px-4 py-3 text-left text-xs font-semibold text-slate-300 hover:border-lime/30" onClick={() => setAdvanced(!advanced)}>
          Opções avançadas <span aria-hidden="true">{advanced ? '−' : '+'}</span>
        </button>
        {advanced && <div id="campaign-advanced" className="mt-3 space-y-3 rounded-xl border border-line bg-[#0b111a] p-3">
          <Field label="Nome da automação" hint="Opcional: se ficar em branco, usaremos o nicho."><input className={inputClass} value={d.name} onChange={set('name')} maxLength={100} placeholder="Ofertas de informática" /></Field>
          <Field label="Marketplace"><select className={inputClass} value={d.marketplace} onChange={set('marketplace')}><option value="shopee">Shopee</option><option value="mercado_livre">Mercado Livre</option><option value="aliexpress">AliExpress</option></select></Field>
          <Field label="Excluir (separe por vírgula)"><input className={inputClass} value={d.exclude_keywords} onChange={set('exclude_keywords')} maxLength={500} placeholder="usado, réplica" /></Field>
          <div className="grid grid-cols-2 gap-3"><Field label="Preço mín. (R$)"><input className={inputClass} inputMode="decimal" value={d.min_price} onChange={set('min_price')} /></Field><Field label="Preço máx. (R$)"><input className={inputClass} inputMode="decimal" value={d.max_price} onChange={set('max_price')} /></Field></div>
          <Field label="Categoria (ID opcional)"><input className={inputClass} value={d.category_id} onChange={set('category_id')} placeholder={d.marketplace === 'shopee' ? 'ID numérico Shopee' : d.marketplace === 'mercado_livre' ? 'Ex.: MLB1648' : 'ID numérico AliExpress'} /></Field>
          <div className="grid gap-3 sm:grid-cols-3">{([['min_discount','Desconto mín. (%)'],['min_commission','Comissão mín. (%)'],['min_rating','Avaliação mín. (0–5)']] as const).map(([key,label])=><Field key={key} label={label}><input className={inputClass} type="number" min="0" max={key==='min_rating' ? 5 : 100} step="0.1" value={d[key]} onChange={set(key)} /></Field>)}</div>
          <p className="text-[10px] text-slate-500">Dados ausentes não atendem a filtros mínimos. Comissão e avaliação nem sempre estão disponíveis.</p>
          <Field label="Buscar a cada (minutos)" hint="Sem limite mínimo ou máximo de configuração. Use 0 para buscar a cada execução automática (aproximadamente 1 minuto). O padrão é uma hora."><input className={inputClass} inputMode="numeric" value={d.interval_minutes} onChange={set('interval_minutes')} /></Field>
        </div>}
      </div>

      {canActivate && <p className="text-xs leading-5 text-slate-400">Ao salvar, a automação será ativada. {willAutoPublish ? 'Ofertas elegíveis poderão ser enviadas automaticamente.' : 'As publicações vão para a fila de aprovação.'}</p>}
      <div className="flex flex-wrap justify-end gap-2"><Btn onClick={close}>Cancelar</Btn><Btn type="submit" kind="primary" disabled={act.busy || !d.keywords.split(',').some(k=>k.trim().length>=2)} busy={act.busy}>{editing?.status === 'paused' ? 'Salvar alterações' : canActivate ? (editing?.status === 'active' ? 'Salvar alterações' : 'Salvar e ativar') : 'Salvar rascunho'}</Btn></div>
    </form>
  </Modal>;
}

export default function Campaigns({ ctx }: { ctx: Ctx }) {
  const list = useResource<{ items: Campaign[] }>(`${ctx.base}/campaigns`, ctx.version);
  const dests = useResource<{ items: Destination[] }>(`${ctx.base}/destinations`, ctx.version);
  const [form, setForm] = useState<{ editing: Campaign | null } | null>(null);
  const [feedback, setFeedback] = useState<{ message: string; kind: 'ok' | 'warn' } | null>(null);
  const act = useAction();
  const items = list.data?.items ?? [], dn = (id: string | null) => dests.data?.items.find((d) => d.id === id);
  const op = (c: Campaign, a: 'activate' | 'pause' | 'resume') => act.run(async () => { await api('POST', `${ctx.base}/campaigns/${c.id}/${a}`); list.reload(); });
  return <>
    <Heading eyebrow="OPERAÇÃO / AUTOMAÇÕES" title="Automações de ofertas" text="Configure uma vez: escolha o nicho, conecte o grupo e busque ofertas no marketplace escolhido. O modelo de mensagem já fica pronto." action={ctx.canWrite && <Btn kind="primary" onClick={() => setForm({ editing: null })}>＋ Nova automação</Btn>} />
    {act.error && <div className="mt-4"><Notice kind="error">{act.error}</Notice></div>}
    {feedback && <div className="mt-4"><Notice kind={feedback.kind}>{feedback.message}</Notice></div>}
    <Card className="mt-6">{list.loading ? <div role="status" className="text-sm text-slate-400">Carregando…</div> : items.length === 0 ? <Empty icon="▤" title="Nenhuma automação ainda" text="Crie sua primeira automação e reutilize a configuração nas próximas publicações." /> :
      <div className="overflow-x-auto"><table className="w-full min-w-[720px] text-left text-xs"><thead><tr className="border-b border-line text-[10px] uppercase tracking-wide text-slate-500"><th className="py-3">Campanha</th><th>Nicho</th><th>Destino</th><th>Status</th><th>Última busca</th><th /></tr></thead><tbody>{items.map((c) => <tr key={c.id} className="border-b border-line/50 last:border-0">
        <td className="py-3.5 font-medium text-slate-200">{c.name}<div className="text-[10px] font-normal text-slate-500">{c.marketplace === 'shopee' ? 'Shopee' : c.marketplace === 'mercado_livre' ? 'Mercado Livre' : 'AliExpress'} · {c.ranking_mode === 'lowest_price' ? 'menor preço' : 'melhor oferta'} · a cada {c.interval_minutes} min{c.auto_approve ? ' · auto' : ''}</div></td><td className="text-slate-400">{c.niche}</td><td className="text-slate-400">{dn(c.destination_id)?.title ?? '—'}</td><td><Badge status={c.status} /></td><td className="text-slate-500">{fmtDate(c.last_run_at)}{c.last_run_status && <div className="mt-1 text-[10px]">{({queued:'Oferta enfileirada',failed:'Falha na busca',no_candidates:'Sem novas ofertas',backlog_full:'Fila aguardando processamento',awaiting_affiliate_link:'Aguardando link de afiliado',running:'Buscando'} as Record<string,string>)[c.last_run_status] ?? c.last_run_status} · página {c.search_page ?? 1}</div>}{c.last_run_error && <div className="text-red-300">{errorText(c.last_run_error)}</div>}</td>
        <td className="space-x-1 whitespace-nowrap py-2 text-right">{ctx.canWrite && <>{c.status === 'draft' && <Btn kind="primary" onClick={() => op(c, 'activate')}>Ativar</Btn>}{c.status !== 'paused' && <Btn onClick={() => op(c, 'pause')}>Pausar</Btn>}{c.status === 'paused' && <Btn onClick={() => op(c, 'resume')}>Retomar</Btn>}<Btn onClick={() => setForm({ editing: c })}>Editar</Btn></>}</td></tr>)}</tbody></table></div>}</Card>
    {form && <Form ctx={ctx} editing={form.editing} dests={dests.data?.items ?? []} close={() => setForm(null)} saved={(message) => { setForm(null); setFeedback({ message, kind: message.includes("não foi possível") ? "warn" : "ok" }); list.reload(); }} />}
  </>;
}

