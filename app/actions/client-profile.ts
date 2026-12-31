'use server';

import { revalidatePath } from 'next/cache';
import { getCurrentUser } from '@/app/actions/auth';
import { canAccessClient } from '@/lib/growth/access';
import {
  getClientProfileData,
  saveClientProfileFields,
  saveClientWhatsAppMessage,
  type ClientProfileData,
} from '@/lib/clients/profile';

export interface SaveClientProfileInput {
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
  /** '' = sin mensaje propio, se usa el default del sistema. */
  whatsappMessage: string;
}

function toTextArray(value: string): string[] {
  return value.split(',').map((v) => v.trim()).filter(Boolean);
}
function toIntOrNull(value: string): number | null {
  const n = parseInt(value, 10);
  return Number.isFinite(n) ? n : null;
}

async function requireClientAccess(
  clientId: string
): Promise<{ error: string } | { error?: undefined }> {
  const user = await getCurrentUser();
  if (!user) return { error: 'No autenticado.' };
  if (!clientId || !canAccessClient(user, clientId)) {
    return { error: 'No tienes acceso a ese cliente.' };
  }
  return {};
}

export async function getClientProfile(
  clientId: string
): Promise<{ success: true; profile: ClientProfileData } | { success: false; error: string }> {
  const access = await requireClientAccess(clientId);
  if (access.error) return { success: false, error: access.error };
  try {
    const profile = await getClientProfileData(clientId);
    if (!profile) return { success: false, error: 'Cliente no encontrado.' };
    return { success: true, profile };
  } catch (err: any) {
    return { success: false, error: err?.message || 'No se pudo cargar la ficha.' };
  }
}

export async function saveClientProfile(
  clientId: string,
  input: SaveClientProfileInput
): Promise<
  | { success: true; warning?: string }
  | { success: false; error: string }
> {
  const access = await requireClientAccess(clientId);
  if (access.error) return { success: false, error: access.error };
  try {
    const { phase2Ready } = await saveClientProfileFields(clientId, {
      sector: input.sector,
      propuesta_de_valor: input.propuestaDeValor,
      publico_objetivo: input.publicoObjetivo,
      tono_marca: input.tonoMarca,
      ubicacion: input.ubicacion,
      brand_colors: toTextArray(input.brandColors || ''),
      social_platforms: toTextArray(input.socialPlatforms || ''),
      years_in_activity: toIntOrNull(input.yearsInActivity || ''),
      yearly_revenue: input.yearlyRevenue || null,
      number_employees: toIntOrNull(input.numberEmployees || ''),
    });
    await saveClientWhatsAppMessage(clientId, input.whatsappMessage);
    revalidatePath('/dashboard/clients');
    revalidatePath('/dashboard/prospecting');
    revalidatePath('/dashboard/contacts');
    return phase2Ready
      ? { success: true }
      : {
          success: true,
          warning:
            'La ficha se guardó como en la Fase 1. Los campos nuevos (colores, redes, años, ingresos, empleados y nicho en columnas) se guardarán cuando pegues el SQL de la Fase 2 en Supabase.',
        };
  } catch (err: any) {
    return { success: false, error: err?.message || 'No se pudo guardar la ficha.' };
  }
}

/** Guarda solo el mensaje de WhatsApp del cliente (desde Prospección). */
export async function saveWhatsAppMessageForClient(
  clientId: string,
  message: string
): Promise<{ success: true } | { success: false; error: string }> {
  const access = await requireClientAccess(clientId);
  if (access.error) return { success: false, error: access.error };
  try {
    await saveClientWhatsAppMessage(clientId, message);
    revalidatePath('/dashboard/prospecting');
    revalidatePath('/dashboard/contacts');
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'No se pudo guardar el mensaje.' };
  }
}
