# Painel Compras

Painel operacional de compras do Grupo Alltech, em português, para decisão rápida no computador e no celular.

## O que o painel faz

- Tela **Hoje**, com KPIs que batem com as listas e uma caixa única de ações (aprovar, decidir, responder, acompanhar).
- **Cotações** em tabela densa, agrupadas por fornecedor, com visões Para agir, Aguardando fornecedor e Encerradas.
- **Pedidos / PCs**, **Alltrack** e **Histórico**.
- Funções de admin (importar snapshot, atualizar Alltrack, usuários) no menu Configurações.
- APIs para a rotina de sincronização: `GET /api/state`, `POST /api/actions`, `GET /api/actions/pending`, `POST /api/actions/ack` e `POST /api/sync`.

Os dados iniciais são de demonstração. Fornecedores e contatos são fictícios.

O painel exige login. O admin principal entra com `PAINEL_ADMIN_EMAIL` (padrão `compras06@grupoalltech.com.br`) e `PAINEL_ADMIN_PASSWORD`. A sessão usa `SESSION_SECRET`. `POST /api/sync` aceita `BIA_SYNC_TOKEN` sem cookie, para a rotina da Bia.

## Desenvolvimento

```bash
npm install
env -u DATABASE_URL npm run dev
```

Sem `DATABASE_URL`, o app usa PGlite em `.pglite/`. No ambiente publicado, a plataforma fornece o Postgres.

`BIA_WEBHOOK_URL` é opcional. Quando estiver definido com HTTPS, cada aprovação ou recusa também é enviada para esse endereço. A fila `GET /api/actions/pending` continua sendo a fonte para a rotina processar as decisões.

`ALLTRACK_API_TOKEN` libera a leitura paginada do Alltrack em `POST /api/alltrack/refresh`. O painel nunca chama `update_item`.

`BIA_SYNC_TOKEN` autoriza `POST /api/sync` e `GET /api/actions/pending` pelo header `x-bia-sync-token` ou `Authorization: Bearer`.

### Schema de `POST /api/sync`

```json
{
  "source": "bia",
  "companies": [{ "id": "robotica-matriz", "name": "Robótica Matriz", "sortOrder": 1 }],
  "quotes": [{
    "id": "COT-1042",
    "companyId": "robotica-matriz",
    "stage": "orcado_aguardando_pc",
    "supplier": "Fornecedor",
    "project": "Linha de solda robótica",
    "costCenter": "CC-4102",
    "itemSummary": "Servos",
    "totalCents": 4876000,
    "targetCents": 5200000,
    "nextAction": "Emitir PC",
    "readyForPc": true,
    "items": [],
    "comparisons": []
  }],
  "approvals": [],
  "orders": [],
  "alltrack": [],
  "doubts": [],
  "history": [],
  "budgets": [{ "project": "Linha de solda robótica", "costCenter": "CC-4102", "targetCents": 6200000 }],
  "kpis": {}
}
```

`quotes`, `approvals` e `orders` são obrigatórios. Aprovações aceitam `kind`, `actionLabel` e `title`. Valores monetários vão em centavos. O snapshot substitui os dados de demonstração e grava o horário da sincronização.
