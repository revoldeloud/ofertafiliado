# Especificação de funcionalidades — Pesquisa competitiva de plataformas de afiliados

**Projeto:** Central de Afiliados (nova plataforma)  
**Data:** 2026-11-12  
**Status:** Especificação e benchmark; NÃO representa funcionalidades implementadas.  
**Objetivo:** consolidar as informações levantadas na pesquisa competitiva da conversa e transformá-las em requisitos verificáveis de produto e engenharia.

## 1. Escopo e cuidados de interpretação

Distinguir **marketplaces/programas de afiliados** (origem de produtos e comissões) de **plataformas de automação** (descoberta, curadoria e distribuição). As funcionalidades de concorrentes abaixo são **alegações de páginas públicas**, não resultados de testes autenticados. Preços foram mencionados na pesquisa anterior e podem mudar; confirmar antes de usar comercialmente. Não assumir que API de catálogo equivale a API de geração de links afiliados. Não assumir que pareamento por QR Code do WhatsApp seja integração oficial ou permita publicar em grupos.

## 2. Benchmark de concorrentes

| Plataforma | Recursos relatados na pesquisa | Principal vantagem observada | Site | Validação pendente |
|---|---|---|---|---|
| Afiliou | Radar de produtos; espião de grupos; fila de envios; múltiplos números WhatsApp; IA para textos; atendente virtual; extensão Chrome; links de entrada com rotação; métricas | Amplitude do fluxo operacional | https://afiliou.pro/ | Testar painel autenticado, limites e métodos de integração |
| Afilira | Shopee, Mercado Livre, Amazon, Magalu, AliExpress e redes; conversão de links; monitoramento de grupos; filtros; Telegram; extensão; webhooks em plano empresarial | Variedade de fontes e canais | https://afilira.com/ | Confirmar conectores, permissões e escopo real |
| AfiliFlow | Campanhas por nicho; monitoramento de grupos; filtros por palavras-chave e preço; textos por IA; fila e prioridades; links curtos e redirecionamento | Organização por nicho | https://afiliflow.com.br/ | Testar fluxos e confiabilidade |
| Afflink | WhatsApp/Telegram; modo copiador; múltiplos marketplaces; sub_id por grupo; relatórios; CSV; webhooks/API em plano superior | Rastreabilidade por destino | https://afflink.com.br/ | Validar relatórios e limites de APIs |
| AchadoBot | Catálogo Shopee; buscas salvas; comissão estimada; QR Code/código de pareamento; agendamento; deduplicação; histórico | Fluxo de busca a publicação | https://achadobot.com/ | Confirmar método de WhatsApp e disponibilidade |

**Preços anunciados no levantamento anterior (não verificados novamente):** Afiliou Pro Evo R$129,99/mês; Afilira R$47/R$97/R$197; AfiliFlow R$52,90/R$179,90; Afflink R$38,90/R$99/R$249; AchadoBot R$59,90. Não utilizar esses valores como fatos atuais sem nova verificação.

## 3. Fontes de produtos e afiliados

| Fonte | Integração pretendida | Restrição importante |
|---|---|---|
| Shopee | Pesquisa por palavras-chave/categoria, ofertas, links afiliados quando autorizados | Exige credenciais e elegibilidade de API de afiliados |
| Mercado Livre | OAuth para recursos disponíveis, pesquisa em catálogo, ingestão de links válidos de afiliados | OAuth e API de catálogo NÃO garantem geração automatizada de links afiliados |
| Amazon | Busca e detalhes via API disponível para contas elegíveis | Acesso sujeito a requisitos e políticas do programa |
| AliExpress | Produtos e links conforme programa e credenciais disponíveis | Confirmar API, termos e regiões |
| Magalu, Afilio, Admitad e outros | Conectores futuros com contrato por provedor | Disponibilidade e atribuição variam |

## 4. Requisitos funcionais por prioridade

### P1 — MVP utilizável de ponta a ponta

**FR-001 — Contas e permissões:** cadastro, login, recuperação, sessões seguras, espaços de trabalho e papéis mínimos (proprietário, operador). Critério: usuário A não acessa dados ou credenciais de B.

