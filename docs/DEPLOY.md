## Atualização vigente — 19/11/2026

A migração 0004 foi aplicada e o ledger `d1_migrations` registra 0001–0004 após conferência do esquema antigo. Para esta instalação, use `npx wrangler d1 migrations apply DB --remote`; não reaplique arquivos ALTER manualmente. Consulte `docs/evidence/release-2026-11-19.json` para versões e bookmark anterior à migração. A restauração não foi exercitada e reverter Worker não restaura o banco.

O workflow verifica PRs; o merge autorizado em `main` aciona o deploy de produção depois da verificação hospedada. Deploy externo nesta revisão foi autorizado pelo proprietário e preservou os bindings existentes. Nunca gere uma nova ENCRYPTION_KEY em uma instalação existente sem rotação planejada. Os comandos de criação de secrets abaixo servem para instalação inicial, não para substituir os valores atuais.

WhatsApp usa Baileys no Durable Object Cloudflare; nenhum servidor externo ou URL Evolution é necessário. A publicação do binding e da migração `v1-whatsapp-sessions` requer Wrangler. A sessão exige o segredo `ENCRYPTION_KEY` já configurado. O proprietário deve aceitar o risco não oficial, ler o QR e autorizar cada grupo. Alarmes tentam reconectar, mas a disponibilidade contínua não é garantida. Mercado Livre requer tokens/permissões e não dispõe de geração automática de links homologada nesta entrega.

OAuth Mercado Livre está publicado nesta instalação em 22/11/2026: `PUBLIC_APP_ORIGIN` usa `https://ofertafiliado.deverestystudio.workers.dev` e `0005_mercado_livre_oauth.sql` consta no ledger D1. URI fixa: `https://ofertafiliado.deverestystudio.workers.dev/v1/oauth/mercado_livre/callback`; cadastre-a exatamente no Developer Center. Para instalações novas, configure antes a origem HTTPS do frontend em `PUBLIC_APP_ORIGIN`, aplique a migração versionada e publique API/frontend. Nunca derive o callback do cabeçalho Host.

# DEPLOY.md — Colocar em produção (executar manualmente)

Nada aqui é executado automaticamente. Revise antes de cada comando.

## 1. Pré-requisitos
Node ≥ 22.13, conta Cloudflare com o D1 `central-afiliados-prod`, `npx wrangler login`.

## 2. Backup e migração do D1
O binding de produção `central-afiliados-prod` já está configurado em `wrangler.jsonc` com o ID `207c28be-a5a2-44bb-9589-cf6e98a732ef`. A migração `0002_p0_platform.sql` foi aplicada ao D1 de produção em 2026-11-14 e verificada; não a execute novamente nesse banco. Antes de qualquer nova migração, exporte um backup e confirme o banco selecionado.

Para um banco novo e vazio, instale as dependências e aplique as migrações versionadas:
```bash
cd cloudflare && npm ci
npx wrangler d1 migrations apply DB --remote
```

## 3. Segredos da API
```bash
openssl rand -base64 32 | npx wrangler secret put ENCRYPTION_KEY      # guarde uma cópia segura; sem ela as credenciais não decifram
echo "voce@exemplo.com" | npx wrangler secret put OWNER_EMAILS        # e-mails (separados por vírgula) que viram proprietários no 1º acesso
echo "https://SEUTIME.cloudflareaccess.com" | npx wrangler secret put ACCESS_TEAM_DOMAIN
echo "AUD_DA_APLICACAO_ACCESS" | npx wrangler secret put ACCESS_AUD
```
Rotação da chave: defina a nova em `ENCRYPTION_KEY` e a antiga em `ENCRYPTION_KEY_PREVIOUS`; cada credencial é recifrada no primeiro uso. Remova a antiga depois de uma verificação de cada conexão.

## 3b. Cloudflare Access
Zero Trust → Access → Applications → Self-hosted, no hostname do frontend (ex.: o `workers.dev` do Worker `ofertafiliado` ou domínio próprio), com política "Allow" para os e-mails autorizados. Copie o **Application Audience (AUD) tag** e o domínio da equipe para os segredos acima. Sem o Access na frente, a API responde 401 a tudo (falha segura).

## 4. Deploy (API primeiro, depois o frontend)
A versão P0 foi implantada em 2026-11-14. A API não deve ficar acessível por `workers.dev`; o frontend protegido usa service binding. Refaça o deploy somente depois de revisar bindings e secrets.
```bash
cd cloudflare && npx wrangler deploy          # substitui o Worker legado: rotas /v1/auth/* deixam de existir; workers.dev da API é desativado
cd ../frontend && npm ci && npm run build && npx wrangler deploy
```
O frontend acessa a API por service binding (`API` → `central-afiliados-api`); a API não fica exposta publicamente. O cron `*/5 * * * *` aciona descoberta e envios.

## 5. Primeiro uso
1. Entrar (Access) com o e-mail de `OWNER_EMAILS`. 2. Marketplaces → credenciais Shopee → verificar. 3. WhatsApp → aceitar o aviso, gerar QR e parear; atualizar o estado até conectar; listar e autorizar apenas grupos que consentiram. 4. Canais → configurar Telegram se necessário, habilitar destino e usar "Enviar teste". 5. Campanhas → criar → ativar. 6. Aprovar a primeira publicação na aba Publicações.

## 6. Reversão
Desative o cron e pause tudo em Configurações → "Pausar tudo agora". Reimplante a versão anterior com `npx wrangler rollback`. O 0002 é aditivo (não remove colunas); restaure o backup apenas se necessário.


### Radar de buscas monitoradas

A migração `0008_search_monitors.sql` cria o radar. Antes de publicar a API, faça backup do D1 selecionado, aplique as migrações versionadas pendentes por `npx wrangler d1 migrations apply DB --remote` e confirme `search_monitors`, `search_monitor_items`, `search_monitor_events` e a entrada 0008 em `d1_migrations`. Não aplique SQL manualmente fora do ledger. A migração é aditiva.
