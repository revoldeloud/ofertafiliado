# Matriz de integrações e evidências

Pesquisa documental em 13/11/2026. Evidência documental não substitui validação de conta, credenciais aprovadas, sandbox ou produção.

| Provedor | Evidência oficial localizada | Decisão técnica | Pendência |
|---|---|---|---|
| Shopee Afiliados | [A Shopee descreve acesso à API de afiliados para listas de ofertas Shopee/marcas/produtos, links curtos e relatórios de conversão/validados](https://help.shopee.sg/portal/10/article/191702-API-Access). A ajuda brasileira descreve links gerados pelo portal e Sub IDs: [Central de Ajuda](https://help.shopee.com.br/portal/10/article/128461-Como-gerar-links-de-produtos-ou-lojas). | Implementar somente após validar contrato GraphQL, assinatura, limites, paginação, campos e elegibilidade no painel oficial da conta. Não usar scraping nem documentação de terceiros como contrato. | Acesso à Open API, credenciais autorizadas e teste real. |
| Mercado Livre Afiliados | O [portal oficial do programa](https://www.mercadolivre.com.br/l/visite-o-portal-de-afiliados) descreve geração de links pela Central de Afiliados. A documentação de desenvolvimento descreve OAuth 2.0 e tokens para APIs do marketplace: [Autenticação e autorização](https://developers.mercadolivre.com.br/autenticacao-e-autorizacao). | Separar API de catálogo dos recursos de afiliado. OAuth ou acesso ao catálogo não comprovam permissão para gerar links com comissão. Não automatizar o painel nem forjar parâmetros de afiliado. | Confirmar com a conta/programa se existe endpoint afiliado autorizado para este produto e quais escopos/termos se aplicam. |
| Telegram Bot API | [Bot API oficial](https://core.telegram.org/bots/api): métodos de chat/membership e sendMessage. | Adaptador isolado verifica o bot e a permissão do destino; só canais exigem can_post_messages. O envio deve ser autorizado por tenant, aprovado e auditado por camada superior. | Bot e destino controlados para piloto real; implementar fila, política de repetição segura e histórico antes de conectar rotas. |
| WhatsApp Business Platform | A [documentação oficial da Meta](https://developers.facebook.com/documentation/business-messaging/whatsapp/overview) lista Groups API como recurso de grupos na plataforma. Os guias específicos de início e elegibilidade existem no índice oficial, mas as páginas retornaram HTTP 429 nesta consulta. | Há um recurso oficial de grupos; isso não prova elegibilidade para esta conta, disponibilidade regional, aprovação de app ou adequação a distribuição promocional. Exigir Cloud API e autorização explícita dos participantes. Não automatizar WhatsApp Web, QR Code ou sessão não oficial. | Reconsultar os requisitos específicos de elegibilidade, limites, políticas de marketing, custos e disponibilidade para o Brasil; obter conta e app elegíveis antes de projetar ou testar o conector. |

## Critérios de integração

- Registrar versão/data do contrato, escopos, limites e ambiente usado em cada teste real.
- Segredos entram somente em bindings seguros; nunca em navegador, exemplos, logs ou commits.
- Falhas de autorização, rate limit e indisponibilidade devem ter códigos próprios e não vazar corpo bruto do provedor.
- Dados comerciais exibem origem e horário. Link de afiliado sem confirmação oficial fica marcado como indisponível, nunca inventado.
- Não declarar integração funcional sem teste real autorizado.
