# Vitrine pública: busca, títulos e mídia — 24/11/2026

# Busca por relevância — 24/11/2026

- [x] PR #43: busca D1 filtra antes do limite e prioriza títulos que começam pelo termo; verificação do workflow #153 passou.
- [x] Merge na main e deploy de produção #155 concluídos.
- [x] Busca ao vivo por “notebook” mostrou três notebooks completos primeiro, seguidos por acessórios.
- Limite preservado: só ofertas enviadas aos grupos nas últimas 24 horas aparecem para proteger o usuário de preços antigos.

- [x] PR #39 — correção da busca GET e corte de títulos; CI aprovado e merge na main (`0dd67fa57e909ba459392b2cc413801291c7d628`).
- [x] PR #40 — editor de conteúdo e mídia por produto, galeria horizontal com miniaturas, vídeo YouTube com CSP, validação de URLs por marketplace e migração D1. CI #149 aprovado; merge `98864646cb8439ccfcd3d7c38fe44081a0315777`.
- [x] Produção — migração `gallery_json` confirmada no D1 `central-afiliados-prod`; API e worker público publicados em 24/11 às 18:55 UTC (15:55 Brasília).
- [x] Busca ao vivo — pesquisa por “SSD” na vitrine retornou produtos; cards mostraram imagem e título encurtado.
- [x] PR #41 — altura fixa de duas linhas com reticências para títulos dos cards; CI #151 aprovado, merge `dc6ec0bb68c105e0b8363525de5319c8c26aca2c`; API publicada às 19:01 UTC (16:01 Brasília).
- [x] Verificação visual em produção após o deploy: títulos longos aparecem em exatamente duas linhas, com reticências; busca `SSD` mantém o termo na URL e carrega resultados.
- Limites atuais: APIs de Shopee, Mercado Livre e AliExpress usadas aqui retornam só a imagem principal. Para mais fotos, o proprietário informa URLs oficiais do mesmo anúncio no editor. O vídeo é um link YouTube informado pelo proprietário. A vitrine não raspa páginas nem inventa mídia.

# Revisão vigente — 23/11/2026 (Brasília)

## Fechamento do fluxo do radar — 23/11/2026

- [x] PR #29 — encaminhar eventos do radar para a fila de aprovação, com seleção de campanha ativa do mesmo marketplace e destino; sem publicação direta nem aprovação automática. Merge: `74ac14403bbbca319efc3f685a3e2fee183f0846`.
- [x] PR #30 — validar idade do evento, campanha/destino e preço persistido antes de enfileirar. Merge: `05cb588a1ee709eb823446174f0f6fc125eea247`.
- [x] PR #31 — reconsultar o provedor ao encaminhar: Shopee por ID do item; Mercado Livre por título, exigindo o mesmo ID; bloquear preço divergente, item ausente ou não confirmado. Mantém aprovação humana e validações da fila.
- [x] CI e publicação de produção do PR #31 concluídos com sucesso no workflow `45288227187`: migrações rastreadas, API Worker e frontend Worker publicados em `main` (commit `6bf9ced279e91f8b702c90868fc0fee1251552a3`).

## Pendências atuais

Estas são as verificações ainda abertas; as listas históricas mais abaixo são registro e não reabrem itens já fechados nesta seção.

- [ ] **Homologação Shopee + Telegram:** executar busca recorrente e envio controlado usando a conta e um destino autorizados; registrar evidência sanitizada. A resposta aceita do provedor não comprova leitura.
- [ ] **Homologação WhatsApp:** parear sessão real, testar reconexão/listagem e envio em grupo autorizado. O pareamento exige ação do proprietário no aparelho; Baileys é uma integração não oficial. Recibo de entrega/leitura continua sem suporte confirmado.
- [ ] **Homologação Mercado Livre:** completar OAuth com app/scopes reais, verificar busca e confirmar fluxo oficialmente suportado de link de afiliado antes de habilitar publicação.
- [ ] **Métricas atribuíveis:** verificar disponibilidade de relatórios oficiais e implementar separação entre clique próprio, conversão pendente e comissão confirmada; não inferir comissão.
- [ ] **Operação e conformidade:** concluir QA em celular real, restauração de backup, carga, exportação/exclusão LGPD e revisão formal de segurança antes de declarar o produto integralmente pronto.

## Formato das mensagens de oferta — 23/11/2026

- [x] L/S — Mensagem no formato solicitado: título, preço “De” somente quando histórico comprova um valor maior, “💥Por”, e “📦 Compre aqui”. Removidos “OFERTA IMPERDÍVEL” e a linha de desconto.
- [x] L/S — Compartilhamento manual e modelo salvo atualizados; `#publicidade` preservado. Código de cupom é condicional.
- [x] S — 147 testes backend, 28 frontend, checagem de sintaxe, build Wrangler dry-run e CI do PR #23 passaram.
- [x] P — PR #23 mesclado no commit `b6f97fdb729c141c1cc4fc3be3919bcdde6f4899`; Worker API implantado com 100% na versão `a23af621-d567-4ec2-a2df-cd86fa325db0`. Modelo salvo em D1 atualizado e uma publicação WhatsApp pendente foi atualizada antes do envio; às 11:35:16 BRT o job foi registrado como `sent` sem erro, no novo formato.
- [ ] P — A Shopee não fornece atualmente um link de resgate de cupom verificável no fluxo integrado; a aplicação não inventa essa URL. O cupom/link só poderá ser mostrado quando a fonte o disponibilizar e o dado for persistido.

## Atraso na publicação WhatsApp — 23/11/2026

- [x] P — Consulta ao D1 de produção às 09:53 identificou três envios ao grupo WhatsApp selecionado, registrados como aceitos pelo Baileys com IDs do provedor: 09:05, 09:25 e 09:45. O status `sent` comprova o retorno do método de envio e o ID gerado, não confirmação de recebimento ou leitura no dispositivo do participante.
- [x] P — A fila tinha nova publicação aprovada às 09:50 e a conexão/destino estavam verificados e habilitados. O Worker executava Cron a cada cinco minutos, limitando a precisão com que envia jobs elegíveis.
- [x] P — Cron em produção alterado para `* * * * *` às 09:55:11. D1, configuração da sessão, intervalo mínimo de 15 minutos e limite diário foram preservados.
- [x] L/S — Atualizado `cloudflare/wrangler.jsonc` para espelhar a frequência de um minuto; 147 testes backend, sintaxe e build dry-run do Worker passaram.
- [x] P — O job pendente foi registrado como `sent` às 10:00:12 de Brasília (12 segundos após o tick de 10:00), com `provider_message_id` e sem erro. Confirma aceite pelo Baileys, não recebimento ou leitura no aparelho.
- [ ] P — Capturar recibo de entrega/leitura do WhatsApp. A integração atual não registra esses eventos; esse ponto permanece sem confirmação técnica.

