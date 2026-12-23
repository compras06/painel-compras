alter table doubts add column if not exists answer text;

alter table quotes add column if not exists supplier_code text;
alter table quotes add column if not exists store text;
alter table quotes add column if not exists payment_terms text;
alter table quotes add column if not exists nature text;

alter table quote_items add column if not exists cost_center text;
alter table quote_items add column if not exists account text;
alter table quote_items add column if not exists delivery_date text;
alter table quote_items add column if not exists obs_interna text;
alter table quote_items add column if not exists surplus_packaging boolean not null default false;
