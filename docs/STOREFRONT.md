# Vitrine pública

Vitrine /achados/:org com publicação automática das ofertas enviadas pelas campanhas existentes. Ativação pelo proprietário; catálogo expõe somente colunas públicas e ofertas com link autorizado e dados de até 24 horas. Nenhum token, membro, grupo ou texto de mensagem é exposto. Pausa global suspende novas entradas; desativar a vitrine remove o acesso público. Administração segue Access/RBAC/CSRF.

Cada produto aceita descrição textual e URL HTTPS de vídeo autorizado cadastrados pelo proprietário. Campos ausentes são omitidos; dados de marketplace não são inventados. Checkout acontece na loja pelo link de afiliado. A hospedagem atual usa Access: a rota pública precisa estar liberada por política específica sem liberar /v1 ou o painel.

Validação: testes de isolamento, ativação, validade, links e escape HTML; CI antes de publicação. A sincronização inicial acompanha somente jobs enviados, não buscas ainda não aprovadas.
