# task.md — Plano de execução rastreável

Legenda: `[ ]` pendente, `[x]` concluído; nenhuma tarefa é considerada concluída sem evidência.

## Fase 0 — Fundação
- [x] Inventariar MVP local existente (`api/main.py`, README e requirements).
- [x] Criar documentação inicial: AGENTS, ARCHITECTURE, RAG, PRODUCT, SECURITY, DECISIONS e tarefas.
- [x] Nome do projeto: Ofertafiliado (nome do repositório e marca atual da interface).
- [x] Direção visual inicial documentada pela interface existente: fundo grafite, verde-lima e identidade tipográfica simples; ainda sujeita a revisão de produto.
- [ ] Definir e validar domínio próprio de produção.
- [x] Usar o repositório GitHub escolhido e autorizado pelo proprietário (`revoldeloud/ofertafiliado`); repositório novo tornou-se desnecessário.
- [x] Definir CI para lint de sintaxe, typecheck, build e testes; documentar política de branch/PR e separação preview/staging/produção. A proteção de branch no servidor ainda depende de permissão administrativa.

## Fase 1 — Segurança e persistência (bloqueia produção)
- [x] Criar estrutura backend modular com migrations versionadas no D1 isolado de staging; Cloudflare D1 foi escolhido para homologação no lugar de PostgreSQL e a alternativa está documentada.
- [x] Implementar verificação de identidade Google, sessões revogáveis, organizações, convites e RBAC; validar assinatura/login Google real ainda pendente.
- [x] Usar repositórios D1 e transações/batch para campanhas e conexões no caminho modular; API FastAPI com JSON permanece somente protótipo legado.
- [x] Cofre AES-256-GCM integrado ao armazenamento de conexões e rotação, testado localmente e no runtime Worker/D1 com chaves fictícias.
- [x] Testes de isolamento multi-tenant, autorização, CSRF/origem, rollback e corrida de revogação; 49 testes de API passaram.
- [ ] Provisionar o primeiro owner, validar OAuth real e configurar/rotacionar secrets permanentes em staging antes de uso público.

## Fase 2 — Integrações e descoberta
- [ ] Validar API Shopee com credenciais autorizadas e contrato atual.
- [x] Pesquisar a capacidade anunciada pela Shopee em fonte oficial e registrar a evidência/limitação do contrato técnico protegido por acesso no painel; conferir `docs/INTEGRATIONS.md`.
- [ ] Implementar adaptador Shopee, normalização, paginação e erros.
- [x] Verificar em documentação oficial OAuth 2.0 do Mercado Livre e separar autorização de APIs de marketplace da geração de link afiliado; registrar evidências em `docs/INTEGRATIONS.md`.
- [ ] Confirmar com a conta/programa se há endpoint de afiliados autorizado para este produto e validar escopos/termos antes de gerar links.
- [ ] Implementar busca e links somente onde oficialmente suportados.
- [x] Criar regras por nicho, palavras-chave, filtros e deduplicação; CRUD persiste no D1 e está conectado à interface. Busca de ofertas reais continua pendente.
- [x] Criado núcleo provider-neutral para validar/normalizar oferta, preservar preço desconhecido, aceitar link somente quando marcado verificado, filtrar nicho textual/marketplace/preço e deduplicar por origem+ID; 5 testes locais. Persistência de regras, API oficial e paginação continuam pendentes.
- [x] Criada migração D1 e API autenticada de regras de busca por organização, com autorização owner/operator, validação e auditoria; migração aplicada apenas em `ofertafiliado-staging`, 2 testes HTTP locais de isolamento e permissões.
- [x] Integrado formulário e lista de regras no frontend conectado, com faixa de preço, palavras-chave, pausar e excluir; teste da interface cobre criação estruturada.
- [ ] Validar CRUD das regras pelo Worker ligado ao D1 de staging. A tentativa de chamar o Worker temporário foi bloqueada pela política de rede para `workers.dev`; Worker removido automaticamente, migração D1 confirmada e handler coberto localmente.

