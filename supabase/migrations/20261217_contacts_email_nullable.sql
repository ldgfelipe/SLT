-- Migración: permitir contactos sin email (prospectos con solo teléfono)
-- Fecha: 2026-12-17
-- Ejecutar a mano en Supabase → SQL Editor → Run (proyecto slt-vercel).
-- Vercel no ejecuta migraciones. Es idempotente: se puede correr más de una vez.
--
-- Qué hace:
--   1. Quita el NOT NULL de contacts.email.
--   2. Reemplaza el constraint único (client_id, email) por un índice único
--      parcial: la unicidad por cliente se mantiene para los correos que
--      existen, y puede haber varios contactos sin email en el mismo cliente.
--
-- Orden: aplicar esta migración en Supabase ANTES de guardar prospectos sin
-- correo desde Prospección. El código tolera ambos estados: con email guarda
-- igual que antes; sin email y sin migración, reporta error claro por
-- prospecto en vez de un éxito falso.

alter table contacts alter column email drop not null;

alter table contacts drop constraint if exists contacts_email_key;
alter table contacts drop constraint if exists contacts_client_id_email_key;

create unique index if not exists contacts_client_id_email_unique_idx
  on contacts (client_id, email)
  where email is not null;

-- Refrescar la caché de esquema de PostgREST para que la API vea el cambio.
notify pgrst, 'reload schema';

-- ---------------------------------------------------------------------------
-- Cómo revertir (solo si ya no hay contactos sin email, o tras borrarlos /
-- asignarles un correo; si quedan email nulos, el SET NOT NULL fallará):
--
--   drop index if exists contacts_client_id_email_unique_idx;
--   alter table contacts
--     add constraint contacts_client_id_email_key unique (client_id, email);
--   alter table contacts alter column email set not null;
--   notify pgrst, 'reload schema';
-- ---------------------------------------------------------------------------
