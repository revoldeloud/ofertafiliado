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

## ADR — 2026-11-13 — Interface HTTP de campanhas fechada por padrão
O adaptador HTTP de campanhas é isolado e depende de um autenticador fornecido pelo ambiente que valide a identidade. Sem autenticador, origem HTTPS explícita ou banco, retorna indisponível. Mutações exigem origem igual à configurada; os corpos JSON têm limite de 8 KiB. O módulo não foi conectado ao Worker público: é necessário implementar identidade federada, provisionamento, política de acesso, testes no runtime D1 e revisão de segurança antes de integrar a interface ou publicar.

## ADR — 2026-11-13 — Identidade federada e sessões (implementação experimental)
O fluxo experimental verifica tokens Google com biblioteca JOSE, assinatura, emissor, público e expiração. O vínculo de identidade usa emissor e `sub`, nunca apenas e-mail; novas contas não são criadas automaticamente. A sessão opaca usa cookie `__Host-`, `Secure`, `HttpOnly`, `SameSite=Strict` e apenas seu hash é persistido. A migração não foi aplicada e o Worker não foi publicado. São necessários cliente OAuth, fluxo seguro de provisionamento, proteção operacional, testes com D1 e login real antes de uso.

## ADR — 2026-11-13 — Interface condicionada à configuração
A interface conectada é apresentada apenas quando o Worker tem `ENABLE_API=true`, uma conexão de serviço `API` e `PUBLIC_GOOGLE_CLIENT_ID`. Caso contrário, serve a prévia. Login usa Google Identity Services, com token validado no servidor e sessão em cookie; o navegador não recebe senhas. Campanhas acessam a API no mesmo domínio e respeitam o papel do usuário. Essa integração foi testada com simulações locais e não está habilitada na versão pública; exige configurar OAuth, provisionamento de usuários e validar D1 e fluxo real.

## Homologação D1 — 2026-11-13
Foi criado o banco separado `ofertafiliado-staging`, inicializado com o retrato do esquema e a migração `0001_federated_identity.sql`. Um teste SQL com registros fictícios verificou a inserção de campanha e a auditoria condicional. Nenhuma migração foi aplicada no banco de produção. A validação pela ligação D1 de um Worker e o login com provedor real continuam pendentes.

## ADR — 2026-11-13 — Cofre de credenciais experimental
O componente local usa AES-256-GCM e IV aleatório de 96 bits; os dados autenticados vinculam o registro à organização, conexão, provedor e versão da chave. As chaves são fornecidas externamente e jamais persistidas pelo componente. A rotação descriptografa com a chave anterior e cifra com a nova. O componente ainda não é um cofre operacional: faltam armazenamento autorizado, gestão de ciclo de vida das chaves e testes no runtime antes de processar credenciais reais.

## Teste Worker/D1 — 2026-11-13
Um Worker temporário com ligação ao D1 isolado executou criação de campanha, pausa, retomada, auditoria, rejeição de acesso e rollback; todas as verificações retornaram sucesso. O endereço público do Worker de teste foi desativado em seguida. O teste usa somente dados fictícios e não valida login Google ou integrações externas.

## ADR — 2026-11-13 — Persistência experimental de conexões
Na decisão inicial, o repositório aceitava credenciais apenas no servidor, cifrava antes de persistir e devolvia somente metadados. Apenas proprietários alteravam conexões, com auditoria transacional. O estado inicial era `not_verified`; desconectar removia a credencial local sem revogação no provedor. A API e rotação operacional foram acrescentadas na decisão seguinte, mas seguem pendentes de validação no Worker/D1.

