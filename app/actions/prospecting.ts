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

function normalizeWebsite(website: string | null): string {
  if (!website) return '';
  return website
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .replace(/\/$/, '');
}

/**
 * Guarda prospectos elegidos como contactos del ambiente activo.
 *
 * Requiere la migración 20261217_contacts_email_nullable.sql aplicada en
 * Supabase para guardar prospectos con teléfono pero sin email (email nulo).
 * Si la migración aún no se aplica, esos prospectos fallan con un error
 * claro y los que traen email se guardan igual. No se inventa un correo.
 */
export async function saveProspects(input: {
  clientId: string;
  categoryLabel: string;
  locality: string;
  prospects: Prospect[];
}): Promise<{
  success: boolean;
  error?: string;
  saved?: number;
  duplicates?: number;
  skippedNoContact?: number;
  total?: number;
  errors?: string[];
}> {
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

    const { data: existing, error: existingError } = await supabase
      .from('contacts')
      .select('email, phone, data')
      .eq('client_id', input.clientId);
    if (existingError) return { success: false, error: existingError.message };

    const existingEmails = new Set<string>();
    const existingPhones = new Set<string>();
    const existingOsmIds = new Set<string>();
    const existingWebsites = new Set<string>();
    for (const row of existing || []) {
      if (row.email) existingEmails.add(String(row.email).toLowerCase());
      const phone = normalizePhone(row.phone || null);
      if (phone) existingPhones.add(phone);
      const prospecting =
        row.data && typeof row.data === 'object'
          ? (row.data as Record<string, unknown>).prospecting
          : null;
      if (prospecting && typeof prospecting === 'object') {
        const p = prospecting as Record<string, unknown>;
        if (typeof p.osm_id === 'string') existingOsmIds.add(p.osm_id);
        const website = normalizeWebsite(
          typeof p.website === 'string' ? p.website : null
        );
        if (website) existingWebsites.add(website);
      }
    }

    let saved = 0;
    let duplicates = 0;
    let skippedNoContact = 0;
    const errors: string[] = [];

    for (const prospect of prospects) {
      const rawEmail = (prospect.email || '').trim().toLowerCase();
      const email = rawEmail && EMAIL_RE.test(rawEmail) ? rawEmail : null;
      const phone = normalizePhone(prospect.phone);
      if (!email && !phone) {
        skippedNoContact += 1;
        continue;
      }
      const website = normalizeWebsite(prospect.website);
      if (
        (email && existingEmails.has(email)) ||
        existingOsmIds.has(prospect.osmId) ||
        (phone && existingPhones.has(phone)) ||
        (website && existingWebsites.has(website))
      ) {
        duplicates += 1;
        continue;
      }

      const { error } = await supabase.from('contacts').insert({
        client_id: input.clientId,
        first_name: prospect.name.slice(0, 200),
        last_name: null,
        email,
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

      if (error) {
        // La unicidad (client_id, email) también cuenta como duplicado.
        if (error.code === '23505') duplicates += 1;
        else if (error.code === '23502' && !email) {
          errors.push(
            `${prospect.name}: falta aplicar en Supabase la migración 20261217_contacts_email_nullable.sql para guardar prospectos sin correo.`
          );
        } else errors.push(`${prospect.name}: ${error.message}`);
        continue;
      }

      saved += 1;
      if (email) existingEmails.add(email);
      existingOsmIds.add(prospect.osmId);
      if (phone) existingPhones.add(phone);
      if (website) existingWebsites.add(website);
    }

    revalidatePath('/dashboard/contacts');
    revalidatePath('/dashboard/prospecting');

    if (saved === 0 && errors.length > 0) {
      return { success: false, error: errors[0], saved, duplicates, skippedNoContact, total: prospects.length, errors };
    }
    return {
      success: true,
      saved,
      duplicates,
      skippedNoContact,
      total: prospects.length,
      errors,
    };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Error al guardar prospectos.',
    };
  }
}
