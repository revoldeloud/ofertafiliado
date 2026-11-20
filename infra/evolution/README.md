# Evolution API externa — operação sem novo serviço pago

O OfertaFiliado integra **Evolution API** por HTTP. O runtime e as sessões persistentes não cabem no Worker da aplicação. Nenhum servidor foi contratado ou criado nesta revisão. PostgreSQL/Redis só são necessários no host da Evolution se exigidos pela versão escolhida; o OfertaFiliado mantém D1 e Cron, sem n8n.

Use um servidor já disponível, com Docker, volumes persistentes, backups e HTTPS. Código e instalação oficiais: https://github.com/evolution-foundation/evolution-api (revisão analisada `fa09d37892cdbb1d65a250155d293d92230c5b30`, package 2.3.7). O `compose.yaml` deste diretório fixa a imagem oficial `evoapicloud/evolution-api:v2.3.7`, PostgreSQL, Redis e Caddy; não há banco ou Redis públicos. Antes de operar, confira o digest real da imagem e substitua a tag por `@sha256:...` no seu servidor. **Nenhuma imagem Docker foi iniciada neste ambiente.**

### Instalação reproduzível em servidor persistente

1. Use uma VM Linux com Docker Compose, armazenamento persistente e portas 80/443 liberadas. A Oracle Cloud oferece instâncias Always Free elegíveis, sujeitas a disponibilidade e cadastro próprio; os serviços gratuitos do Render suspendem a aplicação e não oferecem disco persistente, então não sustentam uma sessão WhatsApp 24 horas.
2. Aponte um domínio DNS para o IP da VM. Em `infra/evolution`, copie `.env.example` para `.env`, defina `EVOLUTION_DOMAIN` e gere **dois valores diferentes** com `openssl rand -hex 32` para `AUTHENTICATION_API_KEY` e `POSTGRES_PASSWORD`. Nunca comite o `.env` preenchido.
3. Execute `docker compose --env-file .env config` para validar a configuração e `docker compose --env-file .env up -d`. Confirme HTTPS e o estado dos quatro serviços. Faça backup dos volumes `postgres_data` e `evolution_instances`.
4. Crie a instância no serviço Evolution com a API key; o OfertaFiliado usa o nome informado no formulário. Configure no Worker o binding `EVOLUTION_ALLOWED_ORIGINS` com `https://` mais o domínio exato, sem barra final, e mantenha os bindings e o cron atuais.
5. Salve a conexão no painel, escaneie o QR e autorize os grupos conforme o fluxo abaixo.

O usuário precisa operar o pareamento no próprio WhatsApp. Sem VM/domínio, chave e leitura do QR, a aplicação não pode declarar o canal conectado. A configuração da VM e da conta no serviço gratuito pode exigir verificação de identidade/cartão pelo provedor; este projeto não compra nem ativa um serviço pago.

1. Configure `EVOLUTION_ALLOWED_ORIGINS` no Worker `central-afiliados-api`, com a origem exata. Múltiplas origens separadas por vírgula. A lista vazia bloqueia chamadas e evita envio de credenciais a um host arbitrário.
2. Em Canais → WhatsApp, salve URL, API key e nome da instância, aceitando os riscos. A chave é cifrada com AES-GCM por organização.
3. Clique Conectar / atualizar QR Code; escaneie no WhatsApp → Aparelhos conectados. Depois Reverificar. Se desconectar, repita este fluxo: não há promessa de reconexão sem intervenção quando a sessão é revogada.
4. Liste grupos, confirme autorização e habilite os destinos. As campanhas podem reutilizá-los; configure intervalo e quota diária por destino.
5. Faça um piloto com grupo controlado, imagem, pausa global, desconexão e confirmação pelo provedor antes de habilitar aprovação automática.

Rotas utilizadas: `GET /instance/connectionState/{instance}`, `GET /instance/connect/{instance}`, `GET /group/fetchAllGroups/{instance}?getParticipants=false`, `POST /message/sendText/{instance}`, `POST /message/sendMedia/{instance}`.

Esta conexão é **não oficial**: pode haver quebra de compatibilidade, desconexão e bloqueio da conta. A resposta com ID de mensagem confirma aceite pela Evolution, não entrega/leitura do destinatário. Rede, HTTP 5xx e resposta sem ID têm entrega incerta; não geram fallback para texto nem reenvio automático. Só 429 definitivo permite retry limitado. O usuário precisa verificar entregas incertas antes de tentar novamente.

Licença do upstream: Apache 2.0 com condições adicionais de marca/aviso, conforme LICENSE da revisão analisada. O painel identifica Evolution API e esta documentação mantém a atribuição. Não foi incorporado código do servidor Evolution nem seu frontend.
