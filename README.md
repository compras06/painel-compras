# Painel Compras

Painel operacional de compras do Grupo Alltech, em português, para decisão rápida no computador e no celular.

## O que o painel faz

- Tela **Início**, visão padrão com KPIs, fila urgente, resumo por empresa, prazos de 7 dias e pulso da última rodada.
- Fila **Para decidir**, com aprovações, cotações prontas para PC, pedidos bloqueados e dúvidas abertas há mais de 48 horas.
- Aprovações de WhatsApp e e-mail com rascunho editável. Aprovar, recusar e salvar edição gravam no servidor e entram no histórico.
- Cotações agrupadas por empresa e etapa, com visão em tabela.
- Detalhe lateral com itens, comparativo, CSV no formato Protheus e histórico.
- APIs para a rotina de sincronização: `GET /api/state`, `POST /api/actions`, `GET /api/actions/pending` e `POST /api/sync`.

Os dados iniciais são de demonstração. Fornecedores e contatos são fictícios.

## Desenvolvimento

```bash
npm install
env -u DATABASE_URL npm run dev
```

Sem `DATABASE_URL`, o app usa PGlite em `.pglite/`. No ambiente publicado, a plataforma fornece o Postgres.

`BIA_WEBHOOK_URL` é opcional. Quando estiver definido com HTTPS, cada aprovação ou recusa também é enviada para esse endereço. A fila `GET /api/actions/pending` continua sendo a fonte para a rotina processar as decisões.