**FR-002 — Central de conexões:** adicionar, testar, renovar e revogar conexão; mostrar status, escopos, última sincronização e erro acionável. Credenciais somente no servidor, criptografadas.

**FR-003 — Conector Shopee:** buscar produtos por nicho, palavras-chave, faixa de preço e outros filtros suportados; armazenar fonte, ID, título, URL, preço observado, horário de consulta e metadados disponíveis. Não fabricar desconto ou comissão.

**FR-004 — Conector Mercado Livre:** autenticação OAuth quando aplicável; busca de catálogo; aceitar links de afiliados obtidos por fluxo autorizado. Marcar geração automática de link como `unsupported` até comprovação oficial.

**FR-005 — Campanhas por nicho:** criar campanha com nome, marketplace, palavras-chave incluídas/excluídas, preço máximo/mínimo, desconto mínimo verificável, intervalo, destinos e status. Critério: salvar, editar, pausar e retomar.

**FR-006 — Curadoria:** pontuação determinística de relevância; filtros de qualidade e exclusão; deduplicação por marketplace + product_id + destino + janela de tempo; opção de revisão manual.

**FR-007 — Links afiliados:** separar `product_url`, `affiliate_url`, `tracking_id`, `link_status` e origem; não publicar como afiliado quando link não estiver validado; rastreamento sujeito a termos e consentimento.

**FR-008 — Telegram:** bot com token seguro, validação de acesso aos chats e envio somente a grupos/canais onde tenha permissão. Log de ID da mensagem, horário, sucesso/erro e tentativas.

**FR-009 — Fila e agendamento:** agendar publicações com fuso horário, limites por canal, retentativas com backoff, idempotência, pausa automática em falha de autorização e botão de interrupção.

**FR-010 — Editor de publicações:** modelo por nicho, título, imagem autorizada, preço verificado com timestamp, CTA e link; pré-visualização e aprovação opcional.

**FR-011 — Histórico e métricas:** produtos encontrados, filtrados, aprovados, enviados, falhas, cliques próprios quando legítimos, conversões/comissões somente se a fonte oferecer dados confiáveis. Diferenciar estimado de confirmado.

**FR-012 — Dashboard mobile-first:** navegação lateral funcional no celular, páginas de campanhas, conexões, produtos, fila, publicações, métricas e configurações; estados vazios, carregamento e erros.

### P2 — Diferenciação

**FR-013 — Central de IA:** conectores para APIs de modelos comerciais e endpoints LLM próprios/locais; escolha de modelo, teste, limites de custo/tokens, prompts versionados e fallback. Segredos protegidos.

**FR-014 — Curadoria por IA:** classificar adequação ao nicho, sugerir copy e priorização; IA nunca altera fatos de preço, desconto, estoque, comissão ou URL sem validação na fonte.

**FR-015 — RAG:** recuperar documentação autorizada, políticas de campanhas, histórico de decisões e catálogo permitido; indexação com isolamento por workspace, citações internas e controle de acesso. Não usar RAG como fonte de preço em tempo real.

**FR-016 — WhatsApp:** investigar e implementar **somente** caminhos permitidos e sustentáveis de envio, especialmente limitações de grupos na plataforma oficial. Oferecer conexão por número/código/QR apenas quando o método escolhido for autorizado e tecnicamente compatível; nunca prometer envio universal a grupos.

**FR-017 — Regras avançadas:** prioridade por campanha, limites diários, horários silenciosos, alertas, validação de estoque/preço antes de enviar e proteção contra repetição.

**FR-018 — Links e landing pages:** páginas de ofertas, encurtamento e rastreamento respeitando políticas dos marketplaces e privacidade.

**FR-019 — Webhooks e exportações:** eventos de publicação/campanha, CSV, integrações externas com autenticação e assinatura.

**FR-020 — Espelhamento/monitoramento:** apenas grupos e canais com autorização explícita; cumprir regras do canal, privacidade e limites da plataforma; sem coleta invasiva.

### P3 — Expansão

**FR-021 — Multiusuário avançado:** equipes, permissões granulares e auditoria.

**FR-022 — Extensão de navegador:** importar produtos/links de páginas permitidas, com revisão de permissões.

