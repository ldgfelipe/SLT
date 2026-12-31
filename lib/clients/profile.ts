import { getSupabaseAdmin } from '@/lib/supabase/admin';
import {
  getClientWhatsAppMessage,
  saveClientWhatsAppMessage,
} from '@/lib/messaging/whatsapp-message';
import { isMissingSchemaError } from '@/lib/messaging/templates';
import { NICHOS, nichoFromSector, precisionFromSector } from '@/lib/nichos';

/**
 * Ficha del cliente (nicho y datos del negocio). Fase 1: business_profiles
 * + mensaje WhatsApp en app_settings. Fase 2 (migración 20261230): nicho
 * también en columnas de clients y campos extra del perfil con columna.
 * El código tolera ambos estados: si el SQL aún no se pega en Supabase,
 * guarda como Fase 1 y reporta phase2Ready=false, sin éxito falso.
 */
export interface ClientProfileFields {
  sector?: string | null;
  propuesta_de_valor?: string | null;
  publico_objetivo?: string | null;
  tono_marca?: string | null;
  ubicacion?: string | null;
  brand_colors?: string[] | null;
  social_platforms?: string[] | null;
  years_in_activity?: number | null;
  yearly_revenue?: string | null;
  number_employees?: number | null;
}

const PHASE2_PROFILE_COLUMNS = [
  'brand_colors',
  'social_platforms',
  'years_in_activity',
  'yearly_revenue',
  'number_employees',
] as const;

export interface ClientProfileData {
  clientId: string;
  clientName: string;
  sector: string;
  propuestaDeValor: string;
  publicoObjetivo: string;
  tonoMarca: string;
  ubicacion: string;
  brandColors: string;
  socialPlatforms: string;
  yearsInActivity: string;
  yearlyRevenue: string;
  numberEmployees: string;
  /** false = falta pegar el SQL de la Fase 2 en Supabase. */
  phase2Ready: boolean;
  /** Mensaje de WhatsApp propio del cliente; '' = usa el default. */
  whatsappMessage: string;
}

export async function getActiveBusinessProfile(clientId: string): Promise<any | null> {
  const supabase = getSupabaseAdmin();
  const { data } = await supabase
    .from('business_profiles')
    .select('*')
    .eq('client_id', clientId)
    .eq('activo', true)
    .order('creado_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  return data || null;
}

function sectorFromClientColumns(clientRow: any): string {
  if (!clientRow?.nicho_grupo && !clientRow?.nicho_texto) return '';
  const nicho = NICHOS.find((n) => n.key === clientRow.nicho_categoria);
  const base = nicho
    ? `${nicho.group} / ${nicho.label}`
    : clientRow.nicho_grupo || '';
  const texto = (clientRow.nicho_texto || '').trim();
  if (base && texto) return `${base} (${texto})`;
  return base || texto;
}

export async function getClientProfileData(
  clientId: string
): Promise<ClientProfileData | null> {
  const supabase = getSupabaseAdmin();
  // select('*'): antes de la migración las columnas de nicho no vienen;
  // después vienen solas. Sin error en ninguno de los dos estados.
  const { data: clientRow } = await supabase
    .from('clients')
    .select('*')
    .eq('id', clientId)
    .maybeSingle();
  if (!clientRow) return null;

  const [profile, whatsappMessage] = await Promise.all([
    getActiveBusinessProfile(clientId),
    getClientWhatsAppMessage(clientId),
  ]);

  const phase2Ready =
    'nicho_grupo' in clientRow &&
    (!profile || 'brand_colors' in profile);

  return {
    clientId,
    clientName: clientRow.name || '',
    sector: profile?.sector || sectorFromClientColumns(clientRow),
    propuestaDeValor: profile?.propuesta_de_valor || '',
    publicoObjetivo: profile?.publico_objetivo || '',
    tonoMarca: profile?.tono_marca || '',
    ubicacion: profile?.ubicacion || '',
    brandColors: Array.isArray(profile?.brand_colors)
      ? profile.brand_colors.join(', ')
      : profile?.brand_colors || '',
    socialPlatforms: Array.isArray(profile?.social_platforms)
      ? profile.social_platforms.join(', ')
      : profile?.social_platforms || '',
    yearsInActivity:
      profile?.years_in_activity != null ? String(profile.years_in_activity) : '',
    yearlyRevenue: profile?.yearly_revenue || '',
    numberEmployees:
      profile?.number_employees != null ? String(profile.number_employees) : '',
    phase2Ready,
    whatsappMessage: whatsappMessage || '',
  };
}

/** Nicho en columnas de clients (Fase 2); tolera que aún no existan. */
export async function saveClientNichoColumns(
  clientId: string,
  sector: string | null | undefined
): Promise<boolean> {
  if (sector === undefined) return true;
  const supabase = getSupabaseAdmin();
  const nicho = nichoFromSector(sector);
  const precision = precisionFromSector(sector);
  const payload = {
    nicho_grupo: nicho ? nicho.group : null,
    nicho_categoria: nicho ? nicho.key : null,
    nicho_texto: nicho
      ? precision || null
      : sector && sector.trim()
        ? sector.trim()
        : null,
  };
  const { error } = await supabase.from('clients').update(payload).eq('id', clientId);
  if (error) {
    if (isMissingSchemaError(error)) return false;
    throw new Error(error.message);
  }
  return true;
}

/**
 * Guarda campos de la ficha fusionando con el perfil activo (versionado).
 * Si las columnas Fase 2 aún no existen, reintenta sin ellas y lo reporta.
 */
export async function saveClientProfileFields(
  clientId: string,
  fields: ClientProfileFields
): Promise<{ phase2Ready: boolean }> {
  const supabase = getSupabaseAdmin();
  const current = await getActiveBusinessProfile(clientId);

  const merged: Record<string, any> = current ? { ...current } : {};
  delete merged.id;
  delete merged.creado_at;
  delete merged.actualizado_at;
  delete merged.creado_por;
  delete merged.actualizado_por;

  for (const [key, value] of Object.entries(fields)) {
    if (value !== undefined) {
      merged[key] =
        typeof value === 'string'
          ? value.trim()
            ? value.trim()
            : null
          : value;
    }
  }
  merged.client_id = clientId;
  merged.activo = true;
  merged.version = (current?.version || 0) + 1;
  if (!merged.tono_marca) merged.tono_marca = 'profesional';
  if (!merged.idioma) merged.idioma = 'es-MX';

  const { error: deactivateError } = await supabase
    .from('business_profiles')
    .update({ activo: false })
    .eq('client_id', clientId)
    .eq('activo', true);
  if (deactivateError) throw new Error(deactivateError.message);

  let phase2Ready = true;
  let { error: insertError } = await supabase
    .from('business_profiles')
    .insert(merged);
  if (insertError && isMissingSchemaError(insertError)) {
    // SQL de la Fase 2 aún sin pegar: guardar como Fase 1, sin los campos
    // nuevos, y decirlo (phase2Ready=false), nunca éxito falso.
    phase2Ready = false;
    const fallback = { ...merged };
    for (const column of PHASE2_PROFILE_COLUMNS) delete fallback[column];
    const retry = await supabase.from('business_profiles').insert(fallback);
    insertError = retry.error;
  }
  if (insertError) throw new Error(insertError.message);

  const nichoSaved = await saveClientNichoColumns(clientId, fields.sector);
  return { phase2Ready: phase2Ready && nichoSaved };
}

export { saveClientWhatsAppMessage };
