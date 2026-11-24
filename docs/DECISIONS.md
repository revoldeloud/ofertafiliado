## ADR — 2026-11-23 — Formato de mensagem de oferta

**Decisão:** usar título simples, preço anterior somente com observação histórica maior comprovada, linha `💥Por`, e link do produto sob `📦 Compre aqui`. Remover cabeçalho promocional redundante e a linha de desconto. Preservar `#publicidade`. Aplicar o formato ao envio automático e ao compartilhamento manual.

**Cupons:** a API de ofertas usada não disponibiliza um link de resgate verificável, e o armazenamento atual não persiste esse URL. Não converter código de cupom em link nem fabricar uma URL. O campo de cupom permanece condicional à existência de dados reais.

**Validação:** 147 testes backend, 28 frontend, sintaxe, dry-run Wrangler e CI passaram. PR #23 mesclado; API publicada com 100% na versão `a23af621-d567-4ec2-a2df-cd86fa325db0`. O modelo D1 foi atualizado e o job WhatsApp pendente foi alterado antes do envio; o envio às 11:35:16 BRT foi registrado como aceito pelo Baileys, sem erro. Isso não equivale a confirmação de recebimento ou leitura.

## ADR — 2026-11-23 — Reduzir atraso de despacho em campanhas

**Incidente:** a conexão WhatsApp estava verificada e a fila de produção recebia ofertas. O Cron do Worker disparava a cada cinco minutos enquanto os destinos permitem publicação a cada 15 minutos. Os registros reais mostraram intervalos de 20 minutos entre três envios; os jobs foram aceitos pelo Baileys e receberam IDs, mas isso não confirma entrega ou leitura no grupo.

**Decisão:** executar o agendador uma vez por minuto para reduzir a espera de despacho de até cinco minutos depois que o job se torna elegível. Manter intactos os limites de 15 minutos, teto diário, autorização do grupo, deduplicação e fila idempotente. Um minuto é a frequência máxima suportada por Cron Triggers.

**Validação:** 147 testes backend, checagem de sintaxe e dry-run Wrangler passaram. O Cron de produção foi atualizado às 09:55:11 de Brasília para `* * * * *`; o arquivo `cloudflare/wrangler.jsonc` deve permanecer alinhado. O job que aguardava foi registrado como `sent` às 10:00:12 de Brasília, com ID do Baileys, depois do intervalo mínimo; o Cron de um minuto permanece ativo. Isso confirma aceite pelo método de envio, não recebimento ou leitura. O código ainda não registra recibos de entrega/leitura do WhatsApp.

## ADR — 19/11/2026 — Integração incremental autorizada

Preservar Workers/D1/Access/React; adaptadores Mercado Livre e canal WhatsApp independentes, sem copiar fontes sem licença explícita. D1/Cron resolvem cursor, modelos e filas, sem n8n/PostgreSQL no núcleo. WhatsApp usa Baileys não oficial em Durable Object, com consentimento explícito, sessão cifrada e aviso no painel. Rede/5xx/envio sem ID não têm fallback nem retry cego; entrega incerta consome intervalo/quota e impede recriação duplicada.

Mercado Livre usa token/refresh cifrado e lease contra renovação concorrente. 403 não é contornado. Sem contrato autorizado de geração de links homologado, permitir vínculo declarado do painel oficial sem afirmar atribuição de comissão. Não inventar preço/cupom.

Autorização explícita do proprietário nesta sessão cobre merge/deploy sem gastos, preservando audiência e segredos. Migração aditiva 0004 e regressões antes de publicação. Auditoria e limites: `AUDIT_2026-11-19.md`, `task.md`.

## ADR — 2026-11-16 — Relevância e paginação da busca Shopee

**Incidente:** a tela apresentava etiquetas NFC, ferramentas e outros produtos fora do nicho ao pesquisar peças de computador, e a consulta seguinte falhava com GraphQL `10000`. O backend anterior concatenava nicho e palavras-chave numa única `keyword`, recebia produtos sem validação de título e os ranqueava prioritariamente pelo desconto. O frontend também exibia ofertas previamente salvas quando não havia nova busca concluída.

