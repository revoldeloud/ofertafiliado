# task.md — Plano de execução rastreável

Legenda: `[ ]` pendente, `[x]` concluído; nenhuma tarefa é considerada concluída sem evidência.

## Fase 0 — Fundação
- [x] Inventariar MVP local existente (`api/main.py`, README e requirements).
- [x] Criar documentação inicial: AGENTS, ARCHITECTURE, RAG, PRODUCT, SECURITY, DECISIONS e tarefas.
- [ ] Definir nome definitivo, identidade visual e domínio.
- [ ] Criar repositório Git remoto novo **após autorização explícita**.
- [ ] Definir CI, lint, testes, política de branches e ambientes.

## Fase 1 — Segurança e persistência (bloqueia produção)
- [ ] Criar estrutura backend modular, migrations e PostgreSQL.
- [ ] Implementar autenticação, organizações e RBAC.
- [ ] Substituir JSON local por repositórios transacionais.
- [ ] Cofre de segredos, criptografia e rotação de credenciais.
- [ ] Testes de isolamento multi-tenant e autorização de endpoints.

## Fase 2 — Integrações e descoberta
- [ ] Validar API Shopee com credenciais autorizadas e contrato atual.
- [ ] Implementar adaptador Shopee, normalização, paginação e erros.
- [ ] Verificar capacidades oficiais do Mercado Livre e fluxo OAuth.
- [ ] Implementar busca e links somente onde oficialmente suportados.
- [ ] Criar regras por nicho, palavras-chave, filtros e deduplicação.

## Fase 3 — Distribuição
- [ ] Conectar Telegram Bot e validar permissões de destinos.
- [ ] Criar templates, prévia, aprovação e histórico.
- [ ] Implementar scheduler, worker, retry, rate limit, idempotência e kill switch.
- [ ] Pesquisar elegibilidade oficial de WhatsApp Business/grupos antes de prometer publicação.

## Fase 4 — Frontend
- [ ] Criar design system e layout responsivo (menu mobile testado).
- [ ] Onboarding, conexões, busca, campanhas, destinos e logs.
- [ ] Testes e2e para criação, aprovação, envio e pausa de campanha.

## Fase 5 — IA
- [ ] Gateway LLM e perfis de modelo por organização.
- [ ] Integração BYOK + endpoints compatíveis + Ollama.
- [ ] Prompts por nicho, output estruturado e validação de fatos.
- [ ] Limites de custo, avaliações e fallback sem IA.
- [ ] RAG documental opcional com isolamento e citações.

## Fase 6 — Lançamento
- [ ] Ambientes staging/produção, observabilidade e backup.
- [ ] Threat model, testes de carga e checklist LGPD.
- [ ] Piloto com um canal Telegram autorizado e dados reais.
- [ ] Deploy somente após aprovação e checklist verde.

## Bloqueios externos
Credenciais aprovadas de marketplaces, bot Telegram com acesso, validação de recursos oficiais de WhatsApp e escolha de infraestrutura. **Nenhuma integração externa foi validada nesta etapa.**

## Cloudflare 2026-11-13
- [x] Criar e ativar Worker isolado `central-afiliados-api`.
- [x] Vincular D1 existente e criar 10 tabelas; confirmar via consulta SQL.
- [x] Habilitar logs e traces; testes locais de rotas 3/3 passaram.
- [ ] Testar URL externa; implementar autenticação, UI e integrações reais antes de produção.

## Cloudflare — continuação 2026-11-13
- [x] Criadas tabelas `sessions` e `auth_attempts` e índices no D1 remoto; resposta da API confirmou sucesso.
- [x] Publicado Worker `central-afiliados-api` com rotas `/v1/auth/register`, `/v1/auth/login`, `/v1/auth/logout`, `/v1/me`, `/v1/campaigns` e `/v1/connections`.
- [x] Sessões com token aleatório e SHA-256 em repouso; senha com PBKDF2 SHA-256; campanhas filtradas por organização; cadastro bloqueado sem `REGISTRATION_CODE`.
- [ ] Testar HTTP externo: ambiente de execução não conseguiu resolver DNS do workers.dev; **não declarar API validada externamente**.
- [ ] Configurar `REGISTRATION_CODE` em secret e validar fluxo de cadastro/login em ambiente autorizado; não criar contas sem solicitação.
- [ ] Revisar atomicidade do cadastro multi-tabela, comparação de segredos, limite de tentativas, CORS, CSRF, expiração e limpeza de sessões antes de uso público.
- [ ] Frontend e integrações ainda pendentes.

