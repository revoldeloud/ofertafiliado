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
O repositório de conexões aceita credenciais apenas no servidor, cifra antes de persistir e devolve somente metadados. Apenas proprietários alteram conexões, com checagem de papel também na gravação e auditoria transacional. O estado inicial é `not_verified`; desconectar remove a credencial armazenada, mas não garante revogação no provedor. Não existe endpoint nem integração ativa, e ainda faltam testes D1, cofre de chaves e rotação operacional.
