# Contribuição e ambientes

## Branches e revisão
- Não enviar commits diretamente para `main`; abrir `feat/<escopo>` ou `fix/<escopo>` a partir de `main`.
- Toda mudança funcional passa por pull request e pelo workflow `Verificações`.
- Exigir lint, typecheck, build e testes verdes antes do merge; manter o PR como draft enquanto houver bloqueios de segurança ou credenciais.
- Nunca incluir `.env`, tokens, chaves, dados de clientes ou dumps de banco no Git.
- A proteção automática de `main` deve ser habilitada nas regras do repositório quando houver permissão administrativa disponível.

## Ambientes
- **Preview:** interface estática, sem conta, dados reais ou mutações na API.
- **Staging:** D1 isolado; o Worker novo ainda precisa ser implantado com binding exclusivamente para esse D1 antes de testar HTTP. Nunca reutilizar o Worker existente ligado ao banco legado de produção.
- **Produção:** exige OAuth real, primeiro owner provisionado, secrets no gerenciador, revisão de segurança e piloto aprovado. Não compartilhar banco ou credenciais entre staging e produção.

## Verificações locais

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
