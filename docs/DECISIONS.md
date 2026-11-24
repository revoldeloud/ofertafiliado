

## ADR — 2026-11-24 — Relevância da busca pública

**Incidente:** a busca por “notebook” apresentava primeiro acessórios recentes cuja descrição do título mencionava notebook, enquanto notebooks completos ficavam mais abaixo. A vitrine só considera ofertas publicadas em grupos nas últimas 24 horas, evitando expor snapshots antigos de preço.

**Decisão:** aplicar o termo de pesquisa na consulta D1 antes do limite de resultados e priorizar títulos que correspondam exatamente ao termo ou comecem por ele; em seguida, manter recência. Filtros de loja e preço continuam aplicados. Manter o limite de 24 horas e a origem de ofertas enviadas, sem criar produtos ou exibir preços expirados para aumentar artificialmente o catálogo.

**Validação:** CI e conferência do deploy ficam pendentes neste registro.
