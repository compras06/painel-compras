create table if not exists companies (
  id text primary key,
  scope text not null,
  name text not null,
  sort_order integer not null
);

create table if not exists quotes (
  id text primary key,
  scope text not null,
  company_id text not null,
  stage text not null,
  supplier text not null,
  project text not null,
  cost_center text not null,
  item_summary text not null,
  total_cents integer not null,
  next_action text not null,
  ready_for_pc boolean not null default false,
  doubt_open boolean not null default false,
  doubt_since timestamptz,
  doubt_text text,
  budget_summary text not null default '',
  updated_at timestamptz not null default now()
);

create table if not exists quote_items (
  id text primary key,
  scope text not null,
  quote_id text not null,
  description text not null,
  qty numeric not null,
  unit text not null,
  protheus_code text,
  sb1_code text,
  unit_cents integer,
  total_cents integer,
  sort_order integer not null default 0
);

create table if not exists quote_comparisons (
  id text primary key,
  scope text not null,
  quote_id text not null,
  supplier text not null,
  total text,
  freight text,
  lead_time text,
  payment text,
  ipi text,
  validity text,
  brand text,
  sort_order integer not null default 0
);

create table if not exists approvals (
  id text primary key,
  scope text not null,
  quote_id text,
  channel text not null,
  recipient text not null,
  supplier text not null,
  amount_cents integer not null,
  deadline text not null,
  reason text not null,
  refuse_consequence text not null,
  draft_text text not null,
  status text not null,
  decision_by text,
  decision_at timestamptz,
  final_text text,
  company_id text,
  project text,
  cost_center text,
  updated_at timestamptz not null default now()
);

create table if not exists orders (
  id text primary key,
  scope text not null,
  quote_id text,
  pc_number text not null,
  company_id text not null,
  supplier text not null,
  project text not null,
  cost_center text not null,
  item_summary text not null,
  total_cents integer not null,
  status text not null,
  block_reason text,
  next_action text not null,
  updated_at timestamptz not null default now()
);

create table if not exists alltrack_items (
  id text primary key,
  scope text not null,
  code text not null,
  description text not null,
  company text not null,
  project text not null,
  supplier text not null,
  status text not null,
  note text not null,
  updated_at timestamptz not null default now()
);

create table if not exists doubts (
  id text primary key,
  scope text not null,
  quote_id text,
  order_id text,
  company_id text,
  supplier text not null,
  project text not null,
  cost_center text not null,
  question text not null,
  opened_at timestamptz not null,
  status text not null default 'aberta'
);

create table if not exists history_events (
  id text primary key,
  scope text not null,
  entity_type text not null,
  entity_id text not null,
  action text not null,
  actor_name text not null,
  actor_sub text not null,
  detail text not null,
  final_text text,
  created_at timestamptz not null default now()
);

create table if not exists pending_actions (
  id text primary key,
  scope text not null,
  action_type text not null,
  entity_type text not null,
  entity_id text not null,
  payload text not null,
  status text not null default 'pending',
  created_at timestamptz not null default now(),
  processed_at timestamptz
);

create table if not exists sync_meta (
  scope text primary key,
  last_sync_at timestamptz,
  source text not null default 'demonstracao',
  status text not null default 'amostra',
  message text not null default 'Dados de demonstração até a primeira sincronização.'
);

create index if not exists quotes_scope_idx on quotes (scope, company_id, stage);
create index if not exists approvals_scope_idx on approvals (scope, status);
create index if not exists orders_scope_idx on orders (scope, status);
create index if not exists history_scope_idx on history_events (scope, created_at desc);
create index if not exists pending_scope_idx on pending_actions (scope, status, created_at);
