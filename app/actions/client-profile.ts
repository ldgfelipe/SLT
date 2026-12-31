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
  /** '' = sin mensaje propio, se usa el default del sistema. */
  whatsappMessage: string;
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
  if ('error' in access) return { success: false, error: access.error };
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
): Promise<{ success: true } | { success: false; error: string }> {
  const access = await requireClientAccess(clientId);
  if ('error' in access) return { success: false, error: access.error };
  try {
    await saveClientProfileFields(clientId, {
      sector: input.sector,
      propuesta_de_valor: input.propuestaDeValor,
      publico_objetivo: input.publicoObjetivo,
      tono_marca: input.tonoMarca,
      ubicacion: input.ubicacion,
    });
    await saveClientWhatsAppMessage(clientId, input.whatsappMessage);
    revalidatePath('/dashboard/clients');
    revalidatePath('/dashboard/prospecting');
    revalidatePath('/dashboard/contacts');
    return { success: true };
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
  if ('error' in access) return { success: false, error: access.error };
  try {
    await saveClientWhatsAppMessage(clientId, message);
    revalidatePath('/dashboard/prospecting');
    revalidatePath('/dashboard/contacts');
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'No se pudo guardar el mensaje.' };
  }
}