## ADR — 2026-11-13 — API de conexões e rotação controlada
O Worker modular agora fornece listar/criar/desconectar/rotacionar conexões sob sessão verificada, origem HTTPS explícita e autorização por organização; somente owners escrevem. O segredo ativo e o anterior vêm de bindings secretos do Worker. A rotação revalida os registros e atualiza cada credencial com condição de owner, registrando auditoria por item; conflitos ficam contáveis para nova execução. Os testes locais passaram. O teste runtime D1 está registrado abaixo; secrets permanentes não foram configurados, o Worker principal não recebeu estas rotas e a autenticação Google não foi exercitada. A desconexão continua sem revogar tokens no provedor.

### Validação isolada
Worker temporário ligado somente a `ofertafiliado-staging` executou criar/listar conexão, negar outro tenant, rodar a chave ativa, auditar a rotação e desconectar. As chaves e identidades foram geradas para teste; o Worker foi apagado, e uma consulta posterior confirmou zero usuários e organizações de teste. Isso valida o handler no runtime real com D1, não a autenticação Google nem os secrets permanentes.

## ADR — 2026-11-13 — Provisionamento por convite verificado
Owners emitem códigos de convite aleatórios, com validade de sete dias e papéis limitados a `operator`/`viewer`; somente hash do código e do e-mail ficam no D1. O resgate exige um Google ID token validado no servidor com `email_verified=true`, e a conta federada é criada sob o par issuer+subject dentro da transação de consumo do convite. Não há autoassociação de contas legadas pelo e-mail. O token é mostrado uma vez ao owner para compartilhar fora do produto; não há integração de e-mail. A migração `0002` foi aplicada e inspecionada em staging; testes locais passaram. Runtime D1 e configuração real do Google ainda pendentes. A primeira conta owner exige provisionamento administrativo fora do fluxo.

### Validação de runtime
Worker temporário ligado apenas ao D1 de staging criou convite, negou resgate com e-mail divergente, aceitou identidade de teste verificada, criou sessão, vinculou issuer+subject, criou membership `operator` e auditoria. Usuários, sessão, identidades, convites e organização de teste foram removidos; uma consulta confirmou zero contas `invite_*` restantes. O Worker foi desativado e apagado. O teste não validou assinatura Google com chaves remotas nem credenciais OAuth reais.

## ADR — 2026-11-13 — Adaptador Telegram isolado
Foi criado cliente server-side para Bot API oficial que confere identidade do bot, chat e permissão de postagem antes de enviar; em canal exige `can_post_messages`. Erros não propagam descrição potencialmente sensível do provedor e o limite `retry_after` é preservado com teto. O adaptador não está roteado pelo Worker, não acessa tokens em D1 e não substitui autorização do tenant, aprovação humana, auditoria ou deduplicação. Como `sendMessage` não aceita chave de idempotência, timeout ambíguo não pode ser repetido automaticamente. Apenas testes simulados passaram; piloto real aguarda bot e destino autorizados.

## ADR — 2026-11-13 — Homologação Cloudflare
Seguindo a escolha do proprietário, a homologação deste repositório usa Workers, D1 e frontend estático. O D1 `ofertafiliado-staging` é separado do banco de produção. O código modular está em PR, mas ainda não foi implantado. O Worker remoto `central-afiliados-api` segue legado e continua ligado ao D1 de produção; não o reutilizar para esta API. A arquitetura PostgreSQL/Redis permanece proposta para avaliar novamente se limites de Workers/D1 ou requisitos da fila justificarem migração; não há compromisso de compatibilidade entre esquemas.

## ADR — 2026-11-13 — Destinos Telegram vinculados à conexão verificada
Um destino só pode ser habilitado após o owner escolher uma conexão Telegram existente e a Bot API confirmar bot, chat e permissão de postagem. O D1 guarda o vínculo entre destino e conexão, sem copiar o token. Desconectar a conexão apaga o token local, desabilita destinos associados e grava auditoria. Criação e aprovação de jobs exigem destino habilitado e conexão verificada/ativa; não há envio até existir fila e uma rota de publicação com controles próprios. Migração `0005_destination_connections.sql` foi aplicada somente em staging. Testes usam respostas simuladas; o piloto real continua pendente.
