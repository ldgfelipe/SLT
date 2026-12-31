import { getSetting, setSettings, deleteSetting } from '@/lib/app/settings';
import { defaultWhatsAppTemplate } from '@/lib/contact/whatsapp';
import {
  deleteMessageTemplate,
  listMessageTemplates,
  saveMessageTemplate,
} from '@/lib/messaging/templates';

/**
 * Mensaje de WhatsApp por cliente. Fase 1: app_settings
 * `whatsapp_message:<client_id>`. Fase 2: además se guarda como plantilla
 * whatsapp/primer_contacto en client_message_templates y se lee de ahí
 * primero, con fallback al setting viejo. Si el SQL aún no se pega en
 * Supabase, todo sigue funcionando como Fase 1.
 * Resolución: mensaje del cliente → default del sistema.
 */
export const WHATSAPP_TEMPLATE_NAME = 'Mensaje de WhatsApp del cliente';

export function whatsappMessageKey(clientId: string): string {
  return `whatsapp_message:${clientId}`;
}

/** Mensaje guardado del cliente, o null si usa el default. */
export async function getClientWhatsAppMessage(
  clientId: string
): Promise<string | null> {
  try {
    const { templates, migrationMissing } = await listMessageTemplates(
      clientId,
      'whatsapp',
      'primer_contacto'
    );
    if (!migrationMissing) {
      const own = templates.find((t) => t.nombre === WHATSAPP_TEMPLATE_NAME);
      if (own && own.cuerpo.trim()) return own.cuerpo.trim();
    }
  } catch {
    // La biblioteca nunca debe tumbar la lectura del mensaje.
  }
  const value = await getSetting(whatsappMessageKey(clientId));
  return value && value.trim() ? value.trim() : null;
}

/** Plantilla efectiva para el cliente (la suya o el default). */
export async function resolveWhatsAppTemplate(clientId: string): Promise<string> {
  return (await getClientWhatsAppMessage(clientId)) || defaultWhatsAppTemplate();
}

/** Guarda el mensaje del cliente; vacío = volver al default. */
export async function saveClientWhatsAppMessage(
  clientId: string,
  message: string
): Promise<void> {
  const clean = (message || '').trim().slice(0, 2000);
  if (!clean) {
    await deleteSetting(whatsappMessageKey(clientId));
    try {
      const { templates } = await listMessageTemplates(
        clientId,
        'whatsapp',
        'primer_contacto'
      );
      const own = templates.find((t) => t.nombre === WHATSAPP_TEMPLATE_NAME);
      if (own) await deleteMessageTemplate(clientId, own.id);
    } catch {
      // Sin migración no hay plantilla que borrar; el setting ya se borró.
    }
    return;
  }
  // Setting de Fase 1 siempre: es el fallback si falta la migración.
  await setSettings({ [whatsappMessageKey(clientId)]: clean });
  try {
    await saveMessageTemplate({
      clientId,
      canal: 'whatsapp',
      intencion: 'primer_contacto',
      nombre: WHATSAPP_TEMPLATE_NAME,
      cuerpo: clean,
    });
  } catch {
    // Sin migración, el setting ya guardó el mensaje.
  }
}
