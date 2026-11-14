#!/usr/bin/env bash
# Verificação completa (sem deploy, sem rede externa além do npm): sintaxe, testes, build, E2E em workerd e auditoria.
set -euo pipefail
cd "$(dirname "$0")/.."
echo "== Backend: sintaxe e testes";    (cd cloudflare && npm run check && npm test)
echo "== Backend: E2E workerd + D1";    (cd cloudflare && npm run test:e2e)
echo "== Frontend: tipos, build, UI";   (cd frontend && npm run build && npm test)
echo "== E2E integrado (2 Workers)";    (cd cloudflare && node scripts/e2e-full.mjs)
echo "== Auditoria de dependências de produção"; (cd frontend && npm audit --omit=dev)
echo "TUDO OK"
