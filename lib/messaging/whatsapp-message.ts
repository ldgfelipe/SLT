import { getSetting, setSettings, deleteSetting } from '@/lib/app/settings';
import { defaultWhatsAppTemplate } from '@/lib/contact/whatsapp';

/**
 * Mensaje de WhatsApp por cliente, sin migración: vive en app_settings
 * con clave `whatsapp_message:<client_id>` (mismo patrón que las reglas
 * de conversión por sitio). Resolución: mensaje del cliente → default
 * del sistema en voz del cliente activo.
 */
export function whatsappMessageKey(clientId: string): string {
  return `whatsapp_message:${clientId}`;
}

/** Mensaje guardado del cliente, o null si usa el default. */
export async function getClientWhatsAppMessage(
  clientId: string
): Promise<string | null> {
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
  const clean = (message || '').trim();
  if (!clean) {
    await deleteSetting(whatsappMessageKey(clientId));
    return;
  }
  await setSettings({ [whatsappMessageKey(clientId)]: clean.slice(0, 2000) });
}
