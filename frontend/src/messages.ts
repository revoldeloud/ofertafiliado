const M: Record<string, string> = {
  ML_ACCESS_DENIED: 'O Mercado Livre recusou o acesso a este recurso. Verifique as permissões da aplicação no portal do desenvolvedor.',
  OAUTH_NOT_CONFIGURED: 'OAuth do Mercado Livre ainda não foi configurado para o domínio oficial desta instalação.',
  OAUTH_STATE_INVALID: 'A autorização expirou ou não pertence a esta sessão. Inicie a conexão novamente.',
  OAUTH_DENIED: 'A autorização do Mercado Livre foi cancelada.', OAUTH_CODE_INVALID: 'O Mercado Livre não retornou um código válido. Tente conectar novamente.',
  INVALID_TEMPLATE: 'Modelo inválido. Inclua {nome}, {preco_atual} e {link}, use apenas os campos permitidos e no máximo 650 caracteres.',
  WHATSAPP_DISCONNECTED: 'WhatsApp desconectado. Gere um novo QR Code e vincule a conta novamente.',
  WHATSAPP_LOGGED_OUT: 'A sessão WhatsApp expirou. Apague a sessão e faça um novo pareamento.',
  WHATSAPP_SESSION_START_FAILED: 'Não foi possível iniciar a sessão WhatsApp no Cloudflare.',
  WHATSAPP_RETRY_LIMIT: 'A sessão WhatsApp atingiu o limite de reconexões automáticas. Confirme o estado e inicie uma nova conexão pelo painel.',
  WHATSAPP_PAIRING_CODE_FAILED: 'Não foi possível gerar o código de pareamento. Confira o número com código do país e tente novamente.',
  INVALID_PHONE_NUMBER: 'Informe um número válido com código do país, por exemplo +55 11 99999-9999.',
  WHATSAPP_ALREADY_CONNECTED: 'Este WhatsApp já está conectado. Desconecte a sessão antes de iniciar outro pareamento.',
  WHATSAPP_PROVIDER_FAILURE: 'O serviço WhatsApp no Cloudflare não respondeu corretamente.',
  WHATSAPP_NOT_CONFIGURED: 'O Durable Object de WhatsApp não está configurado neste Worker.',
  WHATSAPP_RISK_ACK_REQUIRED: 'Confirme que entende os riscos da conexão não oficial antes de parear.',
  DESTINATION_CONSENT_REQUIRED: 'Confirme a autorização para publicar neste grupo.',

  DESTINATION_TEST_BLOCKED: 'Teste bloqueado pelo intervalo, quota diária, envio em andamento ou conexão indisponível. Aguarde e verifique o destino.',
  OWNER_PROTECTED: 'O acesso do proprietário não pode ser removido por esta ação.',
  SHOPEE_SYSTEM_ERROR: 'A Shopee retornou erro interno (10000). Tente novamente mais tarde ou consulte o catálogo sem filtros. A busca solicitada não foi substituída.',
  UNAUTHORIZED: 'Sessão inválida. Entre novamente.', NOT_PROVISIONED: 'Seu e-mail ainda não tem acesso. Peça um convite ao proprietário.',
  FORBIDDEN: 'Seu papel não permite esta ação.', NOT_FOUND: 'Item não encontrado.', CSRF_BLOCKED: 'Requisição bloqueada por segurança. Recarregue a página.',
  INVALID_CAMPAIGN: 'Dados da campanha inválidos (revise nome, intervalo ≥ 15 min e faixa de preço).', INVALID_DESTINATION: 'Destino inválido. Use @canal ou o ID numérico do chat.',
  INVALID_CREDENTIALS: 'Credenciais em formato inválido.', INVALID_QUERY: 'Consulta inválida. Informe ao menos 2 caracteres.', INVALID_STATE: 'A ação não é possível no estado atual.',
  NOT_CONFIGURED: 'Conecte o serviço antes de continuar.', PROVIDER_UNAUTHORIZED: 'O provedor recusou as credenciais.', PROVIDER_FAILURE: 'O provedor está indisponível ou respondeu com erro.',
  RATE_LIMITED: 'Limite de requisições do provedor atingido. Tente mais tarde.', UNSUPPORTED: 'Recurso não suportado oficialmente nesta versão.',
  DESTINATION_NO_PERMISSION: 'O bot precisa ser administrador com permissão de postar.', DESTINATION_TYPE_UNSUPPORTED: 'Use um canal ou grupo (não conversas privadas).',
  DESTINATION_EXISTS: 'Este destino já está cadastrado.', DESTINATION_NOT_VERIFIED: 'Destino ainda não verificado.', DESTINATION_DISABLED: 'O destino está desativado.', DESTINATION_NOT_READY: 'A campanha precisa de um destino verificado e habilitado.',
  CONNECTION_CHANGED: 'Credenciais alteradas. Reverifique a conexão e os destinos vinculados.', CONNECTION_DELETED: 'Conexão removida. Conecte o bot novamente.',
  CONNECTION_NOT_READY: 'Verifique a conexão Shopee antes de ativar.', UNSUPPORTED_MARKETPLACE: 'Somente Shopee pode ser ativada nesta versão.',
  PUBLISHING_PAUSED: 'As publicações estão pausadas. O proprietário precisa retomar antes do teste.',
  CAMPAIGN_PAUSED: 'A campanha está pausada.', DUPLICATE: 'Esta oferta já foi enfileirada ou enviada para este destino recentemente.', LINK_NOT_VERIFIED: 'Link de afiliado não verificado pela fonte; não pode ser publicado.',
  OFFER_STALE: 'Oferta desatualizada (mais de 24 h). Busque novamente.', CONFIRMATION_REQUIRED: 'A entrega anterior é incerta. Confirme o risco de duplicidade para reprocessar.',
  INVALID_SCHEDULE: 'Data de agendamento inválida.', INVITATION_EXISTS: 'Já existe um convite em aberto para este e-mail.', INVALID_INVITATION: 'Convite inválido.',
  ENCRYPTION_NOT_CONFIGURED: 'Servidor sem chave de criptografia configurada.', AUTH_UNAVAILABLE: 'Serviço de autenticação indisponível.', AUTH_NOT_CONFIGURED: 'Autenticação não configurada no servidor.',
  UNKNOWN_DELIVERY: 'Entrega incerta (a mensagem pode ou não ter sido enviada).', DESTINATION_REJECTED: 'O Telegram recusou o destino (bot removido ou sem permissão).', REQUEST_REJECTED: 'O Telegram recusou a requisição.',
};
export const errorText = (code: string) => M[code] ?? `Erro (${code}).`;
export const statusText: Record<string, string> = { draft: 'Rascunho', active: 'Ativa', paused: 'Pausada', pending_approval: 'Aguardando aprovação', approved: 'Aprovada', running: 'Enviando', sent: 'Enviada', failed: 'Falhou', cancelled: 'Cancelada', verified: 'Verificada', configured: 'Configurada (não verificada)', error: 'Com erro', not_configured: 'Não configurada' };
export const fmtDate = (s: string | null) => (s ? new Date(s.replace(' ', 'T') + 'Z').toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }) : '—');
export const fmtBRL = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