## Erro ao listar grupos WhatsApp — 23/11/2026

- [x] P — Telemetria do clique em `/whatsapp/groups` confirmou resposta HTTP 500; `/status` no Durable Object respondeu 200 e a exceção foi `WhatsAppError` da ponte WhatsApp. A listagem legada convertia os resumos em metadados completos consultando cada grupo, qualquer falha individual derrubava toda a lista.
- [x] L/S — Adicionar ao patch pós-instalação do Baileys um método que expõe o `groupFetchAllParticipating` leve da ponte; a rota usa só ID/assunto e valida os JIDs. Preservar a API legada do Baileys para os demais consumidores.
- [x] L/S — Capturar falhas restantes como `WHATSAPP_GROUP_LIST_FAILED` (HTTP 502), registrar só campos seguros da ponte e exibir mensagem clara em português, sem resposta interna bruta.
- [x] S — 144 testes backend, 28 interface, sintaxe e builds Worker/frontend aprovados; teste confirma que o patch expõe resumo sem invocar metadados por grupo.
- [x] P — PR #19 mesclado (`7aedf5634e3d29c4e1bb2014ea32ef9c3137edaa`); CI de produção passou. API publicada com 100% do tráfego na versão `f36c474b-749c-4ad0-94f2-81e453438f15` às 02:11:58 UTC; painel publicado na versão `22e587ab-962d-48be-b87b-daf12db6c66f` às 02:12:25 UTC.
- [ ] P — Não houve nova chamada `/whatsapp/groups` depois do deploy; aguardar nova tentativa do proprietário para confirmar que a sessão real devolve os grupos autorizados.

## Falha ao consultar versão do WhatsApp Web — 23/11/2026

- [x] L/S — O fluxo rejeitava qualquer redirecionamento de `https://web.whatsapp.com/sw.js` (`redirect: 'error'`), embora o utilitário oficial `fetchLatestWaWebVersion` do Baileys use o comportamento padrão do fetch, que segue redirecionamentos.
- [x] L/S — Alterado para seguir redirecionamentos e acrescentado diagnóstico interno sanitizado para rede/timeout, HTTP, leitura do corpo ou revisão ausente. Nenhuma resposta do WhatsApp ou credencial é registrada; não há fallback silencioso para versão potencialmente obsoleta.
- [x] S — 142 testes backend e 28 frontend aprovados; sintaxe API, dry-run Worker e build frontend aprovados.
- [x] P — PR #18 mesclado (`ae8286cb8f577a9641d01a947eac84496727798b`); CI de produção passou e Worker API foi publicado com 100% do tráfego na versão `56d6a141-fdd5-4d78-a9f2-b46d833a70f4` em 23/11/2026 às 01:18:41 UTC.
- [ ] P — Confirmar que o fetch atual retorna a revisão e que o QR/código é gerado na próxima tentativa autenticada do proprietário; em caso de nova falha, classificar pelo motivo sanitizado no log do Durable Object.

## Rodízio de palavras-chave na publicação automática — 22/11/2026

- [x] P — Consulta somente de leitura ao D1 de produção confirmou campanha ativa com 11 etiquetas, `keyword_cursor=0` e oito envios recentes com SSD no título; a busca mantinha a palavra atual enquanto houvesse páginas disponíveis.
- [x] L/S — Após enfileirar uma oferta válida, avançar o cursor persistente para a próxima palavra e reiniciar a paginação em 1. Próxima execução respeita o intervalo já configurado; a sequência reinicia após a última etiqueta.
- [x] S — Teste de regressão percorre sete palavras duas vezes e confirma exatamente `1,2,3,4,5,6,7,1,2,3,4,5,6,7`; teste de scheduler: 12 aprovados.
- [x] P — PR #17 mesclado na `main` (`a14a547f0c5f4aa4a4f12a2c180becc41b15fdf7`); CI completo passou. API publicada com 100% do tráfego na versão `0734aee4-97b0-4fe4-92ae-2a89243501d9` às 22:58:48 UTC; painel `ofertafiliado` na versão `f3d62194-05d9-4662-90bf-8777bb99d3f4` às 22:59:05 UTC.
- [ ] P — O último ciclo já observado no D1 foi às 22:55:02 UTC, antes do deploy; confirmar no próximo ciclo automático o avanço da campanha real pelas 11 etiquetas. A regra de rodízio foi exercitada localmente duas vezes com sete palavras.

## Publicação automática interrompida — 22/11/2026

- [x] P — Verificação de leitura confirmou que o Cron do Worker seguia executando a cada 5 minutos, que a Shopee respondia HTTP 200 e que destino Telegram, conexão e campanha estavam ativos/verificados. Não houve falha do cron, conexão ou limite de intervalo.
- [x] P — A campanha estava marcada `no_candidates`; o último envio aceito registrado foi em 20/11 às 14:25 (Brasília). Em 22/11 às 11:10, as últimas consultas à Shopee ainda retornavam HTTP 200 sem gerar candidato para a fila.
- [x] L/S — Causa localizada em `cloudflare/src/scheduler.mjs`: os termos separados por vírgula eram unidos em uma frase e o filtro estrito exigia que todas as palavras de todas as etiquetas estivessem simultaneamente no mesmo título. Ex.: um produto tinha que corresponder a SSD, teclado, monitor, placa de vídeo, processador etc.
- [x] L/S — Corrigido localmente: cada etiqueta é consultada separadamente e o cursor persistente percorre as etiquetas; todas as palavras significativas dentro de cada etiqueta continuam obrigatórias. Filtros, aprovação, deduplicação e intervalo permanecem aplicados. Adicionada migração `0006_campaign_keyword_cursor.sql` e regressões de busca/cursor.
- [x] S — `npm test`: 138 aprovados; `npm run check`: sintaxe OK. Os testes usam provedores simulados.
- [x] P — PR #12 aprovado pelo workflow e mesclado na `main` (`3732d52a5d6474dc84474f1d03760e06d484c75f`). Migração `0006_campaign_keyword_cursor.sql` aplicada e registrada no D1 às 11:24:23 (Brasília); Worker API implantado com 100% do tráfego às 11:24:40, versão `dfc91a88-7ded-4d49-85c4-c426cd3a3ed4`. Cron `*/5`, D1, segredos e observabilidade preservados.
- [x] P — Execução automática seguinte, às 11:25:02, encontrou e enfileirou uma oferta; o envio Telegram foi aceito às 11:25:08 (`provider_message_id` presente). O total aumentou de 43 para 44 envios. Não houve disparo manual. Confirma aceite do provedor, não leitura pelo destinatário. Evidência sanitizada: `docs/evidence/publication-recovery-2026-11-22.json`.

