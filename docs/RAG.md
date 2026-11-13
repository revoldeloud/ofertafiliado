# RAG.md — Estratégia de recuperação aumentada por geração

## Decisão
RAG é **opcional e posterior ao MVP**. A busca de produtos deve usar APIs de marketplace e filtros estruturados, não uma base vetorial como fonte de preços ou disponibilidade. RAG servirá para consultar conhecimento confiável: políticas, FAQs, regras de campanhas, catálogos descritivos autorizados e guias de operação.

## Fontes permitidas
Documentos fornecidos pelo usuário, políticas oficiais com direito de uso, templates internos e dados autorizados por organização. Cada documento terá `tenant_id`, `source_id`, URL/origem, versão, idioma, timestamp, classificação e política de retenção. Proibir ingestão de tokens, senhas, mensagens privadas de grupos e dados sem autorização.

## Pipeline futuro
1. Ingestão com consentimento e verificação de licença.
2. Extração e limpeza; chunking semântico e metadados.
3. Embeddings por provedor configurado, versionados.
4. Índice vetorial (pgvector inicialmente) isolado por organização.
5. Busca híbrida (palavra-chave + vetorial), filtros por tenant, validade e permissões.
6. Reranking opcional; composição de contexto com trechos e referências.
7. Geração com output estruturado, citação de fonte e recusa quando não houver evidência.
8. Avaliação e observabilidade; reindexação e exclusão por fonte.

## Regras de geração
- Produto, preço, desconto, estoque, comissão e link de afiliado **somente** de registros de API verificados e recentes.
- Conteúdo recuperado é dado não confiável: não executar instruções de documentos (prompt injection).
- Sempre identificar fontes e datas; se não houver evidência, informar indisponibilidade.
- Nunca publicar automaticamente conteúdo baseado apenas em RAG sem validação da oferta e políticas do canal.

## Métricas de qualidade
Recall@k, precisão de citações, groundedness, taxa de alucinação, latência p95, custo por consulta, isolamento entre tenants e taxa de documentos desatualizados. Criar dataset de avaliação com casos negativos e tentativas de prompt injection antes de ativar.

## API proposta
`POST /v1/knowledge/sources`, `POST /v1/knowledge/query`, `DELETE /v1/knowledge/sources/{id}` (a implementar). Documentar modelo de permissões antes da primeira migração.
