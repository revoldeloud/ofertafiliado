# Material recuperado da infraestrutura existente

`deployed-worker.js` é a cópia do script remoto `central-afiliados-api` obtida em 13/11/2026, apenas para auditoria e recuperação. Não é o backend novo nem está homologado. `schema-snapshot.sql` é um retrato das definições SQL consultadas em `sqlite_schema`, sem dados de usuário ou segredos. Não é um histórico de migrações nem deve ser aplicado automaticamente ao banco existente. Consulte `cloudflare/src` para o trabalho novo isolado.
