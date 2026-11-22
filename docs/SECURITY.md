# SECURITY.md — Segurança e conformidade

## OAuth Mercado Livre — 22/11/2026

O fluxo está implantado em produção. A API mantém `state` de uso único e client secret temporário cifrado; o callback aceita somente a origem HTTPS configurada. Migração 0005 aplicada. Verificação de deployment confirma `PUBLIC_APP_ORIGIN`, binding D1, binding frontend→API, segredos preexistentes e cron intactos. Testes do fluxo usam provedores simulados; a autorização do proprietário e os scopes reais ainda não foram homologados.

## Revisão de 15/11/2026

Controles adicionais locais/sandbox: deduplicação no INSERT entre campanhas, pausa global também no teste de destino, invalidação da autorização dos destinos após troca do token, papel revalidado no SQL de reverificação, rotação criptográfica com compare-and-set, limite de bytes durante leitura de JSON e comparação da origem completa no CSRF. Ver regressões em `cloudflare/tests/http.test.mjs`, `publications.test.mjs` e `connections.test.mjs`.

Continuação: membros aceitos agora podem ser removidos pelo proprietário, com auditoria transacional e proteção da titularidade. Mensagens de teste usam reserva atômica e compartilham intervalo/quota com a fila. Credenciais Shopee foram testadas mediante autorização, apenas em memória; relatório sanitizado em `docs/evidence/shopee-live-2026-11-15.json`.

Limites: requisições já emitidas ao provedor não podem ser desfeitas por pausa posterior; falhas de teste consomem quota conservadoramente. A homologação Shopee foi feita pela API local; Access real, Telegram real e implantação das correções continuam pendentes. Ver `docs/AUDIT.md`.

## Riscos prioritários
Exposição de tokens, publicação não autorizada, vazamento entre organizações, SSRF via URLs de imagens/webhooks, abuso de automação, prompt injection, falsificação de preço e custos de LLM sem controle.

## Controles obrigatórios antes de produção
- Autenticação robusta, MFA opcional, RBAC e verificação de ownership em **cada** recurso.
- Segredos em cofre/KMS; criptografia em repouso e trânsito; nunca retornar token bruto à UI.
- OAuth com `state`/PKCE quando aplicável, scopes mínimos, expiração e revogação.
- Permissões explícitas por destino; allowlist de destinos e confirmação de testes.
- Rate limit por tenant/provedor/destino; quotas, cooldown, deduplicação e opt-out.
- Validação de URLs (HTTPS, hosts permitidos, bloqueio de IPs internos e redirecionamentos perigosos).
- Logs sem segredos, auditoria imutável de publicação, alertas de falhas e kill switch.
- Política de retenção, exportação/exclusão, base legal LGPD e resposta a incidentes.
- Testes de isolamento multi-tenant, injeção, autenticação, autorização e idempotência.

## Controles implementados (testados em sandbox)
- Identidade: JWT do Cloudflare Access verificado (RS256, `iss`, `aud`, `exp`/`nbf`, JWKS com cache e rotação). Sem JWT válido: 401. Provisionamento só para `OWNER_EMAILS` ou convidados.
- Autorização: papel revalidado no próprio SQL de cada gravação (resiste a revogação concorrente); 404 para quem não é membro (sem vazar existência); consultas sempre filtradas por organização.
- CSRF: mutações exigem `X-Requested-With`, `Origin` de mesma origem e `Sec-Fetch-Site` same-origin/none, além de `application/json`.
- Segredos: AES-256-GCM com AAD (org+provedor), rotação por `ENCRYPTION_KEY_PREVIOUS`, nunca retornados pela API, ausentes de logs e auditoria (testado).
- Mercado Livre OAuth: state imprevisível de uso único e 10 min, restrito ao proprietário e à mesma organização; host de callback fixado por `PUBLIC_APP_ORIGIN` em HTTPS; client secret temporário cifrado em D1; troca de código e armazenamento dos tokens só no backend.
- Publicação: destino verificado e habilitado, aprovação manual por padrão, deduplicação, limites por destino, kill switch por organização, entrega no máximo uma vez (claim atômico; falha de rede/5xx vira `UNKNOWN_DELIVERY` e exige confirmação para reenviar).
- URLs: HTTPS e allowlist de hosts para links de afiliado e imagens.
- Pendentes: MFA/política de sessão (delegados ao Access), LGPD (exportação/exclusão), threat model formal, testes de carga, validação com credenciais reais.

## Protótipo legado
`api/main.py` (FastAPI) não tem autenticação. Não executar fora de ambiente local controlado.

## IA
Tratar prompts e documentos como entrada não confiável; mascarar PII; limitar tokens e orçamento; bloquear ferramentas de publicação sem autorização explícita; validar saída com schema e dados de marketplace.