## Fase 3 — Distribuição
- [ ] Conectar Telegram Bot e validar permissões de destinos.
- [x] Criado adaptador isolado da Bot API oficial para conferir identidade e permissão do bot no destino, publicar mensagem com limite e classificar erros/429; 5 testes usam respostas simuladas e nenhum token real.
- [ ] Exercitar o adaptador com bot e destino autorizados; integrar aprovação, deduplicação/auditoria e proteger contra retentativa após timeout ambíguo.
- [ ] Criar templates, prévia, aprovação e histórico.
- [x] API experimental cria publicação pendente somente com campanha não pausada, destino Telegram ativo/verificado e link afiliado verificado; guarda prévia imutável, aprova/cancela com auditoria e bloqueia duplicata por campanha/destino/oferta (3 testes locais).
- [x] Interface lista jobs, mostra snapshot de mensagem e oferece aprovar/cancelar somente a usuários owner/operator; 1 teste verifica prévia e aprovação.
- [ ] Conectar envio apenas após piloto e autorização de destino; ainda sem histórico de tentativas ou envio real.
- [ ] Implementar scheduler, worker, retry, rate limit, idempotência e kill switch.
- [ ] Worker ainda não envia nada: falta fila/scheduler, política de retry seguro, histórico de tentativas, rate limits e kill switch.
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
- [x] Corrigido o estado acessível do menu (aria-controls/expanded e rótulos) e cobertos abrir, navegar e fechar em testes de interação. A validação visual em viewport real continua pendente porque o Chromium local não inicia neste ambiente.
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

## Repositório GitHub — camada HTTP local, 2026-11-13
- [x] Criado adaptador HTTP para listar, criar, editar, pausar e voltar campanha a rascunho com origem validada, limite de corpo e autenticação injetada obrigatória; sem cabeçalho de identidade confiável por padrão.
- [x] Adicionados testes HTTP locais para isolamento, recusa de requisições inválidas e falha fechada, além de workflow de verificações e `.gitignore` para arquivos locais sensíveis.
- [ ] Implementar o provedor de identidade e provisionamento, migrar esquema com segurança e testar no runtime D1 em ambiente isolado; integrar e publicar somente depois dos controles obrigatórios.

## Identidade federada — implementação experimental, 2026-11-13
- [x] Implementada verificação de token Google e sessão opaca revogável com hash em repouso; identidade precisa de vínculo explícito e não há cadastro automático.
- [x] Criados teste local do ciclo de login/sessão e migração versionada para identidades e sessões, ainda não aplicada.
- [ ] Configurar cliente OAuth e origens autorizadas no Google, construir fluxo seguro de provisionamento e login na interface, validar ponta a ponta em D1 isolado e revisar proteção de abuso antes de publicar.

## Interface conectada — implementação local, 2026-11-13
- [x] Criada interface condicionada à configuração para login Google, seleção de organização e criação, edição e pausa de campanhas; os botões refletem o papel de acesso.
- [x] Proxy de API preserva sessão e origem; sem configuração, mantém prévia. Testes com serviços simulados cobrem acesso, permissões e falhas, além dos testes existentes da API.
- [ ] Configurar credenciais OAuth e provisionamento seguro e testar o login real, D1 isolado, interface móvel e ponta a ponta antes de ativar publicamente.
- [x] Criado D1 isolado `ofertafiliado-staging`; aplicado retrato do esquema e migração de identidade, sem dados de produção. Verificado via SQL com registros fictícios que a inserção da campanha e a auditoria condicional foram executadas.
- [ ] Testar transações pela API `DB.batch` de Worker, autenticação real e fluxo de interface neste ambiente; o teste SQL não equivale a teste ponta a ponta.

