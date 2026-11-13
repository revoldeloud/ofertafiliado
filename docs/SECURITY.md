# SECURITY.md — Segurança e conformidade

## Riscos prioritários
Exposição de tokens, publicação não autorizada, vazamento entre organizações, SSRF via URLs de imagens/webhooks, abuso de automação, prompt injection, falsificação de preço e custos de LLM sem controle.

## Controles obrigatórios antes de produção
- Autenticação robusta, MFA opcional, RBAC e verificação de ownership em **cada** recurso.
- Segredos em cofre/KMS; criptografia em repouso e trânsito; nunca retornar token bruto à UI.
- OAuth com `state`/PKCE quando aplicável, scopes mínimos, expiração e revogação.
- Convites de organização de uso único, expiração curta, token e e-mail em hash no banco, papéis limitados; somente e-mail verificado do provedor pode resgatar, e identidade permanece vinculada por emissor + `sub`.
- Permissões explícitas por destino; allowlist de destinos e confirmação de testes.
- Rate limit por tenant/provedor/destino; quotas, cooldown, deduplicação e opt-out.
- Validação de URLs (HTTPS, hosts permitidos, bloqueio de IPs internos e redirecionamentos perigosos).
- Logs sem segredos, auditoria imutável de publicação, alertas de falhas e kill switch.
- Política de retenção, exportação/exclusão, base legal LGPD e resposta a incidentes.
- Testes de isolamento multi-tenant, injeção, autenticação, autorização e idempotência.

## Aviso sobre o MVP atual
`api/main.py` ainda expõe endpoints de campanha e publicação sem login. Executar somente localmente, em ambiente controlado e não público. Não colocar em produção até corrigir.

## IA
Tratar prompts e documentos como entrada não confiável; mascarar PII; limitar tokens e orçamento; bloquear ferramentas de publicação sem autorização explícita; validar saída com schema e dados de marketplace.
