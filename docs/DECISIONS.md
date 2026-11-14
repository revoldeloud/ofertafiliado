# DECISIONS.md — Registro de decisões arquiteturais

## ADR-001 — Arquitetura modular com adaptadores (proposta)
**Contexto:** integrações têm capacidades e políticas diferentes. **Decisão:** separar marketplace, link de afiliado, canal e LLM em interfaces independentes. **Consequência:** mais código inicial, menos acoplamento.

## ADR-002 — Banco transacional e fila (proposta)
**Decisão:** PostgreSQL para estado e auditoria; Redis/fila para tarefas assíncronas com idempotência. **Consequência:** requer worker e migrações; JSON local permanece apenas no protótipo.

## ADR-003 — Publicação responsável (aprovada como requisito)
**Decisão:** destinos precisam de autorização, políticas de frequência e controle de pausa; aprovação manual por padrão. **Consequência:** não suportar automações que violem termos dos canais.

## ADR-004 — IA intercambiável (proposta)
**Decisão:** gateway de modelos com BYOK e modelos locais; preços e links sempre verificados por dados estruturados. **Consequência:** testes de compatibilidade e orçamento por organização.

## ADR-005 — RAG não é motor de descoberta (proposta)
**Decisão:** RAG apenas para documentos e conhecimento, não para catálogo/preços ao vivo. **Consequência:** manter busca transacional como fonte de verdade.

## ADR — 2026-11-13 — Cloudflare Worker autenticado incremental
Foi implantada uma API experimental isolada com D1, mantendo o protótipo FastAPI local. O cadastro permanece bloqueado até a configuração de um segredo de convite. Não foi validada por HTTP externo, não substitui a arquitetura alvo e não está homologada para produção.

## ADR — 2026-11-13 — Prévia estática e compilação no build
A interface publicada anteriormente usava compilação JSX no navegador e formulário de senha próprio, em conflito com as regras do projeto. A prévia é compilada com dependências fixadas e servida pelo Worker, com CSP e sem chamadas para a API, formulário de credenciais ou dados de conta. O backend experimental permanece separado e exige revisão antes de ser ligado ao frontend. Não caracteriza produção nem autenticação homologada.

## ADR — 2026-11-13 — Recuperação e domínio de campanhas isolado
O Worker legado implantado e o esquema D1 foram recuperados para auditoria; o SQL é apenas um retrato, não uma migração. O novo módulo de campanhas exige uma identidade fornecida por um componente confiável, verifica o vínculo e papel para cada operação, restringe consultas à organização e audita as alterações em batch transacional. A retomada retorna a rascunho porque o agendador ainda não existe. O módulo não é um endpoint e não foi implantado: integração com identidade federada, proteção contra CSRF e validação no runtime D1 permanecem necessárias. Testes usam SQLite local e não equivalem à homologação de produção.

## ADR — 2026-11-14 — Identidade federada via Cloudflare Access
**Decisão:** a API não tem formulário de senha nem sessões próprias; a identidade vem do JWT do Access, verificado criptograficamente em cada requisição. Usuários só entram se forem proprietários listados em `OWNER_EMAILS` ou convidados. O bypass de desenvolvimento só existe com `ENVIRONMENT=development` e host `localhost`. **Consequência:** exige configurar o Access; login/MFA/revogação ficam com o Access; as rotas `/v1/auth/*` legadas são removidas.

## ADR — 2026-11-14 — API acessível somente por service binding
**Decisão:** `workers_dev=false` na API; o Worker do frontend (atrás do Access) repassa `/v1/*`. Mesma origem: sem CORS; defesa CSRF por cabeçalho customizado + Origin.

## ADR — 2026-11-14 — Entrega no máximo uma vez
**Contexto:** o Telegram não oferece idempotência. **Decisão:** claim atômico `approved→running`; só 429 (certamente não entregue) é reenviado automaticamente; rede/5xx/job preso viram `UNKNOWN_DELIVERY` e exigem confirmação humana. **Consequência:** prefere perder um envio a duplicar.

## ADR — 2026-11-14 — Mensagem congelada e dados da fonte
O texto aprovado é gravado no job (`message_text`) a partir do registro verificado da Shopee (preço com horário da consulta; desconto só se informado). Ofertas com mais de 24 h não são enfileiradas nem enviadas. Moeda BRL assumida pelo endpoint `.com.br`. Comissão é exibida como valor bruto da fonte, sem interpretação.

## ADR — 2026-11-14 — Aprovação automática é opt-in do proprietário
`auto_approve` por campanha, somente proprietário; o padrão continua aprovação manual (ADR-003).