## Continuação ordenada — validação D1 e proteção de credenciais
- [x] Testado em Worker com D1 de homologação: criação, pausa, retorno a rascunho, três eventos de auditoria, recusa entre organizações e rollback em falha. O endereço público do Worker temporário de teste foi desativado após o teste; os dados eram fictícios.
- [x] Implementada biblioteca local de criptografia autenticada AES-256-GCM, com IV aleatório, vínculo ao espaço/conexão/provedor, identificador de chave e rotação; testes locais verificam adulteração e isolamento.
- [ ] Integrar o cofre ao armazenamento de conexões, configurar as chaves por gerenciador seguro, implementar revogação e rotação operacional; não enviar chaves ou credenciais ao navegador.
- [ ] Validar a proteção no runtime Worker/D1 e revisar gestão de chaves antes de usar credenciais reais.
- [x] Criado repositório local de conexões: somente proprietários podem salvar ou desconectar, credenciais são cifradas antes de persistir, retornos contêm apenas metadados e alterações são auditadas. Testes locais cobrem isolamento, revogação concorrente e remoção da credencial local.
- [x] Implementada API local autenticada por sessão para listar/criar/desconectar conexões e rotacionar credenciais; alterações exigem mesma origem e papel `owner`; responses não contêm segredos.
- [x] Implementada rotação em lote por organização, com chave ativa/anterior fornecidas pelo ambiente, atualização condicional ao vínculo de owner e auditoria por registro. Testes cobrem recriptografia, isolamento, origem, ausência de secrets e metadados sem credenciais.
- [x] Validar endpoints de conexões e rotação pelo runtime de Worker ligado ao D1 isolado, com identidade/chaves fictícias; o Worker de teste foi removido e confirmada a limpeza de usuários e organizações de teste. A versão pública não foi alterada.
- [ ] Configurar secrets permanentes somente no Worker de homologação e validar seu ciclo de vida; nunca transferir chave ao navegador.
- [ ] Documentar e validar revogação no provedor; desconectar localmente apenas remove a cópia local.

## Provisionamento controlado — implementação local, 2026-11-13
- [x] Migração `0002_identity_invitations.sql`: convites de uso único expiram em 7 dias; banco guarda hashes de token e e-mail, somente papéis operator/viewer.
- [x] Implementado endpoint autenticado de convite para owners, resgate junto a Google ID token com e-mail verificado, e vínculo federado por emissor + `sub`; usuários legados não são ligados apenas por e-mail.
- [x] Incluídos controles de convite na interface, tratamento de erros e testes locais para permissões, origem, expiração, e-mail divergente/não verificado, consumo único e vínculo existente.
- [x] Aplicada a migração 0002 somente no D1 de staging; esquema e índice conferidos. Nenhuma alteração no D1 de produção.
- [x] Validado no runtime Worker/D1 de staging: criação de convite, recusa por e-mail divergente, resgate com identidade Google simulada, emissão de sessão, associação issuer+sub, papel operator e auditoria.
- [x] Worker temporário removido após o teste; dados fictícios e usuários órfãos de execuções de teste foram limpos e a contagem final de usuários `invite_*` ficou em zero.
- [ ] Provisionar a primeira conta owner por procedimento administrativo seguro e configurar OAuth real antes de habilitar login.

## Adaptador de publicação Telegram — 2026-11-13
- [x] Implementado cliente server-side isolado para Bot API: valida entrada, consulta bot/destino/permissões, exige `can_post_messages` em canal, envia texto com limite e trata `retry_after` sem expor detalhes do provedor. Testes simulados não equivalem a teste real de permissões.
- [ ] Não ligar o adaptador a uma rota de publicação até existir autorização por tenant/destino, aprovação humana, deduplicação/auditoria e credencial segura. O método remoto não oferece chave de idempotência; timeout ambíguo não pode ser repetido automaticamente.
- [ ] Validar em canal/grupo de teste que o proprietário controla antes de habilitar qualquer publicação real.
