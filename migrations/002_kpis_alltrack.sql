alter table quotes add column if not exists target_cents integer;
alter table quotes add column if not exists released_at timestamptz;

alter table orders add column if not exists issued_at timestamptz;
alter table orders add column if not exists released_at timestamptz;

alter table alltrack_items add column if not exists assembly text not null default 'Sem conjunto';
alter table alltrack_items add column if not exists cost_center text;
alter table alltrack_items add column if not exists target_cents integer;
alter table alltrack_items add column if not exists purchased_cents integer;
alter table alltrack_items add column if not exists released_at timestamptz;
alter table alltrack_items add column if not exists promised_at timestamptz;
alter table alltrack_items add column if not exists delivered_at timestamptz;
alter table alltrack_items add column if not exists pc_issued_at timestamptz;
alter table alltrack_items add column if not exists invoice_status text;
alter table alltrack_items add column if not exists closed boolean not null default false;

create table if not exists kpi_snapshots (
  scope text primary key,
  payload text not null,
  updated_at timestamptz not null default now()
);

create table if not exists project_budgets (
  id text primary key,
  scope text not null,
  project text not null,
  cost_center text not null,
  target_cents integer not null
);
