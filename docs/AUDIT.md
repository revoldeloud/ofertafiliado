# Auditoria local — 15/11/2026

## Resultado e alcance

**Continuação com provedor real:** testes autorizados em 15/11/2026 confirmaram conexão Shopee, duas páginas reais de catálogo, links/imagens aceitos, persistência/cifra em SQLite em memória e isolamento pela API local. A pesquisa por palavra-chave foi intermitente: duas ofertas às 23:49 UTC; erro `10000` às 23:54 UTC. [Evidência sanitizada de ambas as execuções](evidence/shopee-live-2026-11-15.json). Isso não valida o deploy nem a estabilidade da busca.

Também foram concluídos localmente: remoção de membros aceitos pela interface/API, proteção dos proprietários, revogação transacional de convites pendentes, catálogo explícito paginado e quotas/intervalos compartilhados entre testes de mensagem e fila. A tentativa de QA visual ficou bloqueada por falha da ferramenta de navegador; nenhuma inspeção visual foi concluída.

O P0 tem fluxo local executável de conexão, descoberta, campanha, fila, aprovação, publicação simulada e auditoria. Revisão da documentação, scripts, módulos ativos de segurança/publicação/conexões, interface de credenciais, testes e artefatos compilados. Não equivale a pentest completo ou homologação de todo o roadmap.

Nenhuma infraestrutura, repositório remoto ou credencial de produção foi alterada. Nenhuma publicação real foi realizada. A implantação histórica de 14/11/2026 não comprova as alterações atuais.

## Falhas corrigidas

| Falha | Correção / evidência |
|---|---|
| Caminhos de arquivo falhavam em Windows e diretórios com espaços | `fileURLToPath`; exclusões de fixtures independentes do separador; testes de segurança e sintaxe |
| Verificação exigia Bash; build dependia de Python e quoting do shell | Orquestração e build em Node.js; execução no PowerShell |
| E2E executava binário Unix e encerrava todos os workerd | CLI JavaScript via Node; encerramento apenas do processo criado e sua árvore no Windows |
| E2E apagava `.dev.vars` existente | Preservação/restauração dos bytes no encerramento normal; interrupção forçada ainda pode impedir restauração |
| Campanhas diferentes podiam enfileirar simultaneamente a mesma oferta | Condição de duplicidade dentro do INSERT; regressão concorrente |
| Pausa global permitia mensagem de teste | Verificação de `publishing_enabled`; regressão sem mensagem enviada |
| Token novo mantinha autorização dos destinos do token anterior | Troca desabilita destinos e invalida verificação; teste de reverificação/habilitação |
| Rotação criptográfica podia sobrescrever credencial atualizada concorrentemente | UPDATE condicionado ao ciphertext lido; revisão do compare-and-set e testes existentes de rotação |
| Reverificação gravava após revogação concorrente de papel | Papel revalidado no SQL; regressão de revogação |
| JSON limitado apenas depois de carregar todo o corpo | Limite em bytes durante leitura, cancelamento de stream e limite em corpo opcional; regressões UTF-8/stream |
| CSRF comparava host sem protocolo | Comparação de origem completa; regressão HTTP/HTTPS |
| Interface confirmava credencial verificada quando o provedor recusava | Tratamento de `status=error`; regressão da interface |
| README orientava iniciar o protótipo legado | Instruções da implementação ativa |

## Verificações

Comando: `npm run verify`. Backend: 101 testes; frontend: 13 simulações jsdom; E2E da API e integrado com dois Workers/D1 local; build com typecheck; varredura de padrões de segredos no backend; auditoria npm das dependências de produção. O smoke test Shopee real é separado, opt-in, e não publica mensagens.

Atualização preparada para os erros da tela publicada: normalização de espaços externos de credenciais, regressões de HTTP 400/falso sucesso e favicon local. Os dois pacotes passaram em dry run, sem upload. Consulta somente de leitura confirmou que produção ainda usa as versões anteriores. Plano e limites em `RELEASE_2026-11-15.md`.

Resultado final: todas essas verificações passaram. Registro completo em `verification-local.log`, na raiz. Auditorias adicionais `npm --prefix frontend audit --json` e `npm --prefix cloudflare audit --json` retornaram zero vulnerabilidades, inclusive nas dependências de desenvolvimento, em 15/11/2026. A varredura adicional por padrões nos arquivos versionados (exceto fixtures de testes/E2E) não sinalizou segredo suspeito. Esses resultados não substituem revisão manual nem garantem ausência de vulnerabilidades desconhecidas.

SQLite, workerd e servidores Shopee/Telegram simulados não comprovam contratos externos. jsdom não comprova layout visual, WCAG completa ou navegadores móveis reais. A varredura de padrões não detecta todo segredo possível; `npm audit --omit=dev` não cobre ferramentas de desenvolvimento.

## Pendências para entrega completa

| Prioridade | Pendência | Critério para concluir |
|---|---|---|
| Produção | Homologar login Access, provisionamento e revogação | Sessão real autorizada e evidência do fluxo externo |
| Produção | Estabilidade Shopee e homologação Telegram | Catálogo real validado localmente; pesquisa intermitente. Falta operação real implantada e piloto com bot/canal autorizado |
| Publicação das correções | Deploy das alterações atuais | Aprovação explícita conforme AGENTS.md e revisão de rollback |
| Segurança/operação | Quotas gerais de API, retenção, exportação/exclusão LGPD | Implementação e validação ainda pendentes |
| Operação | Backup/restauração, alertas e testes de carga | Evidência de recuperação, capacidade e resposta a incidentes |
| Qualidade | CI e lint formal | Há verificação local; falta pipeline remoto e política de branches/ambientes |
| Qualidade | QA visual e acessibilidade | Navegadores desktop/mobile reais e auditoria |
| Produto | Templates editáveis e filtros adicionais do benchmark | Há mensagem determinística e prévia; falta editor completo |
| Roadmap | Mercado Livre, WhatsApp e outros conectores | Capacidades e autorização oficiais verificadas antes da implementação |
| Roadmap | IA, BYOK, Ollama, RAG e métricas comerciais | Implementação, isolamento, limites e testes |
| Fundação | Nome/domínio e eventual repositório remoto novo | Decisão do usuário; alterações remotas exigem autorização |

A arquitetura ativa usa D1. PostgreSQL/Redis nos itens históricos descrevem a arquitetura proposta e não exigem reescrever o P0.
