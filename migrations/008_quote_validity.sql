alter table quotes add column if not exists valid_until text;
alter table quotes add column if not exists valid_until_estimated boolean not null default false;
alter table quotes add column if not exists status text;
alter table quotes add column if not exists compare_group jsonb;
alter table quotes add column if not exists proposal_date text;
alter table quotes add column if not exists expired boolean not null default false;
alter table quotes add column if not exists is_fastener boolean not null default false;
