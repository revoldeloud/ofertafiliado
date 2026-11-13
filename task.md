# Task board — execução rastreável

Legenda: [ ] pendente; [x] concluído com evidência. Estados de entrega: planejado, implementado localmente, testado em sandbox, validado em produção. Código local ou teste simulado não equivale a integração real.

## Ordem de execução

### Fase 0 — Fundação
- [x] Inventariar MVP legado, documentação e interface existentes. Evidência: README, ARCHITECTURE e código legado revisados.
- [x] Registrar missão, produto, segurança, decisões, arquitetura e processo do agente nos documentos do projeto.
- [x] Confirmar nome Ofertafiliado, direção visual inicial e repositório autorizado revoldeloud/ofertafiliado.
- [x] Adicionar CI para lint de sintaxe, typecheck, build e testes; documentar fluxo de branch/PR e ambientes.
- [ ] Configurar proteção de branch no GitHub; depende de permissão administrativa.
- [ ] Definir domínio próprio de produção.

### Fase 1 — Segurança e persistência (bloqueia uso público)
- [x] Criar backend modular experimental e migrações D1 versionadas; o código está no PR e o D1 de staging é separado da produção. O Worker remoto existente continua ligado ao D1 de produção legado; o Worker novo ainda não foi implantado.
- [x] Implementar verificação Google ID token, sessão aleatória com hash revogável, organizações, memberships, convites e RBAC. Testes locais usam identidade simulada.
- [x] Implementar repositórios/API de campanha e conexão com isolamento por tenant, autorização no comando de escrita e auditoria.
- [x] Implementar cofre AES-256-GCM, vínculo de contexto e rotação de chave; teste local e runtime Worker/D1 com chaves fictícias.
- [x] Aplicar migrações 0001–0004 apenas no D1 ofertafiliado-staging; produção não foi alterada.
- [x] Executar testes de isolamento, permissões, origem/CSRF, rollback, revogação concorrente e respostas sem secrets: 54 testes de API passaram localmente e na última execução verde do CI.
- [ ] Criar primeiro owner por procedimento administrativo seguro, cadastrar OAuth real e configurar/rotacionar secrets permanentes no staging.
- [ ] Validar endpoints novos de regras e publicações via Worker/D1 de staging. Tentativa de rede para workers.dev retornou bloqueio 403 do ambiente; migrações e handlers foram verificados localmente.
- [x] Remover sessões expiradas do D1 ao emitir uma nova sessão; teste de regressão em `cloudflare/tests/identity.test.mjs`. CI verde no commit `bb59e896016111f8fad1bec4e417ad0aa1ac6b7f` (runs 241 e 242).
- [ ] Revisar limite de tentativas, limpeza periódica independente de login e revogação junto ao provedor antes de uso público.

### Fase 2 — Integrações e descoberta
- [x] Pesquisar fontes oficiais de Shopee, Mercado Livre e Telegram; registrar limites e distinção entre OAuth de marketplace e geração de link afiliado em docs/INTEGRATIONS.md.
- [x] Confirmar na documentação oficial da Meta a existência da Groups API. Consulta aos guias de elegibilidade recebeu HTTP 429; não inferir elegibilidade nem disponibilidade regional.
- [x] Criar núcleo neutro de normalização, filtragem e deduplicação de ofertas; preservar campos desconhecidos e não inventar preço ou link; 5 testes locais.
- [x] Criar migração/API autenticada para regras de busca por organização e ligar controles ao frontend; testes locais de isolamento e autorização.
- [ ] Reconsultar documentação Meta e confirmar elegibilidade, custos, políticas promocionais e disponibilidade regional para WhatsApp.
- [ ] Obter credenciais Shopee aprovadas e validar contrato atual antes de implementar adaptador, paginação e erros.
- [ ] Confirmar endpoint/escopos oficiais do programa Mercado Livre para links afiliados.
- [ ] Implementar conectores de oferta e busca real somente após os contratos oficiais e credenciais serem aprovados.
- [ ] Validar CRUD das regras via Worker/D1 de staging quando a rede permitir chamadas a workers.dev.

