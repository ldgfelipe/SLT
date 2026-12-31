/**
 * Enlace wa.me para contactar por WhatsApp desde el número guardado.
 * No envía nada por API: abre WhatsApp del usuario con el mensaje
 * precargado y él decide si lo manda.
 *
 * Mensaje por cliente: cada cliente/ambiente puede guardar el suyo
 * (app_settings, ver lib/messaging/whatsapp-message.ts); si no tiene,
 * se usa el default del sistema en voz del cliente activo.
 * Variables: {negocio} y {nombre} (destinatario), {cliente} (ambiente
 * activo) y {nicho} (ramo del cliente).
 */

/** Normaliza a formato internacional solo dígitos, o null si no es usable. */
export function normalizeWhatsAppPhone(phone: string | null | undefined): string | null {
  if (!phone) return null;
  let digits = phone.replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.length === 10) return `52${digits}`; // México sin código de país
  if (digits.length === 13 && digits.startsWith('521')) {
    // México histórico: 52 + 1 + 10 dígitos
    return `52${digits.slice(3)}`;
  }
  if (digits.length >= 11 && digits.length <= 15) return digits; // ya trae código de país
  return null;
}

/** Plantilla default del sistema, en voz del cliente activo. */
export function defaultWhatsAppTemplate(): string {
  return 'Hola, {negocio}. Les escribimos de {cliente}. ¿Les podemos compartir una idea breve para conseguir más clientes?';
}

export interface WhatsAppVars {
  negocio?: string;
  nombre?: string;
  cliente?: string;
  nicho?: string;
}

/** Sustituye las variables de la plantilla; limpia huecos si falta un dato. */
export function renderWhatsAppMessage(template: string, vars: WhatsAppVars): string {
  const negocio = (vars.negocio || vars.nombre || '').trim();
  const nombre = (vars.nombre || vars.negocio || '').trim();
  const cliente = (vars.cliente || '').trim();
  const nicho = (vars.nicho || '').trim();
  let text = (template || '')
    .split('{negocio}').join(negocio)
    .split('{nombre}').join(nombre)
    .split('{cliente}').join(cliente)
    .split('{nicho}').join(nicho);
  // Sin nombre de cliente no debe quedar "de ." ni dobles espacios.
  text = text
    .replace(/\bde\s*\./g, '.')
    .replace(/Hola,\s*\./g, 'Hola.')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return text;
}

export function defaultWhatsAppMessage(name: string, clientName?: string): string {
  return renderWhatsAppMessage(defaultWhatsAppTemplate(), {
    negocio: name,
    cliente: clientName,
  });
}

export function whatsappLink(
  phone: string | null | undefined,
  name: string,
  message?: string
): string | null {
  const normalized = normalizeWhatsAppPhone(phone);
  if (!normalized) return null;
  const text = (message || defaultWhatsAppMessage(name)).trim();
  return `https://wa.me/${normalized}?text=${encodeURIComponent(text)}`;
}
