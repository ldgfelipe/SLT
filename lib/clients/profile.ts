import { getSupabaseAdmin } from '@/lib/supabase/admin';
import {
  getClientWhatsAppMessage,
  saveClientWhatsAppMessage,
} from '@/lib/messaging/whatsapp-message';

/**
 * Ficha del cliente (nicho y datos del negocio) sin migración: vive en
 * business_profiles, el mismo perfil que lee el Agente IA. Al guardar se
 * FUSIONA con el perfil activo: los campos que la ficha no toca
 * (competidores, diferenciadores, servicios, etc.) se conservan.
 */
export interface ClientProfileFields {
  sector?: string | null;
  propuesta_de_valor?: string | null;
  publico_objetivo?: string | null;
  tono_marca?: string | null;
  ubicacion?: string | null;
}

export interface ClientProfileData {
  clientId: string;
  clientName: string;
  sector: string;
  propuestaDeValor: string;
  publicoObjetivo: string;
  tonoMarca: string;
  ubicacion: string;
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

export async function getClientProfileData(
  clientId: string
): Promise<ClientProfileData | null> {
  const supabase = getSupabaseAdmin();
  const { data: clientRow } = await supabase
    .from('clients')
    .select('id, name')
    .eq('id', clientId)
    .maybeSingle();
  if (!clientRow) return null;

  const [profile, whatsappMessage] = await Promise.all([
    getActiveBusinessProfile(clientId),
    getClientWhatsAppMessage(clientId),
  ]);

  return {
    clientId,
    clientName: clientRow.name || '',
    sector: profile?.sector || '',
    propuestaDeValor: profile?.propuesta_de_valor || '',
    publicoObjetivo: profile?.publico_objetivo || '',
    tonoMarca: profile?.tono_marca || '',
    ubicacion: profile?.ubicacion || '',
    whatsappMessage: whatsappMessage || '',
  };
}

/**
 * Guarda campos de la ficha fusionando con el perfil activo (versionado:
 * desactiva el anterior e inserta uno nuevo con todo lo anterior más los
 * cambios). Solo se pisan los campos presentes en `fields`.
 */
export async function saveClientProfileFields(
  clientId: string,
  fields: ClientProfileFields
): Promise<void> {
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
      merged[key] = value && String(value).trim() ? String(value).trim() : null;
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

  const { error: insertError } = await supabase
    .from('business_profiles')
    .insert(merged);
  if (insertError) throw new Error(insertError.message);
}

export { saveClientWhatsAppMessage };
