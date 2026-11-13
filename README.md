# Ofertafiliado

Plataforma em construção para descoberta, curadoria e distribuição autorizada de ofertas de afiliados.

## Estado atual

- O protótipo legado usa FastAPI e armazenamento JSON local. Ele não deve ser exposto publicamente.
- A interface React/TypeScript é compilada para uma prévia estática; quando explicitamente configurada, também pode encaminhar a API autenticada.
- O backend modular Cloudflare Workers + D1 é experimental. Usa Google OAuth, sessões, organizações, RBAC, campanhas, conexões cifradas, regras de busca, destinos Telegram verificados e aprovação de publicações.
- O D1 `ofertafiliado-staging` está separado da produção e recebeu as migrações experimentais. O backend novo ainda não foi implantado: o Worker remoto existente `central-afiliados-api` continua ligado ao D1 legado de produção. Este trabalho não alterou o Worker nem o banco de produção.
- Não há ainda busca real de marketplace nem envio de mensagens. Aprovar um job não publica a oferta.

## Desenvolvimento local

```bash
npm ci --prefix cloudflare
npm run lint --prefix cloudflare
npm test --prefix cloudflare
npm ci --prefix frontend
npm run lint --prefix frontend
npx --prefix frontend tsc --noEmit --jsx react --esModuleInterop --target ES2020 --moduleResolution node --skipLibCheck frontend/app.tsx frontend/connected.tsx
npm --prefix frontend run build
npm test --prefix frontend
```

Para executar o protótipo FastAPI legado, consulte `requirements.txt` e `api/main.py`. Não use dados, tokens ou contas reais nesse protótipo.

## Documentação de engenharia

- [`AGENTS.md`](AGENTS.md): regras de implementação e critérios de pronto.
- [`ARCHITECTURE.md`](ARCHITECTURE.md): arquitetura, contratos e limites conhecidos.
- [`docs/PRODUCT.md`](docs/PRODUCT.md): escopo e fases do produto.
- [`docs/SECURITY.md`](docs/SECURITY.md): riscos e controles obrigatórios.
- [`docs/DECISIONS.md`](docs/DECISIONS.md): decisões arquiteturais.
- [`docs/INTEGRATIONS.md`](docs/INTEGRATIONS.md): evidências oficiais e bloqueios das integrações.
- [`docs/RAG.md`](docs/RAG.md): desenho futuro de recuperação documental.
- [`task.md`](task.md): ordem de trabalho, estado e evidências.
- [`CONTRIBUTING.md`](CONTRIBUTING.md): branches, ambientes e comandos de verificação.

## Antes de usar publicamente

Ainda são necessários OAuth Google e primeiro owner reais, secrets permanentes, domínio próprio, validação do Worker no ambiente autorizado, credenciais de marketplace, bot/destino Telegram de teste, busca de ofertas reais, fila de publicação, revisão de segurança e piloto. Consulte `task.md` para a lista atualizada. Nenhuma integração comercial foi validada com credenciais reais.
