# Evolution API externa — operação sem novo serviço pago

O OfertaFiliado integra **Evolution API** por HTTP. O runtime e as sessões persistentes não cabem no Worker da aplicação. Nenhum servidor foi contratado ou criado nesta revisão. PostgreSQL/Redis só são necessários no host da Evolution se exigidos pela versão escolhida; o OfertaFiliado mantém D1 e Cron, sem n8n.

Use um servidor já disponível, com Docker, volumes persistentes, backups e HTTPS. Código e instalação oficiais: https://github.com/evolution-foundation/evolution-api (revisão analisada `fa09d37892cdbb1d65a250155d293d92230c5b30`, package 2.3.7). Siga a instalação do upstream e fixe a imagem por digest confirmado no registro antes de operar; não use uma tag `latest` silenciosamente. Não foi validada uma imagem Docker neste ambiente.

1. Crie a instância no serviço Evolution e mantenha API key e bancos fora do Git. Não exponha PostgreSQL/Redis à Internet.
2. Disponibilize uma origem HTTPS com certificado válido. Sem URLs contendo usuário/senha, porta alternativa, caminho, parâmetros ou redirecionamentos.
3. Configure `EVOLUTION_ALLOWED_ORIGINS` no Worker `central-afiliados-api`, com a origem exata. Múltiplas origens separadas por vírgula. A lista vazia bloqueia chamadas e evita envio de credenciais a um host arbitrário.
4. Em Canais → WhatsApp, salve URL, API key e nome da instância, aceitando os riscos. A chave é cifrada com AES-GCM por organização.
5. Clique Conectar / atualizar QR Code; escaneie no WhatsApp → Aparelhos conectados. Depois Reverificar. Se desconectar, repita este fluxo: não há promessa de reconexão sem intervenção quando a sessão é revogada.
6. Liste grupos, confirme autorização e habilite os destinos. As campanhas podem reutilizá-los; configure intervalo e quota diária por destino.
7. Faça um piloto com grupo controlado, imagem, pausa global, desconexão e confirmação pelo provedor antes de habilitar aprovação automática.

Rotas utilizadas: `GET /instance/connectionState/{instance}`, `GET /instance/connect/{instance}`, `GET /group/fetchAllGroups/{instance}?getParticipants=false`, `POST /message/sendText/{instance}`, `POST /message/sendMedia/{instance}`.

Esta conexão é **não oficial**: pode haver quebra de compatibilidade, desconexão e bloqueio da conta. A resposta com ID de mensagem confirma aceite pela Evolution, não entrega/leitura do destinatário. Rede, HTTP 5xx e resposta sem ID têm entrega incerta; não geram fallback para texto nem reenvio automático. Só 429 definitivo permite retry limitado. O usuário precisa verificar entregas incertas antes de tentar novamente.

Licença do upstream: Apache 2.0 com condições adicionais de marca/aviso, conforme LICENSE da revisão analisada. O painel identifica Evolution API e esta documentação mantém a atribuição. Não foi incorporado código do servidor Evolution nem seu frontend.
