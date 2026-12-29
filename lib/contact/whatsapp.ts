/**
 * Enlace wa.me para contactar por WhatsApp desde el número guardado.
 * No envía nada por API: abre WhatsApp del usuario con el mensaje
 * precargado y él decide si lo manda.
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

export function defaultWhatsAppMessage(name: string): string {
  const business = (name || '').trim();
  return business
    ? `Hola, ${business}. Les escribo de una agencia de marketing. ¿Les puedo compartir una idea breve para conseguir más clientes?`
    : 'Hola. Les escribo de una agencia de marketing. ¿Les puedo compartir una idea breve para conseguir más clientes?';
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
