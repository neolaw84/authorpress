-- Create public.repo_bindings for single-repository GitHub App binding
create table public.repo_bindings (
  id              uuid primary key default gen_random_uuid(),
  user_id         text not null unique default auth.uid(),
  installation_id bigint not null,
  repo_owner      text not null,
  repo_name       text not null,
  default_branch  text not null default 'main',
  cdn_provider    text not null default 'cloudflare',
  updated_at      timestamptz not null default now()
);

create index repo_bindings_user_id_idx on public.repo_bindings (user_id);

alter table public.repo_bindings enable row level security;

create policy "repo_bindings_select_own"
  on public.repo_bindings for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "repo_bindings_insert_own"
  on public.repo_bindings for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy "repo_bindings_update_own"
  on public.repo_bindings for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "repo_bindings_delete_own"
  on public.repo_bindings for delete
  to authenticated
  using ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.repo_bindings to authenticated;