**FR-023 — Atendente IA:** responder perguntas com base em fontes verificadas, escalar para humano e registrar consentimento quando necessário.

**FR-024 — Mais marketplaces:** arquitetura de adaptadores para Amazon, AliExpress, Magalu, Afilio, Admitad e parceiros futuros.

## 5. Fluxos de usuário

1. **Onboarding:** criar workspace → conectar provedor → validar credenciais → conectar destino Telegram → configurar campanha → executar teste → ativar.
2. **Busca e publicação:** agendador → consulta oficial → normalização → filtros → deduplicação → validação de link → texto/IA opcional → aprovação (quando exigida) → fila → envio → auditoria.
3. **Falha:** token revogado, rate limit, preço expirado ou destino sem permissão → impedir envio → registrar erro → alertar operador → permitir reprocessamento idempotente.
4. **WhatsApp:** verificar método e elegibilidade antes de habilitar qualquer botão de publicação; exibir claramente limitações por tipo de conta e destino.

## 6. Contratos de dados propostos

Entidades principais: `users`, `workspaces`, `memberships`, `provider_connections`, `destinations`, `campaigns`, `campaign_rules`, `products`, `product_snapshots`, `affiliate_links`, `post_templates`, `publication_jobs`, `publication_attempts`, `click_events`, `conversion_imports`, `ai_providers`, `ai_prompt_versions`, `audit_events`.

Campos mínimos em produto: `provider`, `external_id`, `title`, `category`, `price`, `currency`, `observed_at`, `source_url`, `image_url`, `availability`, `metadata`. Em publicação: `campaign_id`, `destination_id`, `product_id`, `affiliate_link_id`, `scheduled_at`, `status`, `idempotency_key`, `attempt_count`, `last_error`.

## 7. Requisitos não funcionais

- Segredos criptografados em repouso e não expostos no frontend/logs; rotação e revogação.
- OAuth com state/PKCE quando suportado, verificação de callbacks e permissões mínimas.
- Isolamento de dados por workspace; LGPD, retenção configurável e exclusão.
- Logs estruturados, auditoria de envios, métricas de fila, alertas e backups.
- Rate limits, retries com jitter, circuit breaker e dead-letter queue.
- Testes unitários de filtros/links, integração com mocks de provedores, E2E de campanha e teste de interface mobile.
- Termos de uso dos provedores como requisito de aceitação; proibir spam e envios a destinos sem autorização.

## 8. Critérios de aceite do primeiro lançamento

- Usuário autenticado consegue criar uma campanha e conectá-la a um destino Telegram autorizado.
- Busca Shopee real funciona com credenciais válidas, ou demonstra erro explícito e recuperável quando indisponível.
- Cada publicação usa preço e link verificados e evita duplicação dentro da janela configurada.
- Pausar campanha impede novos jobs; retentativas não geram envio duplicado.
- Histórico apresenta evidência de envio e falhas; dashboard funciona no celular.
- Integrações ainda não suportadas aparecem como indisponíveis/experimentais, nunca simuladas como prontas.

## 9. Sequência de entrega

**Fase 0:** documentação, contratos de integração, ADRs, modelo de dados, testes de segurança.  
**Fase 1:** autenticação, PostgreSQL, frontend, campanhas, conexão e envio Telegram.  
**Fase 2:** Shopee real, normalização, busca, links, fila e relatórios.  
**Fase 3:** IA API/LLM, prompts, curadoria, RAG com fontes autorizadas.  
**Fase 4:** Mercado Livre conforme capacidades oficiais, WhatsApp conforme elegibilidade e novas fontes.  
**Fase 5:** extensão, equipes, automações avançadas e analytics.

## 10. Fontes públicas citadas na pesquisa anterior

- https://afiliou.pro/
- https://afilira.com/
- https://afiliflow.com.br/
- https://afflink.com.br/
- https://achadobot.com/

**Nota de evidência:** este documento consolida a análise já apresentada na conversa; não foi realizada uma nova auditoria autenticada dos concorrentes para esta versão. Antes de implementar recursos que dependem de APIs externas, confirmar documentação oficial, elegibilidade, limites, política de automação e contratos vigentes.
