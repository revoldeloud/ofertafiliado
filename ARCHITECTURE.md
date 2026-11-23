# Arquitetura atual — OfertaFiliado

React 18 + TypeScript + Tailwind são compilados e servidos por um Cloudflare Worker. A API modular usa Workers e D1. Não é necessário reescrever a base nem acrescentar n8n/PostgreSQL ao núcleo.

```mermaid
flowchart TD
  UI["Painel React"] --> ACCESS["Cloudflare Access"]
  ACCESS --> FE["Worker frontend"]
  FE --> API["API por service binding"]
  CRON["Cron a cada minuto"] --> API
  API --> D1["D1: organizações, ofertas, radar e fila"]
  API --> MARKET["Shopee / Mercado Livre"]
  API --> CHANNEL["Telegram / WhatsApp Durable Object"]
```

## Persistência e segurança

Organização em cada recurso; RBAC owner/operator/viewer revalidado no SQL de mutações; JWT Access com verificação de assinatura, emissor, audiência e validade. A API não expõe workers.dev e não usa autenticação própria por senha. O frontend fica protegido pelo Access. Mutações exigem mesma origem e cabeçalho anti-CSRF.

Credenciais de marketplace são cifradas no servidor com AES-256-GCM e AAD organização/provedor; a interface nunca as recebe de volta. Credenciais Baileys e chaves Signal ficam no SQLite do Durable Object cifradas com AES-256-GCM e AAD contendo ID do objeto, namespace e chave. Nenhuma API key é enviada a servidor externo.

Migrações em `cloudflare/migrations/`: baseline, plataforma P0, observações de preço, motor de marketplaces/modelos/cursor e buscas monitoradas. Cada arquivo deve ser aplicado uma única vez e registrado no ledger do Wrangler. Backups/Time Travel precisam de teste de restauração separado.

## Descoberta e publicação

Campanhas mantêm categoria, termo, filtros e cursor. O Cron faz claim da execução, consulta até duas páginas por ciclo, filtra relevância e valores disponíveis, registra o resultado e enfileira até uma oferta inédita. Página fica estável enquanto houver candidatos e avança após esgotamento. No fim do catálogo volta à primeira. Aprovação manual é padrão; aprovação automática exige opt-in do proprietário.

Cada campanha guarda ranking_mode: lowest_price ordena os produtos elegíveis por preço atual crescente; best_deal ordena por queda de preço realmente observada, desconto retornado pela fonte, nota, vendas e comissão quando disponíveis, e preço como desempate. A busca manual oferece os mesmos modos e filtros de faixa de preço, desconto, nota e comissão. A ordenação é determinística e nunca inventa campos ausentes; resultados ordenados localmente abrangem apenas o lote/página retornado pelo provedor.

Buscas monitoradas são independentes de campanhas e de destinos: cada organização pode manter até 20 termos, com uma página de até 30 resultados consultada a cada 60–1440 minutos. O cron usa claim com lease, aplica filtros, persiste primeira aparição e variações de preço, e mostra os eventos no painel. Novas buscas não publicam mensagens; compartilhar/enfileirar continua ação manual e segue os controles de destino existentes. O radar também só observa a amostra retornada pela API, sem alegar cobertura total do catálogo.

A fila congela texto, imagem e horário da oferta. Deduplicação por organização/destino/produto por sete dias, claim atômico de envio e cotas compartilhadas com mensagens de teste. Pausa global e pausa da campanha impedem novas emissões; uma requisição já emitida não pode ser desfeita. Jobs presos e falhas incertas requerem análise antes de reenvio.

Modelos por organização em `message_templates`; campos obrigatórios `{nome}`, `{preco_atual}`, `{link}`. Linhas com preço anterior/cupom/desconto ausentes são omitidas. HTML do Telegram é escapado; WhatsApp recebe formatação própria. Mensagens muito longas usam texto no Telegram para respeitar o limite da legenda. O histórico de publicações distingue aceite do provedor de confirmação de entrega/leitura, que não é implementada.

## Contratos externos e limites

- **Shopee:** `productOfferV2` com tipos de lista, pesquisa, categoria/loja/item, AMS/Key Seller, ordenações documentadas e dados de vendas/comissão/loja; `shopOfferV2` e `shopeeOfferV2` para descoberta de lojas e campanhas; `conversionReport` e `validatedReport`; feeds `listItemFeeds`/`getItemFeedData`; `generateShortLink` individual e lote. Todas as chamadas usam SHA256 AppID+timestamp+payload+secret, validação dos parâmetros, autenticação organizacional e auditoria. Retornos de relatórios e feeds são transitórios; cursores da Shopee expiram em 30 s. `productOfferV2` não documenta campo de cupom no Explorer. O feed bruto pode expor colunas de cupom, mas não foi validado com resposta real nem estabelece validade/preço final; não é associado/publicado como cupom de oferta. `priceMax` nunca é preço anterior; o histórico compara o menor preço observado e variações/SKUs podem mudar.
- **Mercado Livre:** OAuth oficial authorization-code, com `state` aleatório de uso único, vinculado ao proprietário/organização e expirado em 10 minutos; client secret temporário cifrado em D1 e troca de código exclusivamente no backend. URI de retorno HTTPS fixa, definida por `PUBLIC_APP_ORIGIN`. Access/refresh tokens cifrados e refresh token rotacionado com lease D1. Catálogo por termo/categoria e offset. 403 é bloqueio de permissão; não há fallback por cookies/scraping. A API pública documenta cupons de campanhas dos próprios vendedores, não um campo geral de cupom na busca de afiliados; cupons aplicados no checkout não permitem afirmar preço final universal. **Não há geração automática de links de afiliado homologada.** Link gerado no painel oficial pode ser vinculado pelo proprietário, com declaração explícita. Isso não comprova atribuição de comissão. Produtos sem link autorizado nunca entram na fila.
- **Telegram:** Bot API, validação de destino, texto/imagem; o ID retornado comprova aceite pela API, não leitura.
- **WhatsApp:** Baileys/baileyrs em Durable Object Cloudflare; sessão por organização, QR, armazenamento cifrado e alarmes de reconexão, listagem de grupos e envio de texto/imagem. Cliente não oficial, com risco de desconexão/restrição. Alarme tenta recuperar a sessão, mas não garante conexão contínua; pair e entrega precisam ser validados com conta e grupo autorizados.

## Fora do runtime

`api/main.py` e `cloudflare/recovered/` são legados para referência, não devem ser publicados. IA/RAG continuam opcionais e não fornecem preços. Não foram adicionados novos serviços pagos. Testes simulados/E2E locais não comprovam disponibilidade nem permissões de provedores reais.
