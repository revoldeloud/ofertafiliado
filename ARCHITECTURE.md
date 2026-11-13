# ARCHITECTURE.md — Arquitetura alvo (v0.1)

> Estado: **alvo futuro**, não descrição de recursos já implantados. O MVP inicial é FastAPI + arquivo JSON; o caminho de homologação incremental foi decidido para Cloudflare Workers + D1 e frontend estático.

## Objetivos e restrições
Plataforma SaaS multi-tenant, mobile-first, com busca por nicho/palavras-chave, curadoria de ofertas, links de afiliado verificados, IA opcional e publicações autorizadas. Separar o núcleo de negócios dos provedores externos; evitar dependência de um único modelo ou marketplace.

## Componentes
```mermaid
flowchart LR
  UI[Next.js / Dashboard] --> API[FastAPI / API autenticada]
  API --> DB[(PostgreSQL)]
  API --> VAULT[Secrets / KMS]
  API --> QUEUE[(Redis / fila)]
  SCHED[Scheduler] --> QUEUE
  QUEUE --> WORKER[Workers idempotentes]
  WORKER --> MARKET[Adaptadores de marketplaces]
  WORKER --> AI[Gateway de LLMs]
  WORKER --> CHANNEL[Adaptadores de canais]
  WORKER --> DB
  API --> OBS[Logs, métricas, auditoria]
  WORKER --> OBS
```

## Stack candidata
- Frontend: Next.js, TypeScript, Tailwind, biblioteca acessível de componentes.
- Backend: Python 3.12+, FastAPI, Pydantic, SQLAlchemy, Alembic.
- Persistência: PostgreSQL; Redis e worker (ex.: Celery/RQ/Arq) para tarefas.
- IA: gateway de provedores com OpenAI, Gemini, Anthropic, endpoints compatíveis e Ollama (servidor acessível de forma segura).
- Deploy: frontend em plataforma compatível, API/worker em ambiente com processos persistentes, banco gerenciado. Cloudflare pode servir frontend e borda; não assumir que Workers hospedam diretamente FastAPI e workers Python sem adaptação.

## Domínios e entidades
`users`, `organizations`, `memberships`, `connections`, `marketplaces`, `products`, `offers`, `affiliate_links`, `niches`, `search_rules`, `destinations`, `campaigns`, `post_templates`, `publication_jobs`, `publication_attempts`, `ai_providers`, `ai_profiles`, `audit_events`.
Todas as entidades de negócio relevantes têm `organization_id`; IDs de ofertas externas são compostos por marketplace + ID externo. Salvar moeda, origem, preço e timestamp da coleta; comissão pode ser desconhecida.

## Pipeline de ofertas
1. Scheduler cria execução de busca de regra ativa.
2. Adaptador autorizado busca ofertas e registra provenance/erros.
3. Normalização e validação de dados; filtro de nicho, palavras-chave, preço e disponibilidade.
4. Deduplicação por marketplace + item + janela de campanha.
5. Link de afiliado gerado/verificado somente por fluxo permitido.
6. Ranking determinístico; IA opcional para resumo e relevância.
7. Política de aprovação (manual por padrão) e programação.
8. Worker envia a destino autorizado, com idempotency key, backoff, limites, registro de resultado e possibilidade de pausa.

## Contratos de adaptadores
`MarketplaceAdapter.search(query, cursor) -> SearchPage[Offer]`; `AffiliateLinkAdapter.resolve(offer) -> VerifiedLink | Unsupported`; `ChannelAdapter.verify_destination()` e `publish(message, idempotency_key) -> PublicationResult`; `LLMProvider.generate(schema, context, policy) -> StructuredOutput`. Cada adaptador declara capabilities, permissões, limites e estado de homologação. Erros explícitos: `NOT_CONFIGURED`, `UNAUTHORIZED`, `UNSUPPORTED`, `RATE_LIMITED`, `PROVIDER_FAILURE`.

## Integrações e limitações
- Shopee: API de afiliados apenas com credenciais e acesso válido; validar assinatura, schema e condições no ambiente real.
- Mercado Livre: OAuth para recursos oficialmente disponibilizados; pesquisa de catálogo não implica API de links de afiliado. Nunca inventar links ou automatizar conversão sem método autorizado.
- Telegram: bot com permissões para canais/grupos; login de conta de usuário é um fluxo separado e requer revisão de segurança e termos.
- WhatsApp: onboarding oficial quando elegível; **não presumir** suporte a postagem automática em grupos ou pareamento por QR Code de WhatsApp Web via API oficial.

## Segurança, escalabilidade e operação
OIDC/OAuth para usuários; RBAC por organização; criptografia e rotação de tokens; CSRF/SSRF protection; validação de URL; limites por tenant e por provedor; logs estruturados sem PII/segredos; tracing; backups; retenção configurável; DLQ; circuit breaker; retry exponencial; monitoramento de quotas e custos.

## Endpoints-alvo (não implementados)
`/v1/auth/*`, `/v1/connections/*`, `/v1/search-rules/*`, `/v1/offers/*`, `/v1/campaigns/*`, `/v1/destinations/*`, `/v1/publications/*`, `/v1/ai/providers/*`, `/v1/audit-events`. Publicação exige permissões, confirmação de destino e aprovação conforme política.

## Estado do protótipo
`api/main.py` oferece `/health`, `/products/search` (Shopee condicionado a credenciais), `/campaigns` (JSON local) e `/publish/telegram` (manual). Não tem autenticação, scheduler, banco, Mercado Livre, WhatsApp ou IA. **Não expor publicamente nesta forma.**

## Decisão de implantação incremental
O proprietário escolheu Cloudflare para continuar este repositório. Preview estático e API experimental em Workers com D1 isolado são o caminho de homologação atual; o D1 de produção legado permanece fora das migrações experimentais. PostgreSQL/Redis continuam sendo alternativa de arquitetura alvo caso requisitos de execução, fila ou produto excedam Workers/D1. Não tratar compatibilidade de banco como portabilidade automática.