## OAuth Mercado Livre — 22/11/2026

- [x] L/S — OAuth Authorization Code, state aleatório de uso único e expiração, callback HTTPS fixo, segredo temporário cifrado e tokens protegidos; sem colagem manual de tokens.
- [x] P — `PUBLIC_APP_ORIGIN` configurado; migração `0005_mercado_livre_oauth.sql` registrada no D1; API e frontend publicados com 100% do tráfego. Cron `*/5 * * * *`, binding de serviço e segredos existentes preservados. Evidência: `docs/evidence/release-2026-11-22-oauth.json`.
- [x] S — 136 testes backend, 26 frontend, build/typecheck e CI do PR #11 passaram. E2E local Wrangler bloqueado por `uv_interface_addresses`; integração OAuth real ainda depende das credenciais/app do proprietário.
- [ ] P — Cadastrar `https://ofertafiliado.deverestystudio.workers.dev/v1/oauth/mercado_livre/callback` no Developer Center e completar autorização/verificação real.
- [ ] P — Homologar busca com permissões reais do Mercado Livre; geração automática de links de afiliado segue sem contrato validado.

## Mensagem publicada e campo de palavras-chave — 20/11/2026

- [x] Remover de novas mensagens o rodapé “Consultado em...” e a frase sobre preço/disponibilidade; manter identificação `#publicidade` sem duplicação.
- [x] “De” riscado somente com preço anterior maior observado anteriormente; não deduzir preço a partir do desconto.
- [x] Fixar a digitação de palavras-chave abaixo das etiquetas, sem deslocamento lateral nem espaço inicial.
- [x] Build, 21 testes de interface e 128 testes de backend passaram localmente. Mensagens enfileiradas anteriormente preservam texto congelado.
- [x] API `d37b2b3b-a525-4973-96b1-4b08bd4868fc` e frontend `357b24f9-260d-4019-af18-97e70aa638ae` publicados com 100% do tráfego; bindings e cron `*/5 * * * *` preservados. Interface autenticada conferida: texto digitado permanece alinhado abaixo das etiquetas e o modelo salvo ainda inclui `De: {preco_anterior}`.
- [ ] Observar uma nova mensagem real após o deploy para comprovar o rodapé removido no provedor. Mensagens anteriores ou já enfileiradas preservam o texto antigo.


## Palavras-chave obrigatórias e nicho opcional — 20/11/2026

- [x] Exibir palavras-chave na busca e no formulário simples de automação; vírgula/Enter cria etiquetas removíveis sem perder termos já digitados.
- [x] Exigir ao menos um termo em buscas e campanhas; nicho opcional serve só para organizar, sem ampliar a consulta.
- [x] Retirar o catálogo sem filtros da tela de pesquisa para que ela mostre somente resultados das palavras digitadas. O modo técnico de catálogo continua na API para verificar a conexão e não é uma busca exibida ao usuário.
- [x] Filtrar títulos da Shopee e Mercado Livre exigindo todas as palavras significativas digitadas, sem sinônimos de nicho no filtro estrito; persistir apenas resultados correspondentes na busca.
- [x] Compilação e 21 testes de interface, 128 testes do backend aprovados localmente. A API `productOfferV2` expõe `keyword` escalar; vários termos são enviados como uma única string e validados localmente no título. Isso não comprova como o provedor interpreta uma frase nem testa credenciais reais nesta revisão. E2E local com `wrangler dev` bloqueado por erro de rede da sandbox (`uv_interface_addresses`).
- [x] PRs #5 e #6 incorporados à main; API `2e97061c-c06d-4220-a6de-91401930926a` e frontend final `08bd5b72-6ba6-467f-a049-522299504a47` publicados com 100% do tráfego e bindings preservados; cron `*/5 * * * *` mantido. Em sessão autenticada, `SSD, 1TB` com nicho vazio trouxe 20 produtos cujos títulos contêm ambos os termos. O formulário de automação habilitou salvar com nicho vazio e palavra-chave presente. A interface final foi recarregada: a opção de catálogo sem filtros não aparece mais.

## Clareza do painel — 20/11/2026

- [x] Ordenar o menu por preparação (loja, grupo, automação), acompanhamento e ajustes; identificar IA como planejamento.
- [x] Mostrar próxima etapa com atalho, explicar contagem de ofertas versus envios e facilitar a leitura da fila no celular.
- [x] Adicionar atalhos móveis para início, ofertas, automações e envios; organizar o formulário de busca por loja, tipo e termos.
- [x] Compilação TypeScript e 20 verificações da interface passaram localmente. Publicação remota e validação visual do site ainda precisam de evidência separada.

Esta seção e `docs/AUDIT_2026-11-19.md` são a referência atual; caixas abaixo preservam histórico. L = implementado, S = testes simulados/E2E local, P = produção comprovada.

