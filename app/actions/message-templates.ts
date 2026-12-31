'use server';

import { getCurrentUser } from '@/app/actions/auth';
import { canAccessClient } from '@/lib/growth/access';
import { intentionByKey, type MessageChannel } from '@/lib/messaging/intentions';
import {
  deleteMessageTemplate,
  listMessageTemplates,
  saveMessageTemplate,
  MIGRATION_MISSING_MESSAGE,
  type MessageTemplate,
} from '@/lib/messaging/templates';

async function requireClientAccess(clientId: string): Promise<string | null> {
  const user = await getCurrentUser();
  if (!user) return 'No autenticado.';
  if (!clientId || !canAccessClient(user, clientId)) {
    return 'No tienes acceso a ese cliente.';
  }
  return null;
}

export async function listTemplatesForClient(
  clientId: string,
  canal: MessageChannel,
  intencion?: string
): Promise<
  | { success: true; templates: MessageTemplate[]; migrationMissing: boolean }
  | { success: false; error: string }
> {
  const accessError = await requireClientAccess(clientId);
  if (accessError) return { success: false, error: accessError };
  try {
    const result = await listMessageTemplates(clientId, canal, intencion);
    return { success: true, ...result };
  } catch (err: any) {
    return { success: false, error: err?.message || 'No se pudieron cargar las plantillas.' };
  }
}

export async function saveTemplateForClient(input: {
  clientId: string;
  canal: MessageChannel;
  intencion: string;
  nombre: string;
  asunto?: string | null;
  cuerpo: string;
}): Promise<
  | { success: true; template: MessageTemplate }
  | { success: false; error: string; migrationMissing?: boolean }
> {
  const accessError = await requireClientAccess(input.clientId);
  if (accessError) return { success: false, error: accessError };
  if (!intentionByKey(input.intencion)) {
    return { success: false, error: 'Intención no válida.' };
  }
  if (!input.nombre.trim()) return { success: false, error: 'Ponle un nombre a la plantilla.' };
  if (!input.cuerpo.trim()) return { success: false, error: 'La plantilla no puede ir vacía.' };
  try {
    const result = await saveMessageTemplate(input);
    if (result.migrationMissing || !result.template) {
      return { success: false, error: MIGRATION_MISSING_MESSAGE, migrationMissing: true };
    }
    return { success: true, template: result.template };
  } catch (err: any) {
    return { success: false, error: err?.message || 'No se pudo guardar la plantilla.' };
  }
}

export async function deleteTemplateForClient(
  clientId: string,
  templateId: string
): Promise<{ success: true } | { success: false; error: string; migrationMissing?: boolean }> {
  const accessError = await requireClientAccess(clientId);
  if (accessError) return { success: false, error: accessError };
  try {
    const result = await deleteMessageTemplate(clientId, templateId);
    if (result.migrationMissing) {
      return { success: false, error: MIGRATION_MISSING_MESSAGE, migrationMissing: true };
    }
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'No se pudo borrar la plantilla.' };
  }
}