## Revisão e prévia — 2026-11-13
- [x] Revisado o frontend publicado: dependia de Babel no navegador, enquanto a versão local pedia /app.js sem entregar esse arquivo. O código de produção do Worker API não estava incluído no pacote-fonte.
- [x] Gerar React/TypeScript e Tailwind em build reproduzível, com dependências fixadas e arquivos locais. Testes de rotas, typecheck e auditoria de dependências de produção passaram.
- [x] Publicada prévia visual sem formulário de senha, persistência ou dados reais. Navegação de campanhas confirmada no navegador desktop. A prévia não consome a API.
- [ ] Testar navegação mobile e acessibilidade; navegador automatizado local não iniciou por restrição do ambiente.
- [ ] Implementar identidade federada apropriada, sessões seguras e RBAC; testar isolamento por organização e recuperação. O backend experimental continua implantado separadamente e não está homologado.
- [ ] Recuperar e versionar o código-fonte implantado da API, migrações e testes antes de continuar alterações no backend. Rever proteção contra abuso, expiração e revogação de sessões.
- [ ] Conectar as telas somente após validação de segurança; implementar campanhas completas, integrações autorizadas e filas conforme os documentos.

## Continuação — segurança e campanhas, 2026-11-13
- [x] Recuperado o código do Worker API implantado e um retrato do esquema D1, sem dados; não constitui histórico de migrações.
- [x] Implementado módulo local de campanhas com checagem de associação e papel, consultas por organização, edição, pausa, retorno a rascunho e auditoria transacional.
- [x] Testes locais SQLite de isolamento, papéis, validação, auditoria e rollback; testes do script legado para autenticação obrigatória e filtragem por organização.
- [ ] Conectar identidade federada verificada (não aceitar identidade vinda de entradas não confiáveis), definir provisionamento e testar revogação; não publicar o módulo antes disso.
- [ ] Implementar e testar endpoints e prevenção CSRF; validar a proteção contra revogação concorrente em D1 real isolado; revisar política de escopos e migrações.
- [ ] Testar ponta a ponta em ambiente isolado, e então integração com a interface; links de afiliado, conectores, scheduler e canais dependem de implementação e validação com credenciais autorizadas.

- [x] A gravação verifica o papel também no próprio comando SQL; teste local simula revogação concorrente. Ainda exige validação no D1 real.

## Entrega P0 — 2026-11-14
Legenda de evidência: **L** implementado localmente · **S** testado em sandbox (SQLite, workerd + D1 local, jsdom, servidores simulados) · **P** validado em produção (nenhum item ainda).

- [x] Identidade federada: JWT do Cloudflare Access (RS256, iss/aud/exp/nbf, JWKS com rotação), provisionamento por `OWNER_EMAILS`/convite, bypass só em development+localhost. **S** (`tests/access.test.mjs`, `identity.test.mjs`). Pendente **P**: configurar o Access real.
- [x] RBAC por organização com papel revalidado no SQL; isolamento de tenants em todas as rotas. **S** (`campaigns`, `publications`, `api` tests; corrida de revogação simulada).
- [x] CSRF (cabeçalho + Origin + Sec-Fetch-Site + JSON). **S** (`api.test.mjs`, `e2e-full.mjs`).
- [x] Cofre de segredos AES-256-GCM com AAD e rotação; credenciais nunca retornam. **S**.
- [x] Conector Shopee (assinatura, normalização, allowlist de links/imagens, erros) e Telegram (verificação de permissões, envio, classificação). **S com mocks** — **não validado com credenciais reais**.
- [x] Campanhas com filtros, destino, ativação, pausa/retomada, auto-aprovação opt-in do proprietário. **S**.
- [x] Fila: criação, deduplicação, aprovação, cancelamento, retry, agendamento, mensagem congelada, limites por destino, kill switch, claim atômico, recuperação de jobs presos, entrega no máximo uma vez. **S** (inclui corrida de 6 aprovações simultâneas no D1 local: 1 envio).
- [x] Agendador (cron */5): descoberta por campanha + despacho. **S**.
- [x] Frontend React/TS modular (login via Access, ofertas, campanhas, publicações, canais, marketplaces, configurações, auditoria). **S** (typecheck, build, 8 simulações jsdom).
- [x] Worker do frontend com proxy `/v1/*` por service binding e CSP. **S** (`e2e-full.mjs`).
- [x] Migrações 0001/0002 e `docs/DEPLOY.md`. **L** — 0002 **não aplicada** no D1 remoto.
- [ ] **P** Deploy autorizado, Access configurado e `OWNER_EMAILS`/`ENCRYPTION_KEY` definidos (ver DEPLOY.md).
- [ ] **P** Validar Shopee com credenciais reais (contrato de `productOfferV2`, formato de `commissionRate`/`priceDiscountRate`, hosts reais de `offerLink`/imagem — ajustar allowlist em `src/urls.mjs` se necessário).
- [ ] **P** Piloto com um canal Telegram autorizado.
- [ ] Mercado Livre: link afiliado sem API oficial validada — permanece `unsupported`.
- [ ] WhatsApp: não implementado (apenas via caminho oficial, quando elegível).
- [ ] IA/RAG (Fase 5), LGPD (exportação/exclusão), threat model formal, testes de carga, métricas de cliques/comissão.