- [x] Auditar código ativo, docs, schema e produção por leitura, preservando autenticação, RBAC e D1.
- [x] Inventariar código dos cinco candidatos, revisar caminhos críticos e registrar licenças/commits sem copiar código sem licença explícita. Ver `docs/evidence/reference-source-inventory.json`.
- [x] L/S — Cursor persistente, filtros de preço/desconto/comissão/nota/categoria e diagnóstico por execução.
- [x] L/S — Mercado Livre: catálogo autorizado, paginação/categoria, erros, refresh cifrado com lease concorrente e vínculo declarado de link do painel oficial.
- [x] L/S — Mercado Livre OAuth: authorization-code oficial, state único com expiração e vínculo a dono/organização, callback HTTPS fixo por `PUBLIC_APP_ORIGIN`, segredo temporário cifrado e tokens salvos cifrados; removida entrada manual de access/refresh tokens.
- [x] Histórico — Evolution externa: QR, estado, grupos, autorização, texto/imagem, origem permitida, limites, pausa e não reenvio incerto. Substituída nesta revisão por sessão Baileys dentro do Durable Object Cloudflare.
- [x] L/S — Modelos persistentes por organização, tokens e escape, dados ausentes omitidos e formatação dos canais.
- [x] L/S — UI pt-BR, fontes/destinos, fotos, limites e diagnóstico; segurança preservada.
- [x] S — 128 testes backend/segurança, 19 da interface, sintaxe, typecheck/build, dois E2E workerd/D1 e audit npm de produção. Provedores simulados.
- [x] P — Em 20/11 às 09:51 (Brasília), identificado limite do Telegram de 20 envios por janela móvel de 24 horas: 20 já aceitos, 8 aprovados aguardando. Limite do destino ajustado para 96, com intervalo mínimo de 15 minutos preservado; às 09:55, novo envio aceito pelo Telegram, total 32. Corrigida prioridade para drenar a fila autoaprovada antes de coletar mais ofertas; teste local passou. Observar a drenagem em ciclos posteriores.
- [x] P — Correção da fila e texto explicativo do painel publicados com 100% do tráfego: API `a9a1157c-a510-4e13-87aa-0c5dc11d6cd3`, frontend `d62a06a6-5888-4c18-a825-318922abbb0b`. Bindings de segurança e D1 preservados.
- [x] P — Observado ciclo real Shopee → fila → Telegram em 19/11 às 23:35 (Brasília): cursor avançou para página 2 e jobs enviados passaram de 11 para 12, sem erro; confirma aceite do provedor, não leitura.
- [x] P — Migração 0004 aplicada; API/frontend publicados com 100% do tráfego, bindings preservados e API sem workers.dev público. Versões e hashes em `docs/evidence/release-2026-11-19.json`; isso não comprova as novas integrações reais.
- [ ] P — Homologar WhatsApp Cloudflare: requer aplicar a migração do Durable Object, configurar a chave de cifra, parear via QR e testar envio/reconexão em grupo autorizado. Sem homologação real ainda.
- [ ] P — Homologar Mercado Livre: conexão não cadastrada no D1 inspecionado; requer token/permissões. Geração automática de links de afiliado sem contrato autorizado comprovado.
- [ ] P — Configurar `PUBLIC_APP_ORIGIN`, cadastrar a URI exata no Developer Center e concluir autorização/verificação real do Mercado Livre; teste local não comprova scopes nem disponibilidade das APIs.
- [x] P — Login Cloudflare Access e QA visual desktop: dashboard, Shopee, paginação 1→2, modelos, canais e marketplaces conferidos em 20/11; busca manual SSD devolveu produtos e links da fonte.
- [x] P — Em 20/11, 31 jobs Telegram aceitos com IDs do provedor. Erro 10000 persistente da Shopee observado na página 30; correção de reinício do cursor publicada sem esconder a falha. Às 09:25 (Brasília), o ciclo seguinte voltou a consultar a página 30, enfileirou oferta e limpou o erro. A rota de reinício após outra falha persistente foi testada localmente; não ocorreu nesse ciclo real.
- [ ] P — QA visual em celular real permanece pendente.
- [ ] P — Restauração de backup, carga, LGPD/exportação/exclusão, IA/RAG e piloto de entrega/leitura fora desta revisão.

Não declarar a missão integral finalizada enquanto persistirem estes bloqueios. Nenhum mock é servido em produção.

---

## Correção de busca irrelevante e erro ao avançar página — 2026-11-16

- [x] Revisar a query real `productOfferV2` e os parâmetros disponíveis em referências técnicas públicas; o painel oficial brasileiro da Shopee requer JavaScript/login para acessar a documentação completa. Não afirmar que o código 10000 foi explicado pelo provedor.
- [x] Buscar por palavras-chave específicas quando informadas (sem concatenar automaticamente com nicho genérico); solicitar `sortType: 1` para relevância na consulta de busca.
- [x] Filtro determinístico por palavras do título e sinônimos básicos por nicho; deixar de persistir/exibir itens óbvios fora da pesquisa e aplicar o filtro também ao agendador de publicação automática.
- [x] Preservar ordem relevante após persistência D1 e classificar pelo desconto somente quando a relevância for equivalente.
- [x] Servir as páginas 1 e 2 da pesquisa a partir da mesma página 1 da API Shopee, com lote de até 60 itens; catálogo sem filtro continua paginado diretamente pelo provedor.
- [x] Corrigir UI para não misturar ofertas salvas antigas em pesquisas recém-iniciadas nem em falhas; preservar última página válida quando só a paginação falha.
- [x] Testes backend para query keyword/sortType, páginas locais, rejeição de etiquetas NFC/chaves/régua e erro GraphQL 10000 sem fallback oculto; testes frontend para falhas na nova busca e na próxima página.
- [x] CI: `npm run verify` e publicação API/frontend bem-sucedidos no workflow `43933645548`, commit `cb12226d` (testes usam simulações, não garantem uptime do provedor).
- [ ] Validar com conta autenticada em produção as buscas `Eletronicos / Peça de computador` e o botão Próxima; API Shopee pode continuar devolvendo 10000 intermitente, inclusive para a primeira página.
- [ ] Verificar no contrato oficial brasileiro autenticado a semântica exata de `sortType: 1` e os limites de paginação, ajustando se houver diferenças regionais.

## Preços automáticos confiáveis — 2026-11-16