**Decisão:** em busca textual, palavras-chave específicas prevalecem sobre o nicho; solicitar `sortType:1` (ordenar por relevância, conforme referências de integrações públicas), validar os títulos por termos relevantes e sinônimos determinísticos e rejeitar itens claramente fora do assunto antes de persisti-los/enfileirá-los. Manter ranking por desconto apenas dentro de níveis equivalentes de relevância. Não gerar nem simular itens e não substituir a palavra-chave por catálogo.

**Paginação:** atender dois blocos da interface com uma página do provedor consultada com o dobro do limite (até 60 itens). A primeira navegação do botão Próxima não precisa invocar `page:2` na API, mas falhas 10000 em outras páginas ou consultas continuam possíveis. Exibir erro explícito e preservar os últimos resultados bem-sucedidos; ao começar outra busca não reapresentar ofertas antigas.

**Validação:** workflow CI/CD 43933645548 executou `npm run verify` e publicou ambos Workers com sucesso. Testes usam mocks, e validação real do contrato regional da Shopee no painel autenticado continua pendente. Página brasileira `https://affiliate.shopee.com.br/open_api/home` exige login/JavaScript; explorador público `https://open-api.affiliate.shopee.vn/explorer/v2` confirma a operação `productOfferV2` mas não substitui autenticação/testes no Brasil.

## ADR — 2026-11-16 — Comparação de preços Shopee sem dados inventados

A documentação pública da Open API de Afiliados indica `priceMin` (menor preço de variações), `priceMax` (maior preço de variações) e `priceDiscountRate` (taxa de desconto) no `productOfferV2`, mas não comprova um campo de preço de tabela original exato. A página brasileira `https://affiliate.shopee.com.br/open_api/home` requer JavaScript/autenticação e não expõe esse contrato por leitura pública.

**Decisão:** não inverter o percentual para publicar um preço antigo preciso e nunca equiparar `priceMax` a preço original. Criar `offer_price_observations` para registrar mudanças efetivamente observadas em `priceMin` ao longo das consultas, isoladas por organização/produto. Usar exclusivamente um preço maior observado nos sete dias anteriores para o campo "De (monitorado)", com data e ressalva de que o menor preço pode variar por SKU. Na primeira consulta não há preço anterior comprovado; publicar apenas preço atual e percentual de desconto quando retornados pela Shopee. Dados de cupom só quando houver origem oficial validada.

**Operação:** migração idempotente `0003_offer_price_observations.sql` aplicada antes do deploy do Worker de API. E2E, testes de contrato e de comportamento de preços devem passar antes da publicação. Mensagem HTML para Telegram mantém caracteres escapados e quebras de linha reais; jobs congelam os valores no enfileiramento. Histórico antigo não é reconstruído retroativamente.

## ADR — 2026-11-16 — Automação configurada uma vez com interface progressiva

**Problema:** o formulário de campanha expunha nome, marketplace, termos, exclusões, preços e intervalo antes de explicar o envio, confundindo-o com o modelo de mensagem.

**Decisão:** concentrar o fluxo inicial em nicho, destino Telegram verificado e consentimento expresso de publicação sem aprovação. Derivar nome da automação do nicho se estiver vazio; preservar os demais campos no painel avançado. O backend mantém o contrato e as checagens de acesso, deduplicação, rate limit, opt-in e pausas. Campanhas são persistidas e reutilizadas; com grupo pronto, a interface tenta ativar após gravar, e avisa se ficou somente como rascunho. A navegação Automações aponta para o agendador real em vez de uma tela de planejamento.

**Integridade:** prévia de texto usa valores fictícios identificados como exemplo e não alimenta os jobs. A renderização da publicação permanece separada da UI; campos de preço anterior/cupom só entram em mensagens reais quando forem verificados e persistidos por integrações oficiais. WhatsApp e Mercado Livre permanecem indisponíveis.

# DECISIONS.md — Registro de decisões arquiteturais

## ADR — 2026-11-22 — Cursor por etiqueta nas campanhas automáticas

**Incidente:** a campanha ativa tinha etiquetas independentes separadas por vírgulas (SSD, memória RAM, teclado, monitor, placa de vídeo etc.). O agendador as juntava em uma única frase e aplicava o filtro estrito a todas as palavras ao mesmo tempo. As chamadas à Shopee retornavam HTTP 200, mas a campanha encerrava como `no_candidates`; o último envio registrado era de 20/11 às 14:25 (Brasília).

