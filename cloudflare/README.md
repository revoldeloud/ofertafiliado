# API (Cloudflare Worker `central-afiliados-api`)

Worker modular + D1. Rotas em `/v1/orgs/:org/...`; identidade exclusivamente pelo JWT do Cloudflare Access (verificado em `src/access.mjs`).

- `src/` código; `migrations/` esquema (0001 = retrato do banco existente, 0002 = P0); `tests/` testes; `scripts/` E2E.
- `recovered/` material do Worker legado, apenas para auditoria (não é usado).
- Testes: `npm test` (SQLite em memória), `npm run test:e2e` (workerd + D1 local + Telegram/Shopee simulados).
- Dev local: `.dev.vars` com `ENVIRONMENT=development`, `DEV_AUTH_EMAIL`, `OWNER_EMAILS`, `ENCRYPTION_KEY`; depois `npx wrangler d1 migrations apply DB --local && npx wrangler dev --local`.
- Deploy: ver `../docs/DEPLOY.md`.
