-- ============================================================
-- BUSINESS PROFILES - Ficha de Negocio por Cliente
-- ============================================================
-- Tabla para guardar el perfil de negocio versionado por cliente
-- Cada cliente puede tener múltiples perfiles (historial), 
-- pero solo 1 activo a la vez

create table if not exists public.business_profiles (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  -- Datos básicos del negocio
  sector text,
  servicios_principales text[] default '{}',
  propuesta_de_valor text,
  diferenciadores text[],
  -- Público objetivo y ubicación
  publico_objetivo text,
  ubicacion text,
  idioma text default 'es-MX',
  tono_marca text default 'profesional',
  -- Datos de contacto y web
  sitio_web_url text,
  paginas_destino jsonb default '[]'::jsonb, -- [{nombre, url, objetivo, oferta}]
  competidores text[], -- URLs o @usuarios, opcional
  -- Objetivos y métricas
  objetivo_principal text check (objetivo_principal in ('trafico_a_funnel', 'aumentar_presencia_de_marca', 'leads', 'ventas')),
  objetivo_mensual_leads integer default 0,
  presupuesto_tiempo_semanal text,
  -- Palabras clave y restricciones
  palabras_clave text[] default '{}',
  temas_prohibidos text[] default '{}',
  -- Metadatos
  version integer default 1,
  creado_por uuid references auth.users(id),
  actualizado_por uuid references auth.users(id),
  actualizado_at timestamptz not null default now(),
  creado_at timestamptz not null default now(),
  activo boolean default true
);

-- Índices para performance
create index if not exists idx_business_profiles_client
  on public.business_profiles (client_id, activo desc);

create index if not exists idx_business_profiles_activo
  on public.business_profiles (client_id, activo);

-- RLS
alter table public.business_profiles enable row level security;

-- Políticas: usuarios ven solo sus propios perfiles
-- Usamos DO bloque para compatibilidad con versiones de PG que no tienen IF NOT EXISTS para POLICY
do $$
begin
  if not exists (select 1 from pg_policy where polname = 'Users view own business profiles') then
    create policy "Users view own business profiles" 
    on public.business_profiles for select to authenticated
    using (client_id in (select u.client_id from users u where u.id = auth.uid()));
  end if;
end$$;

-- SuperAdmin ve todos
drop policy if exists "Service role manages business profiles" on public.business_profiles;
create policy "Service role manages business profiles" 
on public.business_profiles for all to service_role using (true) with check (true);

-- Comentario
comment on table public.business_profiles is 'Ficha de negocio versionada por cliente - Fuente de verdad para generaciones de IA';