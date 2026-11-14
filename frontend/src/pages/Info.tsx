import type { Ctx } from '../types';
import { Heading, Card, Empty } from '../ui';

export function Info({ kind, ctx }: { kind: 'automations' | 'ai'; ctx: Ctx }) {
  if (kind === 'ai') return <><Heading eyebrow="CONFIGURAÇÕES / IA" title="Inteligência artificial" text="Fora do escopo desta versão (P1)." /><Card className="mt-6"><Empty icon="✳" title="Não implementado" text="Gateway de modelos, copy por IA e RAG ainda não existem. Preços, links e comissões nunca serão gerados por IA." /></Card></>;
  return <><Heading eyebrow="OPERAÇÃO / AUTOMAÇÕES" title="Automações" text="A automação é feita por campanha." /><Card className="mt-6"><Empty icon="⟳" title="Como funciona" text="Uma campanha ativa busca ofertas reais a cada intervalo definido (verificação a cada 5 minutos), filtra, remove repetidas e enfileira. Por padrão cada envio exige sua aprovação; limites por destino, pausa global e trilha de auditoria sempre valem."><button onClick={() => ctx.go('campaigns')} className="text-xs text-lime hover:underline">Configurar campanhas →</button></Empty></Card></>;
}
