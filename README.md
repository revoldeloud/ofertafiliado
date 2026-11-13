# Central de Afiliados — início do projeto

MVP backend FastAPI, sem dados fictícios. Implementado: busca autenticada de ofertas Shopee por nicho e palavra-chave, armazenamento local de configurações de campanha, publicação manual em Telegram via bot, documentação interativa `/docs`.

## Rodar

```bash
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
# Preencha as credenciais no .env
uvicorn api.main:app --reload
```

Abra http://localhost:8000/docs para testar.

## Limites desta primeira versão

- A API Shopee exige aprovação e credenciais válidas; verifique disponibilidade e campos no contrato de sua conta.
- Mercado Livre ainda não possui integração de afiliados automatizada neste MVP. Não inventar links de afiliado.
- Telegram publica somente após chamada explícita ao endpoint e com permissões do bot.
- Campanhas são salvas, mas **não executadas automaticamente**. Agendador, autenticação multiusuário, banco de dados, filas, logs e deduplicação são etapas seguintes.
- WhatsApp não está implementado; validar suporte oficial para o destino antes de desenvolver.
- `campaigns.json` é armazenamento local de protótipo, não adequado a produção.

## Próxima arquitetura

Frontend Next.js + Tailwind; API FastAPI; PostgreSQL; Redis + worker; agendamento e deduplicação; vault de credenciais; OAuth quando disponível; observabilidade e controles anti-spam. Adaptadores de marketplace e canais de distribuição independentes.

## Documentação de engenharia

- [`AGENTS.md`](AGENTS.md): regras de implementação para agentes e contribuidores.
- [`ARCHITECTURE.md`](ARCHITECTURE.md): componentes, entidades e contratos.
- [`docs/RAG.md`](docs/RAG.md): desenho de recuperação documental com IA.
- [`docs/PRODUCT.md`](docs/PRODUCT.md): escopo, personas e fases.
- [`docs/SECURITY.md`](docs/SECURITY.md): riscos e controles obrigatórios.
- [`docs/DECISIONS.md`](docs/DECISIONS.md): decisões arquiteturais.
- [`docs/INTEGRATIONS.md`](docs/INTEGRATIONS.md): evidências oficiais e bloqueios das integrações.
- [`task.md`](task.md): tarefas e bloqueios.

**Atenção:** o backend atual não possui autenticação; execute apenas localmente até concluir a fase de segurança.

## Especificação competitiva

Consulte [`docs/COMPETITIVE_FEATURE_SPEC.md`](docs/COMPETITIVE_FEATURE_SPEC.md) para o benchmark e requisitos priorizados (P1–P3).

## Prévia da interface (13/11/2026)
A interface é uma prévia visual: não há login, dados de conta ou integração operacional. Para compilar: `cd frontend && npm ci && npm run build`. O arquivo `worker.js` é gerado a partir da interface compilada. A API Cloudflare é um experimento separado; seu código-fonte e migrações precisam ser recuperados e versionados antes de novas alterações. Não use o protótipo FastAPI ou a API experimental com dados de produção sem revisão de segurança.
