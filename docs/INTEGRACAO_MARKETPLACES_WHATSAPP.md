# Integração Shopee + Mercado Livre + WhatsApp — execução

Status: planejamento técnico; nenhuma integração nova validada ou publicada por este documento.

## Base e fontes
- Preservar autenticação Cloudflare Access, RBAC, D1, cofre de credenciais, fila e UI React do OfertaFiliado.
- Referência Shopee: https://github.com/thallyson03/Shoppe (GraphQL productOfferV2, assinatura, filtros, deduplicação, Evolution API).
- Referência adicional Shopee: https://github.com/vinniciusnascimento/bot-achadinhos (consulta keyword/page/limit); corrigir paginação e tratamento de erros.
- Referência Mercado Livre: https://github.com/zHobbit/promolinks-ofertas-whatsapp (busca por categorias e ofertas; validar permissões de API e fluxo de afiliado, sem depender de cookies frágeis em produção).
- Evolution API: https://github.com/evolution-foundation/evolution-api (WhatsApp Web não oficial, risco de bloqueio; serviço persistente fora de Workers).
- Conferir licenças dos arquivos antes de reutilização, registrar atribuições e não copiar segredos.

## Entregas e critérios de aceite
1. Auditar adapters, schema, cron e UI atuais; executar npm run verify em ambiente com dependências.
2. Adaptador Shopee com consulta assinada, paginação estável, limites, classificação explícita dos erros 10000/10020/10035, validação de campos, links oficiais e testes simulados. Não tratar priceMax como preço antigo.
3. Adaptador Mercado Livre: OAuth/renovação segura, descoberta por categorias/nichos, preço anterior comprovado e links afiliados somente por mecanismo autorizado e testado; sem cookies pessoais no código.
4. Persistência de ofertas por organização e fonte, deduplicação atômica, observações de preço, cursor de descoberta, filas idempotentes e logs.
5. Serviço WhatsApp Evolution API externo: cadastro de instância, QR, verificação de grupo autorizado, throttling, confirmação de entrega, reconexão, pausa global e não reenvio cego.
6. Interface mobile-first para credenciais, fontes, grupos, filtros, modelos, aprovação, agendamento e histórico. Nenhum botão fictício.
7. Testes unitários, integração, E2E, falhas de rede, segurança multi-tenant e dry-run sem envios reais; depois piloto explícito com destino controlado.
8. Deploy somente após checklist verde; Cloudflare Workers/D1 continuam hospedando app/API; runtime persistente de WhatsApp requer host separado.

## Bloqueios de produção
- Credenciais aprovadas Shopee/Mercado Livre e permissões de afiliados.
- Hospedagem persistente para Evolution API, QR autorizado e grupo de teste.
- Homologação real dos endpoints, links e entregas, sem assumir disponibilidade por testes simulados.

## Segurança
Nunca gravar tokens no Git, logs ou mensagens. Rotação e revogação de credenciais; limite de requisições; consentimento para grupos; opção de pausa; proteção contra spam. Não marcar tarefas como concluídas sem evidências.