- [x] Consultar documentação de acesso oficial Shopee Afiliados: produtos/ofertas disponíveis; página brasileira exige JavaScript para abrir o contrato no navegador; a lista documentada de campos `productOfferV2` inclui `priceMin`, `priceMax` e `priceDiscountRate`, mas não confirmou preço original exato nem cupom.
- [x] Nunca tratar `priceMax` como valor riscado: representa maior preço entre variações, não o preço de tabela anterior.
- [x] Implementar observações históricas por organização/produto, gravando `priceMin` apenas quando mudar (D1, migração idempotente 0003, consulta limitada aos últimos 7 dias), sem revelar histórico de outra organização.
- [x] Exibir preço anterior riscado apenas após comparação com valor maior realmente consultado anteriormente, identificado como **monitorado** (menor preço do produto; variações/SKU podem alterar o valor).
- [x] Integrar aos jobs Telegram e à tela de ofertas; descontar apenas percentual vindo da Shopee e nunca inferir preço anterior pelo desconto. Fixar conteúdo no momento de enfileirar e usar quebras de linha corretas.
- [x] Adicionar regressões de duas consultas, queda/aumento, idempotência, isolamento e mensagem formatada com observação histórica.
- [ ] Confirmar a comparação com uma oferta real ao longo de duas consultas em produção; a primeira observação não conhece o preço anterior.
- [ ] Confirmar disponibilidade de um campo oficial de preço original exato/cupom na API brasileira autenticada caso o contrato da Shopee evolua. Não preencher artificialmente.

## Simplificação da automação e prévia de publicação — 2026-11-16

- [x] Substituir formulário técnico inicial por fluxo mobile-first: nicho, destino Telegram, escolha explícita de aprovação automática e prévia do texto padrão. Nome e filtros opcionais em seção avançada.
- [x] Manter rascunho quando o destino não estiver habilitado/verificado; tentar ativar ao salvar quando houver destino válido, preservando aprovação manual por padrão e opt-in exclusivo do proprietário.
- [x] Apresentar preços e cupons apenas como exemplo na prévia, com aviso de dados fictícios; envio real continua condicionado aos registros verificados pela fonte e à fila existente.
- [x] Tornar o menu de Automações a entrada real da criação de campanhas, evitando a página de placeholder.
- [x] Adicionar testes jsdom: prévia do preço riscado, filtros avançados, configuração mínima, rascunho sem destino e tentativa de ativação com grupo válido.
- [ ] Validar layout em navegador móvel autenticado no site publicado, com a conta autorizada.
- [ ] Disponibilizar editor persistente de modelos de publicação por organização; preço anterior/cupom reais dependem de campos e dados oficiais validados antes do envio.
- [ ] Homologar uma entrega Telegram real autorizada e estabilidade da busca Shopee sob erro 10000.

# task.md — Plano de execução rastreável

## Pareamento WhatsApp recusado por versão desatualizada — 22/11/2026

- [x] P — Telemetria da tentativa móvel em produção mostrou handshake Baileys seguido de `Client is outdated and was rejected by server`; a rota retornava HTTP 200 antes de encerrar a sessão, então o toast de início não confirmava código gerado.
- [x] L/S — Resolver a revisão de WhatsApp Web em tempo real por `https://web.whatsapp.com/sw.js`, passá-la ao socket e interromper com erro claro, sem recorrer silenciosamente à versão antiga, se a fonte falhar.
- [x] L/S — Identificar rejeição 405/outdated como erro terminal visível, evitar tentativas automáticas repetidas e preservar o diagnóstico entre consultas de estado até nova ação manual.
- [x] L/S — Campo de telefone agora usa fundo branco, texto e cursor pretos; erros não exibem mensagem verde dizendo que a solicitação iniciou.
- [x] S — 141 testes backend, 28 interface, typecheck frontend e dry-run de build Cloudflare passaram; busca real do service worker WhatsApp retornou versão `[2,3000,1055812008]` no teste manual deste ambiente.
- [x] L/S — Não mostrar sucesso ou “código aparecerá” antes do servidor retornar QR/código; durante a conexão, informar que o WhatsApp ainda não confirmou a geração.
- [x] P — PR #16 incorporado à `main` (`3b503f3e41f84960f73b81a3e22ab8639529bf2d`); CI completo #94 passou e publicou API `a6e7d558-6ee7-4181-9997-4d80cfdcb1a4` e painel `27ac323e-1f33-44e4-9ed5-8d0e319c5353`, ambos com 100% do tráfego em 22/11 às 19:39 (Brasília). Migrações sem falhas.
- [ ] P — Aguardar nova tentativa real do proprietário com versão atual; código, conexão, reconexão e envio reais ainda não foram confirmados após este deploy.

## Correção do QR e pareamento por telefone — 22/11/2026

- [x] P — Logs de produção confirmaram `SERVER_ERROR` na rota `/whatsapp/qr`: o armazenamento de autenticação não implementava `commitPatch`, callback atômico exigido pela versão Baileys instalada.
- [x] L/S — Implementar no SQLite do Durable Object o contrato completo de seis callbacks, com transações e cifra AES-GCM por sessão/organização; cobrir mutações, índices e tokens de estado.
- [x] L/S — Implementar solicitação de código de pareamento pelo número com código do país, consentimento explícito, permissão de proprietário e auditoria sem persistir o telefone; aceitar seleção de telefone mesmo após QR já iniciado.
- [x] L/S — Adicionar UI com entrada de telefone, instruções para digitar o código em Aparelhos conectados e manter o fluxo QR.
- [x] S — Backend: 139 testes aprovados; interface: 27 testes aprovados; bundle Cloudflare compila em dry-run com Durable Object e D1.
- [x] P — PR #15 incorporado à `main` em `0d824dcb00e04e5d09d469051ff06516e74046f5`; workflow hospedado #92 passou e implantou API (`7f46bf5d-e871-4dbf-b447-1f365eb39b8b`) e painel (`b748e24b-8861-4643-9cb9-6192230d6f4e`) com 100% do tráfego em 22/11/2026 19:17 (Brasília). O endpoint `/health` é interno; Workers estão atualizados segundo o inventário de deployments.
- [ ] P — Parear uma conta real e confirmar código, reconexão e envio somente a grupo autorizado. Código/QR simulado em testes não equivale a pareamento real; depende da ação do proprietário dentro do painel.
- [x] S — E2E local Wrangler bloqueado neste executor por `uv_interface_addresses returned Unknown system error 1`; verificação integral, incluindo os E2E, passou no CI hospedado #91 (PR) e #92 (produção).

Não declarar integração real WhatsApp homologada até o pareamento e envio com conta autorizada serem observados.

