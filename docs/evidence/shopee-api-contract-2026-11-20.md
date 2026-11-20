# Contrato Shopee Affiliate Open API — 20/11/2026

Consulta ao Explorer oficial: <https://open-api.affiliate.shopee.vn/explorer/v2>. A tela do Explorer documenta os campos abaixo; a API brasileira usa o endpoint `https://open-api.affiliate.shopee.com.br/graphql` já configurado no adaptador. Os testes automatizados deste repositório usam respostas simuladas e não substituem homologação com credenciais da conta.

## Operações consultadas

| Operação | Uso no OfertaFiliado | Entrada/limites principais |
|---|---|---|
| `productOfferV2` | Produtos, preço, avaliação, comissão, vendas e link de afiliado | `listType` 0–6, `matchId`, `keyword`, `sortType` 1–5, página/limite, `itemId`, `shopId`, `productCatId`, `isAMSOffer`, `isKeySeller` |
| `shopOfferV2` | Lojas, tipos de loja, rating, comissão, orçamento e banners | Palavra-chave, tipo(s) de loja, ordenação 1–3, cobertura de comissão do vendedor, página/limite e loja |
| `shopeeOfferV2` | Campanhas/categorias/coleções da própria Shopee | Palavra-chave, ordenação 1–2, página/limite |
| `conversionReport` | Conversões e pedidos, com comissões, situação, tipo de comprador, dispositivo, item e campanha | Intervalos Unix de compra/conclusão, filtros por loja/pedido/produto/categoria/status, limite e `scrollId` |
| `validatedReport` | Comissões validadas, vinculadas a um `validationId` | `validationId` obrigatório, limite e `scrollId` |
| `listItemFeeds` | Lista metadados de feeds FULL/DELTA | Filtro opcional `feedMode` |
| `getItemFeedData` | Lê linhas de feed com colunas JSON e atualização NEW/UPDATE/DELETE | `datafeedId`, offset e limite máximo 500 |
| `generateShortLink` | Gera link afiliado curto para um URL Shopee | `input.originUrl` obrigatório; até cinco `subIds`; resposta `shortLink` e `longLink` |
| `generateBatchShortLink` | Gera vários links em uma chamada | Máximo 50 itens; cada item tem URL e até cinco `subIds`; resposta inclui sucesso/erro por link |

## Cupom e preço anterior

Os campos visíveis para `productOfferV2` incluem `priceMin`, `priceMax` e `priceDiscountRate`; não há campo de cupom ou preço original nessa seleção do Explorer. O produto mantém a regra de mostrar “De” somente com preço maior observado anteriormente. A operação de feed descreve `columns` como pares nome/valor JSON, mas os nomes das colunas são dependentes do feed. Quando o feed retornar uma chave explicitamente chamada `couponCode`, `coupon_code`, `voucherCode` ou `voucher_code`, o OfertaFiliado normaliza esse valor como `coupon_code` na resposta da página do feed; não fabrica, persiste nem publica o cupom a partir dessa leitura. Ainda falta homologar um feed real para confirmar se a Shopee brasileira inclui tal coluna.

## Segurança e limites operacionais

- Credenciais Shopee ficam cifradas no D1 e só são decifradas no servidor para assinar consultas.
- Links curtos só aceitam URLs Shopee de origem e resultados em hosts Shopee permitidos.
- Consultas de relatório/feed exigem identidade e papel com escrita na organização, registram auditoria e devolvem dados transitoriamente; não gravam pedidos/comissões no banco.
- `scrollId` do Explorer expira após 30 segundos; o cliente deve continuar rapidamente ou iniciar outra consulta.
- Nenhuma chamada real de relatório, feed ou mutação de link foi validada nesta revisão. As regressões locais verificam geração de query, limites e tratamento das respostas mockadas.
