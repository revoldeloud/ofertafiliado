# AGENTS.md — Contrato de trabalho para agentes de desenvolvimento

## Missão
Construir uma plataforma multiusuário de automação de marketing de afiliados com descoberta de ofertas, curadoria, geração de conteúdo e distribuição **somente em canais autorizados**. Priorizar integridade, segurança e operação real acima de demonstrações visuais.

## Fonte de verdade
Ler, nesta ordem: `README.md`, `docs/PRODUCT.md`, `ARCHITECTURE.md`, `docs/RAG.md`, `task.md`, `docs/SECURITY.md`, `docs/DECISIONS.md`. Registrar mudanças relevantes no ADR e atualizar o task board.

## Regras inegociáveis
- Não declarar integração funcional sem teste real autorizado. Não fabricar preços, comissões, links ou métricas.
- Por solicitação explícita do proprietário em 19/11/2026, permitir adaptador externo Evolution API com consentimento por instância/grupo e riscos não oficiais documentados. Não contornar limitações dos provedores; não presumir elegibilidade nem entrega real sem teste autorizado.
- Não coletar senhas nem códigos de login do usuário em formulários próprios. OAuth e fluxos de autenticação autorizados quando disponíveis.
- Chaves e tokens apenas no servidor, criptografados em repouso, com rotação e mascaramento em logs.
- Publicar apenas em destinos autorizados, com rate limit, opt-out, deduplicação, trilha de auditoria e desligamento imediato.
- Dados de marketplaces têm origem, timestamp e validade; nunca usar IA para inventar atributos comerciais.
- Nenhum endpoint de publicação ou configuração de credenciais exposto sem autenticação e autorização em produção.
- Nunca fazer deploy nem alterar infraestrutura ou repositórios remotos sem aprovação do usuário.

## Processo por tarefa
1. Ler contratos de dados, restrições e dependências.
2. Criar ou atualizar testes (unitários, integração com mocks, e2e quando apropriado).
3. Implementar em mudanças pequenas; documentar decisões e migrações.
4. Executar lint, typecheck, testes e auditoria de segredos.
5. Atualizar `task.md` com evidência verificável e limites conhecidos.

## Critérios de pronto
Código revisável, testes passando, documentação atualizada, telemetria e erros tratados, sem credenciais no Git. Distinguir `planejado`, `implementado localmente`, `testado em sandbox` e `validado em produção`.

## Organização de agentes
- Arquitetura: contratos, ADRs, migrações.
- Backend: APIs, workers, conectores e testes.
- Frontend: UX acessível, mobile-first, estados vazios e falhas.
- Segurança: threat modeling, OAuth, isolamento de tenants e conformidade.
- QA: integração, e2e, cenários de falha e testes de regressão.
Um agente não deve modificar arquivos de outra frente sem alinhamento documentado.

