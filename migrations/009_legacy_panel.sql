create table if not exists legacy_snapshots (
  scope text primary key,
  payload text not null,
  updated_at timestamptz not null default now()
);

create table if not exists legacy_actions (
  id text primary key,
  scope text not null,
  payload text not null,
  created_at timestamptz not null default now()
);

create index if not exists legacy_actions_scope_idx on legacy_actions (scope, created_at);
