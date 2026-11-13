# Matriz de integrações e evidências

Estado pesquisado em 13/11/2026. Pesquisa documental não substitui validação com conta de afiliado, credenciais aprovadas ou chamadas em sandbox.

| Provedor | Evidência oficial localizada | Decisão técnica | Pendência |
|---|---|---|---|
| Shopee Afiliados | [A Shopee descreve acesso à API de afiliados para listas de ofertas Shopee/marcas/produtos, links curtos e relatórios de conversão/validados](https://help.shopee.sg/portal/10/article/191702-API-Access). A ajuda brasileira também descreve links gerados pelo portal e Sub IDs: [Central de Ajuda](https://help.shopee.com.br/portal/10/article/128461-Como-gerar-links-de-produtos-ou-lojas). | Implementar somente após validar contrato GraphQL, assinatura, limites, paginação, campos e elegibilidade no painel oficial da conta. Não usar scraping nem documentação de terceiros como contrato. | Acesso à Open API, credenciais autorizadas e teste real. |
| Mercado Livre Afiliados | O [portal oficial do programa](https://www.mercadolivre.com.br/l/visite-o-portal-de-afiliados) descreve geração de links pela Central de Afiliados. A documentação de desenvolvimento descreve OAuth 2.0 e tokens para APIs do marketplace: [Autenticação e autorização](https://developers.mercadolivre.com.br/autenticacao-e-autorizacao). | Separar API de catálogo de recursos de afiliado. OAuth ou acesso ao catálogo não comprovam permissão para gerar links com comissão. Não automatizar o painel nem forjar parâmetros de afiliado. | Confirmar com a conta/programa se existe endpoint afiliado autorizado para este produto e quais escopos/termos se aplicam. |
| Telegram Bot API | [Bot API oficial](https://core.telegram.org/bots/api): métodos de chat/membership e sendMessage. | Adaptador isolado verifica o bot e permissão do destino; só canais exigem `can_post_messages`. O envio deve ser autorizado por tenant, aprovado e auditado por uma camada superior. | Bot e destino controlados para piloto real; implementar aprovação, deduplicação e estado de publicação antes de conectar rotas. |
| WhatsApp | Nenhuma elegibilidade de publicação em grupos foi confirmada nesta pesquisa. | Não prometer publicação em grupos, pareamento por QR Code ou automação por sessão Web. Limitar futura investigação ao onboarding oficial do WhatsApp Business. | Verificar produto oficial disponível para o caso de uso e elegibilidade da conta antes de implementar. |

## Critérios de integração

- Registrar versão/data do contrato, scopes, limites e ambiente usado em cada teste real.
- Segredos entram somente em bindings seguros; nunca em navegador, exemplos, logs ou commits.
- Falhas de autorização, rate limit e indisponibilidade devem ter códigos próprios e não vazar corpo bruto do provedor.
- Dados comerciais exibem origem e horário. Link de afiliado sem confirmação oficial fica marcado como indisponível, nunca inventado.
