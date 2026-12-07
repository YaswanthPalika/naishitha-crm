-- Naishitha Gold CRM - database setup. Run once in Supabase > SQL Editor > New query > Run.
-- Safe to run again: it only creates what is missing and re-applies the locks.
--
-- Security:
-- * All data lives in the private schema "app", which Supabase's public API does not expose.
-- * Row level security is on with no policies, and the public roles (anon, authenticated) have no rights,
--   so even with the project's public key nobody can read or change a row directly.
-- * Only the "api" edge function (which connects as the database owner) reads and writes, after checking
--   who is signed in and what they may do.
-- * Every change and deletion is copied to app.records_history by a trigger, so nothing can be lost silently.

create schema if not exists app;

-- One row per record. "collection" is the kind of record (customers, transactions, cash, ...), "data" the record.
create table if not exists app.records (
  collection text not null,
  id         text not null,
  data       jsonb not null,
  seq        bigint generated always as identity,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (collection, id),
  constraint records_id_matches check (data->>'id' = id)
);
create index if not exists records_collection_seq on app.records (collection, seq desc);

-- Business rules the database itself guarantees, whatever happens in the app:
-- bill numbers, usernames, branch codes and short names are unique; one cash register per branch per day.
create unique index if not exists uniq_bill_no      on app.records ((data->>'billNo'))  where collection = 'transactions' and data->>'billNo' is not null;
create unique index if not exists uniq_username     on app.records (lower(data->>'username')) where collection = 'users';
create unique index if not exists uniq_branch_code  on app.records ((data->>'code'))  where collection = 'branches';
create unique index if not exists uniq_branch_short on app.records ((data->>'shortCode')) where collection = 'branches' and coalesce(data->>'shortCode', '') <> '';
create unique index if not exists uniq_register_day on app.records ((data->>'branchId'), (data->>'date')) where collection = 'registers';
create unique index if not exists uniq_rate_day     on app.records ((data->>'date')) where collection = 'rates';

-- Photos are kept apart from the records (records hold "photo:<id>").
create table if not exists app.photos (
  id         text primary key,
  data       text not null,
  created_at timestamptz not null default now()
);

-- Wrong-password attempts, used to lock a username for 15 minutes after 5 misses.
create table if not exists app.login_failures (
  id       bigint generated always as identity primary key,
  username text not null,
  at       timestamptz not null default now()
);
create index if not exists login_failures_user_at on app.login_failures (username, at);

-- Old versions of every changed or deleted record.
create table if not exists app.records_history (
  id         bigint generated always as identity primary key,
  collection text not null,
  record_id  text not null,
  data       jsonb not null,
  op         text not null,
  changed_at timestamptz not null default now()
);
create index if not exists records_history_lookup on app.records_history (collection, record_id, changed_at desc);

create or replace function app.keep_history() returns trigger language plpgsql as $$
begin
  insert into app.records_history (collection, record_id, data, op) values (old.collection, old.id, old.data, lower(tg_op));
  return case when tg_op = 'DELETE' then old else new end;
end $$;

drop trigger if exists records_history on app.records;
create trigger records_history before update or delete on app.records
  for each row execute function app.keep_history();

-- History rows can only be added, never edited or removed.
create or replace function app.no_change() returns trigger language plpgsql as $$
begin
  raise exception 'This table cannot be changed.';
end $$;
drop trigger if exists records_history_locked on app.records_history;
create trigger records_history_locked before update or delete on app.records_history for each row execute function app.no_change();

-- Lock everything down.
alter table app.records         enable row level security;
alter table app.photos          enable row level security;
alter table app.login_failures  enable row level security;
alter table app.records_history enable row level security;
revoke all on schema app from public, anon, authenticated;
revoke all on all tables in schema app from public, anon, authenticated;
revoke all on all sequences in schema app from public, anon, authenticated;
revoke all on all functions in schema app from public, anon, authenticated;
alter default privileges in schema app revoke all on tables from public, anon, authenticated;
alter default privileges in schema app revoke all on functions from public, anon, authenticated;