## Shopee: recursos úteis da Open API — 2026-11-20

- [x] Implementar a mutação oficial `generateShortLink`, assinatura SHA256, validação de origem/retorno e persistência do link curto por oferta; adicionar botão na pesquisa e usar o link salvo para compartilhar/enfileirar.
- [x] Integrar no backend e no painel as operações oficiais `shopOfferV2`, `shopeeOfferV2`, `conversionReport`, `validatedReport`, `listItemFeeds`, `getItemFeedData` e `generateBatchShortLink`, com validação de entrada, credenciais cifradas e cursor retornado.
- [x] Expandir `productOfferV2` para as opções documentadas de tipo de lista, loja/item/categoria, AMS/Key Seller, ordenação 1–5 e campos de venda, comissão, loja e período da oferta.
- [x] Expor filtros avançados de `productOfferV2` na tela de ofertas e incluir botão de próxima página para cursores dos relatórios, campanhas, lojas e feeds.
- [x] Capturar o contrato oficial no Explorer: `productOfferV2` não contém campo de cupom; feeds expõem colunas de dados em formato JSON variável. Evidência dos esquemas e decisões em `docs/evidence/shopee-api-contract-2026-11-20.md`.
- [x] Cobrir assinatura, parâmetros, hosts permitidos, erros, controle de acesso e isolamento com testes locais simulados.
- [x] Interface e modelo de mensagem exibem `coupon_code` quando esse dado existe no registro; nunca inferem cupom pelo nome/desconto.
- [x] Leitura de feed reconhece apenas colunas explicitamente chamadas `couponCode`/`coupon_code`/`voucherCode`/`voucher_code` e expõe o valor retornado; a própria Shopee brasileira ainda precisa fornecer um feed real para comprovar se essas colunas existem.
- [ ] A consulta ativa não seleciona nem persiste cupom: o contrato documentado acessível para `productOfferV2` não tem campo de cupom. Por isso nenhuma oferta atual pode comprovar cupom; manter explicitamente indisponível até confirmar campo oficial no contrato brasileiro.
- [ ] Homologar `generateShortLink` com credencial ativa da Shopee e confirmar formato de resposta no contrato brasileiro; chamadas nesta revisão foram simuladas.
- [ ] O contrato público acessível lista `productOfferV2` mas não documenta campo de cupom nessa operação. Sem campo oficial/valor retornado, a busca atual não captura cupons; não adicionar campo GraphQL especulativo que possa invalidar a consulta.
- [ ] `productOfferV2` não fornece cupom e nenhuma resposta real do feed foi homologada ainda. Não mostrar ou publicar cupom até a Shopee devolver um campo/coluna de cupom identificável.
- [x] Verificação local: 133 testes backend e 24 testes de interface passaram; build, typecheck e sintaxe passaram.
- [x] E2E local: após contornar apenas neste ambiente a falha do Node `uv_interface_addresses`, passaram o fluxo Worker+D1 e o fluxo frontend+service binding+API+D1. O ajuste de rede não altera o Worker de produção.
- [x] PR #8 incorporado à `main` (`6684b4b`) e API/painel publicados a 100% em 20/11. Em sessão autenticada, `shopOfferV2`, `shopeeOfferV2` e `listItemFeeds` retornaram dados reais. A paginação dessas ofertas veio sem `scrollId` e os feeds usaram data `AAAA-MM-DD`; corrigidos nos adaptadores, pendentes de nova validação após publicação.
- [ ] Validar o botão em sessão autenticada, confirmar mutação/resposta em conta Shopee real e publicar/observar o resultado. Nenhum deploy ou teste de link real está comprovado nesta revisão.

## Diagnóstico de conexão Shopee — 2026-11-16

- [x] Tratar respostas GraphQL da Shopee em HTTP 400, além de HTTP 200, sem exibir mensagens brutas que possam conter credenciais.
- [x] Reconhecer códigos `10000` e `10020` em `extensions` ou na mensagem; regressão local isolada: 10000 repetido no máximo uma vez, 10020 classificado como credencial recusada e erro 400 genérico como falha de provedor.
- [ ] Executar suíte completa e validar a conexão na implantação autenticada com credenciais atuais; a correção no GitHub ainda não equivale a deploy nem à confirmação de acesso pela Shopee.

## Incidente Shopee 10000 — 2026-11-16

- [x] Captura do site publicado mostra 502 e mensagem `SHOPEE_SYSTEM_ERROR` para a busca `eletronicos computador`; o erro é retornado pela API Shopee, conforme testes reais anteriores. A automação do navegador falhou na navegação (`timeoutMs`), portanto não houve inspeção interativa autenticada.
- [x] Repetir somente a consulta GraphQL que recebeu `10000`, uma vez, após 250 ms e com nova assinatura. Persistindo o erro, manter 502 explícito. Teste confirma recuperação e limite de duas chamadas.
- [ ] Confirmar comportamento da busca no site autenticado após publicar a correção; a disponibilidade da Shopee pode continuar intermitente.

## Correção da tela publicada — 2026-11-15

- [x] Confirmar por leitura que o site ainda usa Workers de 14/11; conexão Shopee com `PROVIDER_FAILURE`. HTTP 400 sem corpo JSON na evidência: causa específica não confirmada.
- [x] Normalizar espaços externos em credenciais no servidor e no formulário Shopee, sem aceitar campos vazios/espaços internos. Regressões de salvamento e cifragem.
- [x] Regressões de HTTP 400 e reverificação com erro sem falso sucesso na interface.
- [x] Favicon SVG local, link no HTML e redirecionamento compatível de `/favicon.ico`; E2E aprovado.
- [x] `npm run verify`: 101 testes backend, 13 frontend, dois E2E, build/typecheck, sintaxe e auditoria de produção aprovados.
- [x] Empacotar ambos os Workers por `wrangler deploy --dry-run`, sem upload. Plano revisável em `docs/RELEASE_2026-11-15.md`.
- [x] Publicar API e frontend após aprovação explícita; versões ativas registradas em `docs/evidence/release-manifest-2026-11-15.json`. D1/secrets preservados; nenhuma migração ou mensagem enviada.
- [ ] Confirmar fluxo autenticado e QA visual: requisições fora da sessão receberam 302 do Cloudflare Access; browser autenticado indisponível nesta sessão.

