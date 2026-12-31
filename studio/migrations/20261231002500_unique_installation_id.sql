-- Enforce 1-to-1 binding between a GitHub App installation_id and a Studio user
alter table public.repo_bindings
  add constraint repo_bindings_installation_id_unique unique (installation_id);