**Decisão:** cada etiqueta é uma consulta independente. Dentro de uma etiqueta composta, como “placa de vídeo”, todos os termos significativos continuam obrigatórios no título. Um cursor persistente rotaciona entre etiquetas e páginas, com no máximo duas páginas do provedor por execução; preço, exclusões, link de afiliado verificado, deduplicação, aprovação e intervalo do destino continuam obrigatórios. A busca manual mantém sua regra estrita atual.

**Migração e validação:** adicionar `campaigns.keyword_cursor` pela migração aditiva `0006_campaign_keyword_cursor.sql`. PR #12 passou no workflow (138 testes backend e verificações do repositório) e foi mesclado. Em 22/11, migração e API foram publicadas com 100% do tráfego, mantendo cron `*/5`, D1 e segredos. A execução programada seguinte enfileirou uma oferta e o Telegram aceitou o envio (ID do provedor registrado). Isso prova funcionamento do caminho de publicação e aceite pelo provedor; não prova leitura pelo destinatário. Ver `docs/evidence/publication-recovery-2026-11-22.json`.

## ADR — 2026-11-22 — OAuth Mercado Livre em produção
Adotar Authorization Code oficial e callback fixo `https://ofertafiliado.deverestystudio.workers.dev/v1/oauth/mercado_livre/callback`. A migração aditiva 0005 e versões API/frontend foram publicadas em 22/11; cron de cinco minutos e bindings foram conferidos após o deploy. Backup D1 pré-migração exportado localmente para esta operação. Autorização/escopos reais e links de afiliado permanecem sem homologação até o proprietário cadastrar a URI e autorizar a aplicação no Developer Center.

## ADR — 2026-11-22 — OAuth Mercado Livre no backend
Substituir a colagem manual de access/refresh tokens por Authorization Code oficial. O navegador recebe somente a URL de autorização; o state aleatório é guardado por hash, de uso único, expira em 10 minutos, e liga usuário/organização. O client secret temporário fica cifrado em D1; o callback troca o code no backend e guarda access/refresh tokens cifrados no registro de conexão. O domínio vem de `PUBLIC_APP_ORIGIN` HTTPS fixo, não do cabeçalho Host. A URI deve ser cadastrada exatamente no Developer Center. Testes simulados validam isolamento, consumo único e formato do token exchange; autorização e escopos reais continuam pendentes. A API de afiliados não foi presumida nem implementada.

## ADR — 2026-11-15 — Credenciais coladas e atualização revisável

A captura de produção demonstra a interface anterior, com confirmação de reverificação apesar de conexão com erro. A consulta de leitura confirmou `PROVIDER_FAILURE`; o corpo da resposta 400 não foi fornecido, portanto sua causa permanece não confirmada. Normalizar somente espaços externos de App ID/Secret/token, preservando a rejeição de entradas vazias e espaços internos. Nunca registrar valores em erros/logs. Adicionar favicon SVG servido localmente e redirecionar o caminho legado `.ico` para ele.

Empacotar API e frontend por dry run e registrar versões atuais/escopo antes de pedir autorização de deploy. Nenhuma migração, mudança de credenciais ou publicação de mensagens faz parte dessa atualização. Ver `docs/RELEASE_2026-11-15.md`.

## ADR — 2026-11-15 — Shopee real, catálogo explícito e acessos revogáveis

**Evidência:** testes autorizados confirmaram `productOfferV2` com dados reais, imagens em `cf.shopee.com.br`, links em `s.shopee.com.br`, valores decimais como texto e paginação. A pesquisa foi intermitente: keyword funcionou em uma execução, mas retornou `10000: System Error` em outra, inclusive no último teste. A causa externa não foi determinada.

**Decisão:** verificar credenciais por consulta mínima sem keyword; oferecer catálogo sem filtros como opção explícita, sem fallback silencioso das campanhas; distinguir erro de sistema Shopee de lista vazia e de autorização; rejeitar respostas incompatíveis e redirecionamentos. Homologação feita pela aplicação local com SQLite em memória, não pela implantação remota. Credenciais fornecidas pelo usuário transitam apenas por memória/stdin e HTTPS ao endpoint oficial. Evidência sanitizada em `docs/evidence/shopee-live-2026-11-15.json`.

