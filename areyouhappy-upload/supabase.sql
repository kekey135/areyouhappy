create table if not exists public.pusbikes_poll (
  id text primary key,
  revision bigint not null default 0,
  state jsonb not null
);
alter table public.pusbikes_poll enable row level security;
revoke all on table public.pusbikes_poll from anon, authenticated;
grant select, insert, update on table public.pusbikes_poll to service_role;