## Continuação com Shopee real — 2026-11-15

- [x] Testes reais autorizados com a credencial fornecida, mantida apenas em memória/stdin. **Validado com provedor real pela API local:** conexão, duas páginas de catálogo, normalização, cifra no banco em memória e isolamento de organização. Evidência: `docs/evidence/shopee-live-2026-11-15.json`.
- [x] Registrar instabilidade real da pesquisa: execução de 23:49 UTC retornou duas ofertas por palavra-chave; execução de 23:54 UTC retornou erro Shopee `10000`. Nenhuma causa foi presumida; não marcar pesquisa como estável nem operação em produção como homologada.
- [x] Implementar catálogo sem filtros explícito com paginação na API/interface; preservar pesquisa e descoberta de campanha, sem fallback oculto.
- [x] Verificar credenciais pelo catálogo; distinguir erro 10000, autorização e resposta incompatível. Tratar HTTP antes de JSON; redirecionamentos em modo manual compatível com Workers.
- [x] Remover membros aceitos pela API/interface, sem remover proprietários; transação com auditoria e revogação de convites pendentes. Testes de isolamento, bloqueio do ex-membro e rollback.
- [x] Compartilhar intervalo/quota entre mensagens de teste e fila; reserva atômica auditada, incluindo concorrência teste/job. Falhas de teste consomem quota conservadoramente.
- [x] Criar smoke test real opt-in (`cloudflare/scripts/shopee-live.mjs`), separado da suíte simulada, sem publicação/deploy.
- [ ] QA visual real: tentativa bloqueada por falha da ferramenta de navegador (`timeoutMs`); requisição direta recebeu 302 do Cloudflare Access; jsdom não substitui essa validação.
- [ ] Homologação Access/Telegram, operação da implantação, LGPD, CI/lint, carga, backup/restauração e roadmap continuam pendentes.

As seções seguintes preservam o histórico da revisão inicial. Referência atual de checks: `npm run verify` (101 testes backend, 13 simulações de interface e dois E2E locais). O teste real Shopee é separado e não faz parte da suíte padrão.

## Revisão atual — 2026-11-15

Esta seção e `docs/AUDIT.md` consolidam o estado atual. As fases e entradas abaixo registram planos e execução histórica; caixas antigas não substituem evidências recentes nem significam que toda a arquitetura proposta será implementada no P0.

- [x] Corrigir caminhos Windows/espaços em testes e verificadores. **S**: testes de segurança e sintaxe executados no PowerShell.
- [x] Substituir verificação Bash e build dependente de Python por Node.js. **S**: build/typecheck e testes de interface.
- [x] Corrigir E2E para Windows, preservar `.dev.vars` no encerramento normal e remover encerramento global de workerd. **S**: API e frontend/service binding com D1 local.
- [x] Deduplicação atômica entre campanhas diferentes. **S**: regressão concorrente; um único job/auditoria.
- [x] Bloquear teste Telegram durante pausa global; invalidar destinos ao salvar token novamente. **S**: regressões de pausa e reverificação.
- [x] Revalidar papel no SQL da reverificação; proteger rotação de credenciais contra sobrescrita concorrente. **S/L**: regressão de revogação, testes existentes de rotação e revisão do compare-and-set.
- [x] Limitar corpos JSON em bytes durante recebimento, incluindo ações com corpo opcional; comparar origem completa no CSRF. **S**: testes UTF-8, cancelamento do stream e protocolo diferente.
- [x] Corrigir confirmação falsa de credenciais na interface. **S**: API retorna `status=error`, interface mostra erro e limpa token.
- [x] Atualizar README, ADR e relatório com limites e pendências verificáveis.
- [ ] Homologar Access, busca Shopee real e piloto Telegram autorizado. Não realizado nesta revisão.
- [ ] Implantar correções após aprovação explícita. Não houve deploy ou alteração remota nesta revisão.
- [ ] Concluir gestão de membros admitidos, limites de mensagens de teste, LGPD, CI/lint, carga, backup/restauração e QA visual/acessibilidade; detalhes em `docs/AUDIT.md`.
- [ ] Implementar recursos futuros (Mercado Livre/WhatsApp quando autorizados, IA/BYOK/Ollama, RAG, templates completos e métricas permitidas). Permanecem planejados.

Evidência reproduzível: `npm run verify` (90 testes backend, 9 simulações frontend, dois E2E locais, sintaxe, typecheck/build e auditoria npm de produção). **Nenhuma validação de integração em produção nesta revisão.**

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
- [x] Migrações 0001/0002 e `docs/DEPLOY.md`. **L**; 0002 aplicada ao D1 remoto em 2026-11-14 após confirmar que as tabelas da aplicação estavam vazias e validar colunas/índices.
- [x] **P — configuração/deploy** API e frontend implantados no Cloudflare em 2026-11-14; Access configurado para o frontend e `OWNER_EMAILS`/`ENCRYPTION_KEY` definidos como secrets. Ver implantação abaixo.
- [ ] **P** Validar Shopee com credenciais reais (contrato de `productOfferV2`, formato de `commissionRate`/`priceDiscountRate`, hosts reais de `offerLink`/imagem — ajustar allowlist em `src/urls.mjs` se necessário).
- [ ] **P** Piloto com um canal Telegram autorizado.
- [ ] Mercado Livre: link afiliado sem API oficial validada — permanece `unsupported`.
- [ ] WhatsApp: não implementado (apenas via caminho oficial, quando elegível).
- [ ] IA/RAG (Fase 5), LGPD (exportação/exclusão), threat model formal, testes de carga, métricas de cliques/comissão.


