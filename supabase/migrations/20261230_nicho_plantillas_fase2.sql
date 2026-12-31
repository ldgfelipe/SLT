-- Fase 2 nichos e intenciones: nicho como columnas, campos del perfil
-- que no se persistían y biblioteca de plantillas por cliente/canal/intención.
-- Idempotente: se puede pegar más de una vez sin borrar datos.
-- El código en producción tolera que esta migración aún no esté aplicada
-- (fallback Fase 1); al aplicarla, lo nuevo empieza a funcionar.

-- 1) Nicho del cliente como columnas consultables
alter table public.clients add column if not exists nicho_grupo text;
alter table public.clients add column if not exists nicho_categoria text;
alter table public.clients add column if not exists nicho_texto text;

create index if not exists idx_clients_nicho
  on public.clients (nicho_grupo, nicho_categoria);

-- 2) Campos del perfil de empresa que el formulario ya pedía pero no
--    tenían columna (brand_colors, social_platforms, years_in_activity,
--    yearly_revenue, number_employees)
alter table public.business_profiles add column if not exists brand_colors text[] default '{}';
alter table public.business_profiles add column if not exists social_platforms text[] default '{}';
alter table public.business_profiles add column if not exists years_in_activity integer;
alter table public.business_profiles add column if not exists yearly_revenue text;
alter table public.business_profiles add column if not exists number_employees integer;

-- 3) Biblioteca de plantillas de mensaje por cliente, canal e intención
create table if not exists public.client_message_templates (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  canal text not null check (canal in ('whatsapp', 'mail')),
  intencion text not null,
  nombre text not null,
  asunto text,
  cuerpo text not null,
  activo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_client_message_templates_lookup
  on public.client_message_templates (client_id, canal, intencion, activo);

create unique index if not exists uq_client_message_templates_nombre
  on public.client_message_templates (client_id, canal, intencion, nombre);

-- RLS como business_profiles/app_settings: sin políticas públicas; la app
-- accede con service role (getSupabaseAdmin). No se abre acceso nuevo.
alter table public.client_message_templates enable row level security;

drop policy if exists "Service role manages client message templates"
  on public.client_message_templates;
create policy "Service role manages client message templates"
  on public.client_message_templates
  for all to service_role using (true) with check (true);

notify pgrst, 'reload schema';
