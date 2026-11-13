# PRODUCT.md — PRD da Central de Afiliados

## Visão
Encontrar ofertas relevantes em marketplaces, organizar campanhas por nicho e publicar conteúdo de afiliado em destinos autorizados com mínima operação manual e transparência sobre resultados.

## Público e fluxos
Afiliado individual e pequenas equipes. Onboarding: receber convite de um proprietário -> entrar com Google e aceitar o convite -> conectar marketplace -> configurar nicho e palavras-chave -> visualizar ofertas -> verificar link de afiliado -> conectar destino -> testar envio -> habilitar agenda -> acompanhar histórico. A primeira conta proprietária precisa ser provisionada pelo operador do ambiente.

## MVP (P0)
- Autenticação, organizações e isolamento de dados.
- Conector Shopee autorizado; busca, normalização, filtros e deduplicação.
- Telegram Bot com verificação de permissões e publicação manual/agendada.
- Campanhas, templates, fila, histórico, pausa e retry controlado.
- Dashboard responsivo, onboarding guiado, estados de erro e auditoria.

## P1
- Mercado Livre: catálogo + OAuth e funções de afiliados **somente se oficialmente disponibilizadas**.
- Gateway de IA: API key BYOK, endpoints compatíveis, Ollama seguro, templates e limites de custo.
- Curadoria automática com aprovação configurável; métricas de cliques quando rastreamento permitido.

## P2 / sujeito a viabilidade
- WhatsApp Business por onboarding oficial; publicação em grupos apenas se API, elegibilidade e permissões permitirem.
- Outros marketplaces, relatórios de comissões se APIs autorizarem, RAG documental e times avançados.

## Requisitos não funcionais
Privacidade/LGPD, consentimento, limite de frequência, bloqueio de duplicatas, acessibilidade WCAG, responsividade mobile, observabilidade, exportação/exclusão de dados, disponibilidade e recuperação de falhas.

## Não objetivos
Spam, envio para grupos sem autorização, scraping não permitido, geração de comissões fictícias, contorno de restrições de APIs, automação de login com credenciais capturadas.

## Critérios de sucesso
Usuário consegue criar uma campanha, obter ofertas reais com origem, aprovar e enviar para um canal Telegram autorizado, auditar resultado e interromper execução sem editar código.