**Segurança:** remoção de membros aceitos é transacional, restrita ao proprietário, auditada e não permite remover proprietários. Convites ainda pendentes do membro removido são revogados na mesma transação. Mensagens de teste reservam um evento de auditoria atomicamente; a fila e os testes verificam as reservas e compartilham intervalo/quota. Reserva com falha também consome quota, preferindo evitar excesso de envios. Nenhuma migração ou ação remota foi necessária.

**Runtime:** o E2E workerd detectou que `redirect: 'error'` não é suportado pelo Workers. O conector usa `manual` e rejeita respostas 3xx sem reenviar autorização. Referência: [Request — Cloudflare Workers](https://developers.cloudflare.com/workers/runtime-apis/request/). A versão final foi novamente exercitada com a Shopee real e deve passar pelos E2E locais.

## ADR — 2026-11-15 — Verificação portátil e endurecimento da publicação

**Contexto:** a revisão encontrou testes quebrados em Windows, verificações dependentes de Bash/Python, duplicação concorrente entre campanhas e confirmações incorretas de credenciais na interface.

**Decisão:** usar Node.js para build e verificação local; converter URLs de arquivo com `fileURLToPath`; invocar a CLI JavaScript do Wrangler; preservar configurações locais e encerrar somente processos iniciados pelo teste. Revalidar duplicidade no próprio INSERT, respeitar a pausa global nos testes de envio, invalidar destinos quando o token mudar e verificar o papel no SQL da reverificação. A rotação de criptografia usa compare-and-set para não sobrescrever alterações concorrentes. JSON é limitado em bytes durante a leitura; CSRF compara a origem completa. A interface só confirma conexão verificada quando a API retorna sucesso de verificação.

**Consequência:** token Telegram salvo novamente exige reverificar e habilitar destinos. Requisições já enviadas não podem ser desfeitas. A entrega permanece local/sandbox; produção e funcionalidades de roadmap exigem evidências próprias. Nenhuma migração ou implantação remota foi feita nesta revisão. Pendências consolidadas em `docs/AUDIT.md`.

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

## ADR — 2026-11-14 — Identidade federada via Cloudflare Access
**Decisão:** a API não tem formulário de senha nem sessões próprias; a identidade vem do JWT do Access, verificado criptograficamente em cada requisição. Usuários só entram se forem proprietários listados em `OWNER_EMAILS` ou convidados. O bypass de desenvolvimento só existe com `ENVIRONMENT=development` e host `localhost`. **Consequência:** exige configurar o Access; login/MFA/revogação ficam com o Access; as rotas `/v1/auth/*` legadas são removidas.

## ADR — 2026-11-14 — API acessível somente por service binding
**Decisão:** `workers_dev=false` na API; o Worker do frontend (atrás do Access) repassa `/v1/*`. Mesma origem: sem CORS; defesa CSRF por cabeçalho customizado + Origin.

## ADR — 2026-11-14 — Entrega no máximo uma vez
**Contexto:** o Telegram não oferece idempotência. **Decisão:** claim atômico `approved→running`; só 429 (certamente não entregue) é reenviado automaticamente; rede/5xx/job preso viram `UNKNOWN_DELIVERY` e exigem confirmação humana. **Consequência:** prefere perder um envio a duplicar.

## ADR — 2026-11-14 — Mensagem congelada e dados da fonte
O texto aprovado é gravado no job (`message_text`) a partir do registro verificado da Shopee (preço com horário da consulta; desconto só se informado). Ofertas com mais de 24 h não são enfileiradas nem enviadas. Moeda BRL assumida pelo endpoint `.com.br`. Comissão é exibida como valor bruto da fonte, sem interpretação.

## ADR — 2026-11-14 — Aprovação automática é opt-in do proprietário
`auto_approve` por campanha, somente proprietário; o padrão continua aprovação manual (ADR-003).
# ADR — Recuperação limitada do erro Shopee 10000 (2026-11-16)

A API oficial respondeu intermitentemente com GraphQL `10000` em buscas por palavra-chave, inclusive durante homologação real anterior. Repetir a mesma consulta uma vez, após 250 ms, com nova assinatura. Se o erro persistir, devolver `SHOPEE_SYSTEM_ERROR` (502) sem substituir a consulta por catálogo. Não repetir 429, 401/403, falhas de rede ou outros erros. O limite evita uma sequência de requisições ao provedor e preserva a origem dos resultados.



## ADR — 2026-11-22 — Runtime Web Workers sem compatibilidade Node

**Problema:** o E2E workerd falhou antes de iniciar a sessão Baileys porque `nodejs_compat` expunha `process.getBuiltinModule`; o loader opcional do pacote então chamava `createRequire(import.meta.url)` com URL indefinida no bundle Worker. O entrypoint `@oxidezap/baileyrs/host` suporta os recursos nativos do Worker sem os módulos Node.

**Decisão:** remover `nodejs_compat` do Worker e aplicar no `postinstall` uma guarda mínima ao loader opcional da dependência: só usar `createRequire` quando `import.meta.url` for uma URL. No Worker, o loader passa a usar a implementação interna compatível com Web APIs. A compilação Wrangler continua passando. O workflow publica após a verificação obrigatória em push para `main`, além do acionamento manual.

**Ajuste adicional:** importar Baileys, QRCode e o WASM sob demanda apenas ao iniciar a sessão, para que os outros endpoints do Worker não carreguem o runtime WhatsApp. Reconexões usam backoff crescente e param após oito tentativas; o proprietário pode iniciar nova tentativa no painel. O polling de estado mostra QR/conexão sem exigir atualização manual.

**Ferramentas:** Wrangler atualizado de 4.162.0 para 4.166.0 após erros de runtime no E2E local; bundle segue abaixo de 3 MiB gzip. O E2E workerd ainda está em validação no CI.

## ADR — 2026-11-23 — Imagens Shopee na publicação WhatsApp

**Incidente:** campanhas ativas e autoaprovadas geraram ofertas, mas os envios WhatsApp falharam em `POST /send` com HTTP 400. A fila registrou `UNKNOWN_DELIVERY` e, corretamente, não repetiu os envios automaticamente. Os jobs continham URLs de imagem no host `cf.shopee.com.br`; a allowlist do Durable Object só aceitava `susercontent.com` e `mlstatic.com`.

**Decisão:** aceitar HTTPS em `shopee.com.br` e subdomínios, mantendo os hosts existentes e rejeitando qualquer outro host. A validação usa correspondência exata de domínio ou sufixo com ponto para evitar domínios como `shopee.com.br.example.net`. Adicionar teste unitário para o host real e hosts maliciosos similares.

**Entrega e cota:** as 19 respostas HTTP 400 aconteceram em `POST /send` e a validação de imagem ocorre antes de chamar `socket.sendMessage`; portanto essas tentativas não publicaram mensagem. Classificar erros de validação conhecidos do WhatsApp como falha definitiva, sem contá-los como entrega incerta nem reenviá-los. Não transformar os 19 jobs em envios retroativos; após limpar a classificação comprovada, deixar a automação gerar ofertas novas normalmente.
# ADR — 2026-11-23 — Prioridade de preço e curadoria de ofertas

**Decisão:** acrescentar dois modos explícitos à busca e às campanhas: lowest_price (preço atual crescente) e best_deal (queda de preço observada, desconto informado, avaliação, vendas e comissão disponíveis; preço crescente como desempate). Adicionar à busca manual filtros de preço mínimo/máximo e mínimos de desconto, comissão e avaliação. Persistir a preferência da campanha em D1 com migração aditiva; a opção padrão fica em best_deal.

**Limites:** a ordenação compara apenas resultados entregues pelo lote/página das APIs; não afirma encontrar o menor preço de todo o catálogo. Campos ausentes não são estimados. Cupom e preço final com cupom seguem indisponíveis sem campo oficial confirmado; o modo best_deal não simula preço com cupom. O Mercado Livre continua exigindo link de afiliado autorizado antes da publicação.

**Validação local:** 149 testes backend e 28 frontend, incluindo migração, criação/edição de campanha, ranqueamento e build/typecheck, passaram em 23/11/2026. **Produção:** PR #24 incorporado à main (`6e2c87aa68b21d45d0ebe2915af41ef305dfd15c`); CI hospedado passou. A migração D1 foi aplicada e a consulta de produção confirmou `ranking_mode` com padrão `best_deal`. API publicada com 100% na versão `c140d355-2482-48b8-b70b-b2ce5a0c5f82`; painel com 100% na versão `11bc8175-74da-4f18-b8dd-b58900563f8a`; Cron de um minuto preservado em 23/11/2026.


## ADR — 2026-11-23 — Radar recorrente sem publicação implícita

**Decisão:** adicionar buscas monitoradas independentes de campanhas, limitadas a 20 por organização, com intervalo mínimo de 60 minutos e máximo de 24 horas. Cada execução consulta uma página de até 30 resultados da API, compara observações anteriores e grava eventos de primeira aparição e queda de preço. Listagem, pausa, retomada, exclusão e histórico usam RBAC e isolamento por organização. Monitoramento é somente leitura; não cria jobs nem envia mensagens.

**Cupons:** a documentação oficial não declara cupom em `productOfferV2`; o Mercado Livre documenta campanhas de cupons de vendedores próprios, e cupom aplicado no checkout não garante preço final para qualquer comprador. Retirar a inferência de `couponCode` da busca Shopee. O feed segue consultável sem associar código ao preço/offer até contrato verificável.

**Validação e produção (23/11/2026):** PR #25 incorporado à `main` (merge commit `011cb935793de37a760b401e0eb870c195da862a`); workflow #45260111179 passou. Migração `0008_search_monitors.sql` está registrada no D1 e as três tabelas do radar foram confirmadas. API e painel estão publicados com 100% do tráfego. Ainda não houve consulta recorrente porque nenhuma busca foi cadastrada pelo proprietário. Evidências de deploy em `docs/evidence/search-monitors-release-2026-11-23.json`.

## ADR — 2026-11-24 — Mídia da vitrine pública

**Contexto:** a vitrine pública exibia uma única imagem e títulos sem limite visual; a busca GET não preservava de forma confiável o termo ao filtrar. Os adaptadores atuais dos marketplaces persistem apenas a imagem principal.

**Decisão:** restringir títulos de cards a duas linhas e corrigir a submissão GET da busca. Oferecer na edição do produto uma lista opcional de até 11 URLs extras de imagem, validadas por HTTPS e allowlist da loja correspondente; a imagem principal segue sendo fornecida pelo anúncio. Renderizar carrossel com rolagem horizontal/miniaturas, sem JavaScript inline. Aceitar somente links YouTube validados e embuti-los por youtube-nocookie.com com CSP específica. Guardar URLs adicionais em JSON via migração aditiva D1 e expor a leitura somente ao proprietário da organização.

**Limites:** não raspar páginas de marketplace nem fabricar mídia. Como os contratos atuais só retornam uma capa, a galeria completa exige URLs autorizadas fornecidas pelo proprietário. Upload de arquivos e extração automática de vídeos não fazem parte desta mudança. CI dos PRs #39, #40 e #41 passou; os PRs foram incorporados à `main`, a migração D1 foi confirmada e as versões de produção foram publicadas em 24/11/2026. Verificação visual em produção confirmou busca funcional e títulos com exatamente duas linhas.


## ADR — 2026-11-24 — Relevância da busca pública

**Incidente:** a busca por “notebook” apresentava primeiro acessórios recentes cujo título mencionava notebook, enquanto notebooks completos ficavam mais abaixo. A vitrine só considera ofertas publicadas em grupos nas últimas 24 horas, evitando expor snapshots antigos de preço.

**Decisão:** aplicar o termo de pesquisa na consulta D1 antes do limite de resultados e priorizar títulos que correspondam exatamente ao termo ou comecem por ele; em seguida, manter recência. Filtros de loja e preço continuam aplicados. Manter o limite de 24 horas e a origem de ofertas enviadas, sem criar produtos ou exibir preços expirados para aumentar artificialmente o catálogo.

**Validação:** PR #43 aprovado pelo workflow #153 e incorporado à `main`; o workflow de produção #155 passou. Em 24/11/2026, a busca ao vivo mostrou três títulos de notebooks completos no topo antes dos acessórios.
