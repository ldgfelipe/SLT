'use server';

import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { revalidatePath } from 'next/cache';
import { getCurrentUser } from '@/app/actions/auth';
import { canAccessClient } from '@/lib/growth/access';
import {
  searchProspectsOSM,
  type Prospect,
  type ProspectSearchResult,
} from '@/lib/prospecting/osm';

export async function searchProspects(input: {
  clientId: string;
  categoryKey: string;
  locality: string;
  radiusKm: number;
}): Promise<
  | { success: true; result: ProspectSearchResult }
  | { success: false; error: string }
> {
  const user = await getCurrentUser();
  if (!user) return { success: false, error: 'No autenticado.' };
  if (!canAccessClient(user, input.clientId)) {
    return { success: false, error: 'Sin acceso a este ambiente.' };
  }
  try {
    const result = await searchProspectsOSM({
      categoryKey: input.categoryKey,
      locality: input.locality,
      radiusKm: input.radiusKm,
    });
    return { success: true, result };
  } catch (err) {
    return {
      success: false,
      error:
        err instanceof Error
          ? err.message
          : 'No se pudo buscar en OpenStreetMap. Intenta de nuevo.',
    };
  }
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function normalizePhone(phone: string | null): string {
  return phone ? phone.replace(/\D/g, '') : '';
}

/**
 * Guarda prospectos elegidos como contactos del ambiente activo.
 *
 * Cada prospecto se intenta por separado: un duplicado o un error en uno
 * NO detiene a los demás. Al final se reporta por registro qué se guardó,
 * qué ya existía y qué falló y por qué.
 *
 * Identidad principal: el id de OpenStreetMap. Sucursales de una cadena
 * comparten sitio web, teléfono central y a veces correo, pero son
 * negocios distintos: el sitio web ya no marca duplicado por sí solo, y
 * si el correo ya existe en otro prospecto guardado, la sucursal se
 * guarda sin correo (la unicidad es por cliente y correo) en vez de
 * perderse.
 *
 * Requiere la migración 20261217_contacts_email_nullable.sql aplicada en
 * Supabase para guardar prospectos con teléfono pero sin email (email
 * nulo). Si aún no se aplica, esos registros fallan con un aviso claro y
 * los que traen email se guardan igual. No se inventa un correo.
 */
export interface SaveProspectsResult {
  success: boolean;
  error?: string;
  saved?: number;
  duplicates?: number;
  skippedNoContact?: number;
  total?: number;
  errors?: string[];
  savedIds?: string[];
  duplicateIds?: string[];
  skippedIds?: string[];
  errorItems?: { osmId: string; name: string; message: string }[];
  migrationMissing?: boolean;
}

export async function saveProspects(input: {
  clientId: string;
  categoryLabel: string;
  locality: string;
  prospects: Prospect[];
}): Promise<SaveProspectsResult> {
  const user = await getCurrentUser();
  if (!user) return { success: false, error: 'No autenticado.' };
  if (!canAccessClient(user, input.clientId)) {
    return { success: false, error: 'Sin acceso a este ambiente.' };
  }

  const prospects = (input.prospects || []).slice(0, 100);
  if (prospects.length === 0) {
    return { success: false, error: 'Selecciona al menos un prospecto.' };
  }

  try {
    const supabase = getSupabaseAdmin();

    // Contactos existentes del ambiente, paginando para no quedarnos con
    // la primera ventana si ya hay muchos.
    const existing: { email: string | null; phone: string | null; data: unknown }[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error: existingError } = await supabase
        .from('contacts')
        .select('email, phone, data')
        .eq('client_id', input.clientId)
        .range(from, from + 999);
      if (existingError) return { success: false, error: existingError.message };
      existing.push(...(data || []));
      if (!data || data.length < 1000) break;
    }

    const existingOsmIds = new Set<string>();
    // correo/teléfono -> osm_id del contacto que lo tiene (null si es un
    // contacto manual o de formulario, sin prospecting).
    const emailOwner = new Map<string, string | null>();
    const phoneOwner = new Map<string, string | null>();
    for (const row of existing) {
      const prospecting =
        row.data && typeof row.data === 'object'
          ? (row.data as Record<string, unknown>).prospecting
          : null;
      const osmId =
        prospecting &&
        typeof prospecting === 'object' &&
        typeof (prospecting as Record<string, unknown>).osm_id === 'string'
          ? ((prospecting as Record<string, unknown>).osm_id as string)
          : null;
      if (osmId) existingOsmIds.add(osmId);
      if (row.email) emailOwner.set(String(row.email).toLowerCase(), osmId);
      const phone = normalizePhone(row.phone || null);
      if (phone) phoneOwner.set(phone, osmId);
    }

    const savedIds: string[] = [];
    const duplicateIds: string[] = [];
    const skippedIds: string[] = [];
    const errorItems: { osmId: string; name: string; message: string }[] = [];
    let migrationMissing = false;

    for (const prospect of prospects) {
      try {
        const rawEmail = (prospect.email || '').trim().toLowerCase();
        let email = rawEmail && EMAIL_RE.test(rawEmail) ? rawEmail : null;
        const phone = normalizePhone(prospect.phone);
        if (!email && !phone) {
          skippedIds.push(prospect.osmId);
          continue;
        }

        // Ya guardado antes (mismo negocio de OpenStreetMap).
        if (existingOsmIds.has(prospect.osmId)) {
          duplicateIds.push(prospect.osmId);
          continue;
        }
        // Correo/teléfono de un contacto manual o de formulario: es el
        // mismo negocio, duplicado. Si pertenece a otro prospecto
        // guardado, es otra sucursal de la cadena y sí se agrega.
        if (email && emailOwner.has(email) && emailOwner.get(email) === null) {
          duplicateIds.push(prospect.osmId);
          continue;
        }
        if (phone && phoneOwner.has(phone) && phoneOwner.get(phone) === null) {
          duplicateIds.push(prospect.osmId);
          continue;
        }
        // Sucursal con el correo de otra ya guardada: se guarda sin
        // correo para no chocar con la unicidad (cliente, correo).
        if (email && emailOwner.has(email)) email = null;

        const insertRow = (emailValue: string | null) => ({
          client_id: input.clientId,
          first_name: prospect.name.slice(0, 200),
          last_name: null,
          email: emailValue,
          phone: prospect.phone || null,
          data: {
            prospecting: {
              source: 'openstreetmap',
              osm_id: prospect.osmId,
              category: input.categoryLabel,
              locality: input.locality,
              address: prospect.address,
              website: prospect.website,
              phone: prospect.phone,
              opening_hours: prospect.openingHours,
              lat: prospect.lat,
              lon: prospect.lon,
              saved_at: new Date().toISOString(),
            },
          },
        });

        let { error } = await supabase.from('contacts').insert(insertRow(email));
        // Unicidad de correo (carrera o correo compartido no detectado):
        // reintentar sin correo en vez de perder el registro.
        if (error && error.code === '23505' && email) {
          email = null;
          ({ error } = await supabase.from('contacts').insert(insertRow(email)));
        }

        if (error) {
          if (error.code === '23505') {
            duplicateIds.push(prospect.osmId);
          } else if (error.code === '23502' && !email) {
            migrationMissing = true;
            errorItems.push({
              osmId: prospect.osmId,
              name: prospect.name,
              message:
                'sin correo: falta aplicar en Supabase la migración 20261217_contacts_email_nullable.sql',
            });
          } else {
            errorItems.push({
              osmId: prospect.osmId,
              name: prospect.name,
              message: error.message,
            });
          }
          continue;
        }

        savedIds.push(prospect.osmId);
        existingOsmIds.add(prospect.osmId);
        if (email) emailOwner.set(email, prospect.osmId);
        if (phone) phoneOwner.set(phone, prospect.osmId);
      } catch (err) {
        // Un registro que explota no detiene a los demás.
        errorItems.push({
          osmId: prospect.osmId,
          name: prospect.name,
          message: err instanceof Error ? err.message : 'Error inesperado al guardar.',
        });
      }
    }

    revalidatePath('/dashboard/contacts');
    revalidatePath('/dashboard/prospecting');

    const errors = errorItems.map((e) => `${e.name}: ${e.message}`);
    const result: SaveProspectsResult = {
      success: savedIds.length > 0 || duplicateIds.length > 0 || errorItems.length === 0,
      saved: savedIds.length,
      duplicates: duplicateIds.length,
      skippedNoContact: skippedIds.length,
      total: prospects.length,
      errors,
      savedIds,
      duplicateIds,
      skippedIds,
      errorItems,
      migrationMissing,
    };
    if (!result.success) result.error = errors[0] || 'No se pudo guardar ningún prospecto.';
    return result;
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Error al guardar prospectos.',
    };
  }
}