## Implantação P0 — 2026-11-14
- [x] Corrigido o ID do D1 de produção no `cloudflare/wrangler.jsonc` (`central-afiliados-prod`).
- [x] Criada aplicação Access para `ofertafiliado.deverestystudio.workers.dev`, com OTP e política Allow restrita a `deverestystudio@gmail.com`.
- [x] Configurados no Worker da API os secrets `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD`, `OWNER_EMAILS` e `ENCRYPTION_KEY`; nenhum valor de secret foi versionado no Git.
- [x] Aplicada a migração `0002_p0_platform.sql` ao D1 remoto. Antes, as tabelas da aplicação tinham zero registros; depois, colunas e tabela `invitations` foram confirmadas via SQL.
- [x] API implantada (versão `01e752c7-138c-47fd-862c-c2eaf0278f86`) e frontend (versão `2c2e4c86-0bf7-4d98-91bc-e4e4b21c20b2`), ambas recebendo 100% do tráfego.
- [x] Desabilitado o subdomínio público `workers.dev` da API; o frontend segue atrás do Cloudflare Access e acessa a API por service binding.
- [ ] A requisição HTTP externa e o fluxo de login interativo não foram validados neste ambiente; o acesso externo a `workers.dev` foi bloqueado pela ferramenta de execução.
- [ ] Homologação Shopee com credenciais reais e piloto Telegram autorizado continuam pendentes. A implantação P0 não representa validação dessas integrações.


## Correção de publicação WhatsApp — 2026-11-23
- [x] Diagnóstico em produção: campanha ativa e autoaprovada, destino habilitado/verificado, 19 falhas `UNKNOWN_DELIVERY`; URLs de imagem dos jobs usavam `cf.shopee.com.br`, ausente na allowlist do Durable Object.
- [x] Permitir `https://*.shopee.com.br` e domínio raiz, mantendo validação de protocolo e correspondência estrita de domínio; testes cobrem Shopee, Mercado Livre e hosts falsos parecidos.
- [x] Falhas HTTP 400 de validação conhecidas são classificadas como pré-envio definitivo; rede e erros sem confirmação continuam `UNKNOWN_DELIVERY`.
- [x] Suíte backend: 147 testes passaram; `npm run check` e build Wrangler `--dry-run` passaram. Ainda não equivale a teste de envio real.
- [ ] Mesclar e implantar correção; verificar automação em produção e documentar o aceite do provedor.
# Ordenação por preço e curadoria de ofertas — 23/11/2026

- [x] L — Acrescentar preferência por menor preço ou melhor oferta à busca manual e às campanhas; o modo de melhor oferta prioriza queda observada, desconto, avaliação, vendas e comissão se a fonte informar.
- [x] L — Expor filtros de preço mínimo/máximo e mínimos de desconto, comissão e nota na busca; manter filtros de campanhas existentes.
- [x] L — Persistir ranking_mode das campanhas com migração aditiva 0007_campaign_ranking_mode.sql; campanhas existentes continuam em best_deal.
- [x] S — npm test: 149 testes backend e 28 frontend passaram; build e typecheck incluídos.
- [x] P — PR #24 incorporado à main (`6e2c87aa68b21d45d0ebe2915af41ef305dfd15c`); CI hospedado passou, migração D1 aplicada e API (`c140d355-2482-48b8-b70b-b2ce5a0c5f82`) e painel (`11bc8175-74da-4f18-b8dd-b58900563f8a`) publicados com 100% em 23/11/2026. Cron de um minuto preservado; consulta D1 confirmou `ranking_mode` disponível com padrão `best_deal`. A ordenação local abrange o lote/página retornado pela API do marketplace.
- [x] L/S — Radar recorrente separado de campanhas: até 20 termos por organização, intervalos de 60–1440 minutos, filtros, lease de execução, eventos de novos produtos e quedas observadas, gestão e histórico isolado. O radar não publica automaticamente e consulta somente uma página de até 30 resultados.
- [x] L/S — Removida a inferência de cupom em campos não documentados por `productOfferV2`. O feed Shopee segue bruto e não é convertido em cupom/preço final de uma oferta. Documentação pública do Mercado Livre cobre cupons do vendedor, incluindo desconto de checkout que não garante preço final universal.
- [x] S — 153 testes backend, 29 frontend, typecheck, builds e CI hospedado (`npm run verify`) passaram. O E2E local no executor não iniciou Wrangler por `uv_interface_addresses returned Unknown system error 1`.
- [x] P — PR #25 incorporado à `main` (merge commit `011cb935793de37a760b401e0eb870c195da862a`); workflow de verificação e publicação #45260111179 passou. Migração `0008_search_monitors.sql` registrada no D1 de produção; tabelas `search_monitors`, `search_monitor_items` e `search_monitor_events` confirmadas. API publicada com 100% na versão `21f31417-2461-46e7-bb3d-e57437645372` e painel com 100% na versão `3c99021d-27c3-4220-884f-ef15aecb0a57`, em 23/11/2026. Ainda não houve execução de consulta recorrente: ela começa após o proprietário cadastrar uma busca.
- [ ] P — Preço final com cupom continua bloqueado sem dados oficiais de elegibilidade, validade, mínimo, teto e valor efetivo. Não anunciar preço de resgate sem esses dados.



## Comparação global de produtos da Shopee — 24/11/2026

- [x] L — Removida a lista fixa de categorias; a comparação aceita qualquer categoria da Shopee.
- [x] L — Usa interseção dos IDs de categoria fornecidos pelo anúncio, similaridade do título e atributos numéricos/unidades reconhecíveis; especificações conflitantes (ex.: volume/capacidade, tamanho, interface, resolução) bloqueiam o par.
- [x] L — Exibe menor preço comparável e economia na busca. Escopo continua restrito aos resultados da página atual da API e ao marketplace selecionado.
- [x] S — Regressões cobrem SSD, monitor e conjunto de taças de vidro de categoria não pré-listada; verificam preço menor e bloqueio de especificações/categorias conflitantes.
- [x] S — Seis verificações direcionadas do helper universal passaram localmente (taças de vidro fora de listas fixas, SSD, monitor, especificações e categoria conflitantes); CI hospedado `npm run verify` passou na PR #36 e novamente na `main` (workflow #45401282577).
- [ ] P — Homologação com resultados reais da conta ainda pendente. A API pode não incluir atributos suficientes; anúncios inconclusivos são omitidos, sem inventar correspondências. A PR #36 foi incorporada à `main` (merge `39d33202f140a99068f1ffea84bb01a8805f1200`) e API/painel publicados com sucesso pelo workflow #45401282577; isso comprova deploy, não a homologação com resultados reais.
- [ ] P — A marca visível nas imagens do grupo ainda não foi localizada: o sistema encaminha a URL original da fonte e não adiciona marca d’água. Comparar a imagem retornada pela fonte com a imagem recebida no grupo.
