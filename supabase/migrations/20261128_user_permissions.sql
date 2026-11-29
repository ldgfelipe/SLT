-- ============================================================
-- Permisos de usuarios: rol colaborador + ambientes múltiples + módulos
--
-- Cambios:
--   1. users.role acepta 'collaborator'
--   2. users.modules (jsonb): null = sin restricción de módulos,
--      array de keys = solo los módulos listados
--   3. user_clients: ambientes habilitados por usuario
--      (los usuarios 'client_admin' usan la columna legacy users.client_id)
-- ============================================================

-- 1. Rol: agregar 'collaborator'
alter table users drop constraint if exists users_role_check;
alter table users
  add constraint users_role_check check (role in ('root', 'client_admin', 'collaborator'));

-- 2. Módulos permitidos del usuario (null o ausente = acceso a todos los módulos)
alter table users add column if not exists modules jsonb;

-- 3. Ambientes habilitados por usuario (multi-cliente)
create table if not exists user_clients (
  user_id uuid not null references users(id) on delete cascade,
  client_id uuid not null references clients(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, client_id)
);

create index if not exists idx_user_clients_user on user_clients(user_id);
create index if not exists idx_user_clients_client on user_clients(client_id);

alter table user_clients enable row level security;
drop policy if exists "Public access to user_clients" on user_clients;
create policy "Public access to user_clients" on user_clients
  for all using (true) with check (true);
