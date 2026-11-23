# OfertaFiliado

## Revisão atual — 22/11/2026

Base React/TypeScript, Workers, Access e D1 preservada. O OAuth Authorization Code do Mercado Livre, incluindo callback fixo, está implantado e coberto por testes simulados; a autorização real da conta ainda precisa ser concluída. **Isso não comprova permissões reais nem homologação das integrações.** Mercado Livre não tem geração automática de links de afiliado homologada. WhatsApp usa Baileys em Durable Object Cloudflare; pareamento, envio real e reconexão em produção ainda precisam ser homologados. Consulte [auditoria atual](docs/AUDIT_2026-11-19.md), [arquitetura](ARCHITECTURE.md) e [implantação](docs/DEPLOY.md).

As seções datadas abaixo preservam o histórico. O manifesto `docs/evidence/release-2026-11-19.json` registra a publicação quando disponível.

O Mercado Livre agora tem fluxo OAuth Authorization Code implantado: state de uso único, segredo/token mantidos no servidor e callback HTTPS fixo. `PUBLIC_APP_ORIGIN` e a migração 0005 estão configurados no ambiente de produção. Cadastre a URI mostrada no painel do OfertaFiliado no Developer Center e conclua a autorização para validar a conta e as permissões. Isso não homologa links de afiliado.

Plataforma de descoberta Shopee, curadoria e publicação em destinos Telegram autorizados. A implementação ativa usa **Cloudflare Workers + D1 + React/TypeScript**. `api/` e `cloudflare/recovered/` são protótipos legados, fora da operação atual.

## Estado em 15/11/2026

Implementado e testado localmente: identidade Cloudflare Access, organizações e papéis, revogação de membros, credenciais cifradas, busca e catálogo Shopee com paginação, campanhas, aprovação manual por padrão, fila, agendador, deduplicação, limites compartilhados entre fila e mensagens de teste, pausa global e auditoria. A suíte padrão usa provedores simulados.

Em 15/11/2026, testes autorizados com a Shopee real confirmaram conexão, duas páginas de catálogo, normalização, cifra e isolamento pela API local. A pesquisa por palavra-chave foi **intermitente**: retornou resultados em uma execução e erro `10000` em outra, inclusive na última verificação. A aplicação distingue esse erro e não substitui buscas silenciosamente. [Evidências de ambas as execuções, sem credenciais](docs/evidence/shopee-live-2026-11-15.json).

As correções permanecem locais. Login Access real, operação em produção e piloto Telegram ainda precisam de homologação. Não considerar o projeto 100% pronto para produção. Consulte [a auditoria e as pendências](docs/AUDIT.md).

## Instalar e verificar

Requisito: Node.js 22.13 ou superior, com `node:sqlite`, e npm. Execute na raiz, em PowerShell, Linux ou macOS:

```sh
npm run install:all
npm run verify
```

`verify` executa sintaxe, testes do backend e segurança, typecheck TypeScript, build do frontend, simulações da interface, dois E2E com workerd/D1 local e auditoria npm das dependências de produção. Não faz deploy nem envia mensagens reais. O primeiro uso do Wrangler pode precisar de rede para preparar o runtime.

Verificações específicas:

```sh
npm test
npm --prefix cloudflare run check
npm --prefix cloudflare run test:e2e
npm --prefix cloudflare run test:e2e:full
```

O E2E integrado requer o build do frontend. Seus valores de autenticação e criptografia são exclusivamente de teste. O teste preserva e restaura um eventual `cloudflare/.dev.vars` existente no encerramento normal.

O smoke test real é separado: `node cloudflare/scripts/shopee-live.mjs --confirm-live`. Recebe JSON `{ "app_id": "...", "secret": "..." }` por stdin de um processo seguro, mantém credenciais e banco apenas em memória e emite relatório sem segredos. Não coloque valores reais no código, nos argumentos de comando ou em arquivos. Ele faz consultas reais e nunca envia mensagens. Validar a conexão não garante disponibilidade contínua da pesquisa.

## Operação

O navegador acessa o frontend protegido pelo Access. Requisições `/v1/*` chegam à API por service binding; a API verifica o JWT e o papel na organização. O cron descobre ofertas e despacha a fila. Credenciais de provedores são informadas na interface autenticada e cifradas no servidor; não coloque tokens no Git.

Ao trocar o token Telegram, reverifique e habilite novamente os destinos. A pausa global bloqueia também mensagens de teste; requisições já emitidas ao provedor não podem ser desfeitas. Entrega incerta exige confirmação humana antes de reenviar.

[Implantação](docs/DEPLOY.md) exige aprovação explícita. Nunca exponha o protótipo FastAPI sem autenticação.

## Escopo futuro

No histórico de 15/11, Mercado Livre e WhatsApp não estavam integrados; veja a revisão atual acima. IA/BYOK/Ollama, RAG, cliques e relatórios de comissões permanecem planejados. Exportação/exclusão de dados, testes de carga, recuperação de backup e revisão operacional também permanecem pendentes.

## Documentação

- [Contrato de desenvolvimento](AGENTS.md)
- [Produto](docs/PRODUCT.md)
- [Arquitetura](ARCHITECTURE.md)
- [RAG](docs/RAG.md)
- [Tarefas e histórico](task.md)
- [Segurança](docs/SECURITY.md)
- [Decisões](docs/DECISIONS.md)
- [Auditoria de 15/11/2026](docs/AUDIT.md)

## Preços automáticos monitorados

O painel **Buscas monitoradas** repete consultas Shopee/Mercado Livre de hora em hora até diariamente, e mantém histórico de novos itens e quedas entre observações. É somente radar: não envia ofertas automaticamente. Cada ciclo consulta até uma página de 30 itens retornada pela API, não todo o catálogo.

Na descoberta manual e nas campanhas, escolha **Menor preço** ou **Melhor oferta**. Menor preço ordena os produtos elegíveis pelo valor atual. Melhor oferta usa queda anterior realmente observada, desconto, nota, vendas e comissão conforme os campos que a fonte disponibiliza. Busca manual também aceita limites de preço e mínimos de desconto, comissão e nota. A ordenação local compara os produtos recebidos no lote do provedor; não representa uma varredura de todo o catálogo.

Cada busca Shopee registra o `priceMin` efetivamente observado pela API. Se o menor preço do mesmo produto cair em relação a uma consulta anterior feita nos últimos sete dias, a oferta mostra "De (monitorado)" riscado e o "Por" atual. A mensagem explica que variações/SKUs podem alterar o menor preço. Na primeira consulta, o sistema ainda não possui um preço anterior comprovado e publica apenas o atual e o percentual de desconto retornado pela Shopee. `priceMax` **não** é o preço antigo e cupons não são inventados.

O banco D1 guarda mudanças de preço observadas por oferta e por monitor nas tabelas `offer_price_observations` e `search_monitor_items`, além de novos itens/quedas em `search_monitor_events`. A migração `0008_search_monitors.sql` deve ser aplicada antes do deploy. Não há scraping nem cálculo de "preço antigo" a partir de desconto percentual. Nenhuma API validada oferece cupom e preço final universais para buscas de afiliado: a API de ofertas Shopee não documenta cupom em `productOfferV2`; cupons ML documentados são campanhas do vendedor e alguns só descontam no checkout. O sistema não calcula preço de cupom nem cria link de resgate.