### Fase 3 — Distribuição
- [x] Criar adaptador isolado para Telegram Bot API oficial, checagem de bot/destino/permissão, limites e tradução de erros; 5 testes simulados.
- [x] Criar API de jobs pendentes com snapshot imutável, campanha não pausada, destino Telegram verificado, link afiliado verificado, aprovação/cancelamento, auditoria e deduplicação; 3 testes locais.
- [x] Criar interface de revisão de publicações para owner/operator; teste local de prévia e aprovação.
- [x] Criar API owner-only para listar, verificar, habilitar e desabilitar destinos Telegram usando credencial cifrada; a verificação oficial é obrigatória para marcar como ativo.
- [x] Associar destino à conexão que provou acesso; desconectar a conexão invalida destinos, e job não pode ser criado/aprovado com conexão inativa.
- [x] Aplicar migração 0005 apenas no D1 ofertafiliado-staging; alteração de esquema confirmada via PRAGMA.
- [x] Criar tela owner-only para guardar bot com token oculto, cadastrar e verificar ID/username do canal e desabilitar destino; 1 teste de fluxo simulado.
- [ ] Validar bot e destino Telegram de teste autorizados.
- [ ] Criar templates, preview final e histórico completo de tentativas.
- [ ] Projetar fila/scheduler, rate limit, deduplicação/idempotência, tratamento de timeout ambíguo, retry e kill switch; nunca repetir envio ambíguo automaticamente.
- [ ] Conectar envio real somente após validação do canal, revisão e autorização.

### Fase 4 — Produto e interface
- [x] Gerar interface React/TypeScript/Tailwind local com build reproduzível e sem Babel no navegador.
- [x] Criar modo de prévia separado da API e modo conectado com login Google configurável, organizações, campanhas, convites, regras e fila de revisão.
- [x] Adicionar navegação mobile acessível com estados aria e teste de interação do menu.
- [ ] Testar layout visual em navegador desktop e mobile; Chromium local não iniciou e o navegador isolado não alcançou o servidor local (`ERR_CONNECTION_REFUSED`). Testes jsdom não substituem QA visual.
- [ ] Completar onboarding, verificação das conexões de marketplace, ofertas, logs e estados de erro/vazio.
- [ ] Executar E2E completo de criação, aprovação, envio simulado e pausa de campanha.

### Fase 5 — IA
- [ ] Criar gateway LLM e perfis de modelo por organização.
- [ ] Adicionar BYOK, endpoints compatíveis e Ollama com segredos no servidor.
- [ ] Criar prompts por nicho com saída estruturada e validação de fatos comerciais.
- [ ] Adicionar limites de custo, avaliações e fallback sem IA.
- [ ] Avaliar RAG documental opcional com isolamento e citações.

### Fase 6 — Operação e lançamento
- [ ] Completar observabilidade, alertas, retenção e backup/restore testado.
- [ ] Fazer threat model, revisão de LGPD, testes de carga e checklist operacional.
- [ ] Fazer piloto com canal Telegram autorizado e dados comerciais reais, sem credenciais fictícias.
- [ ] Corrigir o que surgir no piloto e repetir testes.
- [ ] Publicar após gates de segurança, credenciais, domínio, proteção de branch e aprovação explícita já concedida pelo proprietário, respeitando as restrições de AGENTS.md.

## Estado da entrega remota

- [x] Pull request de implementação aberto como draft: https://github.com/revoldeloud/ofertafiliado/pull/1.
- [x] O D1 `ofertafiliado-staging` existe e contém as migrações 0001–0005. O Worker remoto `central-afiliados-api` permanece legado e está ligado ao D1 `central-afiliados-prod`; o backend modular deste PR não foi implantado. A produção não foi alterada por este trabalho.
- [x] A versão pública segue como prévia e os módulos protegidos não foram ligados ao fluxo público.
- [x] Corrigir espera assíncrona no teste de destino Telegram e confirmar CI verde: commit `dac66aa9d29c48db83de7db19d3d695993d81619`, workflow 226.
- [ ] Converter o PR em pronto para revisão após conferir CI e checklist.
- [ ] Deploy público segue bloqueado até configuração e validação de identidade, chaves, domínio e conectores autorizados.

## Evidências recentes

- CI concluído com sucesso no commit `dac66aa9d29c48db83de7db19d3d695993d81619` (workflow 226) e novamente após atualizar as correções documentais no commit `adff501698d04069ba5c9ee5674956f1b71546c0` (workflow 234). Localmente: 54 testes de API e 14 de frontend passaram; lint, typecheck da interface conectada, build e auditorias passaram.
- `npm audit --omit=dev --audit-level=high` encontrou zero vulnerabilidades de produção nas dependências de API e frontend.
- Migrações 0001–0005 confirmadas em staging; migrações de produção não foram executadas.
- Worker temporário de integração foi apagado após testes; novo teste HTTP público falhou pela política de rede e não há validação pública dos endpoints novos.
- O Worker remoto ativo `central-afiliados-api` está associado ao D1 `central-afiliados-prod`; o D1 de staging existe, mas não há Worker novo implantado nele. O teste HTTP público do ambiente de trabalho para workers.dev foi bloqueado (403). Nenhum token real de OAuth, marketplace ou Telegram foi fornecido/configurado. Nenhuma integração externa foi validada com conta real.
