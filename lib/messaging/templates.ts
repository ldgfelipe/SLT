import { getSupabaseAdmin } from '@/lib/supabase/admin';
import type { MessageChannel } from '@/lib/messaging/intentions';

/**
 * Biblioteca de plantillas por cliente/canal/intención (Fase 2).
 * La tabla llega con la migración 20261230_nicho_plantillas_fase2.sql,
 * que Felipe pega en Supabase; Vercel no la ejecuta. Antes de eso, todo
 * devuelve migrationMissing=true y la app sigue con el fallback Fase 1
 * (mensaje de WhatsApp en app_settings), sin romperse ni fingir éxito.
 */
export interface MessageTemplate {
  id: string;
  clientId: string;
  canal: MessageChannel;
  intencion: string;
  nombre: string;
  asunto: string | null;
  cuerpo: string;
  activo: boolean;
  updatedAt: string | null;
}

export const MIGRATION_MISSING_MESSAGE =
  'Falta aplicar el SQL de la Fase 2 en Supabase (20261230_nicho_plantillas_fase2.sql). Mientras tanto todo sigue como en la Fase 1.';

export function isMissingSchemaError(error: any): boolean {
  if (!error) return false;
  const code = String(error.code || '');
  const message = String(error.message || '').toLowerCase();
  return (
    code === '42P01' || // undefined_table
    code === '42703' || // undefined_column
    code === 'PGRST204' || // columna no encontrada en schema cache
    code === 'PGRST205' || // tabla no encontrada en schema cache
    message.includes('client_message_templates') ||
    message.includes('nicho_') ||
    message.includes('brand_colors') ||
    message.includes('social_platforms') ||
    message.includes('years_in_activity') ||
    message.includes('yearly_revenue') ||
    message.includes('number_employees') ||
    message.includes('schema cache')
  );
}

function mapRow(row: any): MessageTemplate {
  return {
    id: row.id,
    clientId: row.client_id,
    canal: row.canal,
    intencion: row.intencion,
    nombre: row.nombre,
    asunto: row.asunto || null,
    cuerpo: row.cuerpo || '',
    activo: row.activo !== false,
    updatedAt: row.updated_at || null,
  };
}

export async function listMessageTemplates(
  clientId: string,
  canal: MessageChannel,
  intencion?: string
): Promise<{ templates: MessageTemplate[]; migrationMissing: boolean }> {
  const supabase = getSupabaseAdmin();
  let query = supabase
    .from('client_message_templates')
    .select('*')
    .eq('client_id', clientId)
    .eq('canal', canal)
    .eq('activo', true)
    .order('updated_at', { ascending: false });
  if (intencion) query = query.eq('intencion', intencion);
  const { data, error } = await query;
  if (error) {
    if (isMissingSchemaError(error)) return { templates: [], migrationMissing: true };
    throw new Error(error.message);
  }
  return { templates: (data || []).map(mapRow), migrationMissing: false };
}

export async function saveMessageTemplate(input: {
  clientId: string;
  canal: MessageChannel;
  intencion: string;
  nombre: string;
  asunto?: string | null;
  cuerpo: string;
}): Promise<{ template: MessageTemplate | null; migrationMissing: boolean }> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from('client_message_templates')
    .upsert(
      {
        client_id: input.clientId,
        canal: input.canal,
        intencion: input.intencion,
        nombre: input.nombre.trim().slice(0, 120),
        asunto: input.asunto?.trim() ? input.asunto.trim().slice(0, 300) : null,
        cuerpo: input.cuerpo.slice(0, 20000),
        activo: true,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'client_id,canal,intencion,nombre' }
    )
    .select('*')
    .single();
  if (error) {
    if (isMissingSchemaError(error)) return { template: null, migrationMissing: true };
    throw new Error(error.message);
  }
  return { template: mapRow(data), migrationMissing: false };
}

export async function deleteMessageTemplate(
  clientId: string,
  templateId: string
): Promise<{ migrationMissing: boolean }> {
  const supabase = getSupabaseAdmin();
  const { error } = await supabase
    .from('client_message_templates')
    .delete()
    .eq('id', templateId)
    .eq('client_id', clientId);
  if (error) {
    if (isMissingSchemaError(error)) return { migrationMissing: true };
    throw new Error(error.message);
  }
  return { migrationMissing: false };
}
