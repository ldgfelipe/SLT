/**
 * Catálogo de intenciones de mensaje (vocabulario del sistema, en código).
 * Cada intención guía a la IA: objetivo, canales aptos, tono y CTA típico.
 * La propuesta siempre es borrador editable; nada se envía solo.
 */
export type MessageChannel = 'whatsapp' | 'mail';

export interface MessageIntention {
  key: string;
  label: string;
  objective: string;
  channels: MessageChannel[];
  toneGuide: string;
  cta: string;
}

export const MESSAGE_INTENTIONS: MessageIntention[] = [
  {
    key: 'primer_contacto',
    label: 'Primer contacto',
    objective: 'Presentarse a un prospecto que aún no conoce al negocio y abrir conversación sin presionar.',
    channels: ['whatsapp', 'mail'],
    toneGuide: 'Breve, cordial y concreto; una sola idea de valor.',
    cta: 'Invitar a responder o a una llamada breve.',
  },
  {
    key: 'seguimiento',
    label: 'Seguimiento',
    objective: 'Retomar tras un primer mensaje sin respuesta, aportando algo nuevo sin reclamar.',
    channels: ['whatsapp', 'mail'],
    toneGuide: 'Amable y ligero; cero culpa por no responder.',
    cta: 'Pregunta simple de sí/no o elección entre dos opciones.',
  },
  {
    key: 'reactivacion',
    label: 'Reactivación',
    objective: 'Volver con clientes o contactos dormidos recordando el valor y una novedad.',
    channels: ['whatsapp', 'mail'],
    toneGuide: 'Cercano, con motivo claro para volver ahora.',
    cta: 'Invitar a retomar, agendar o aprovechar la novedad.',
  },
  {
    key: 'promocion',
    label: 'Promoción',
    objective: 'Comunicar una oferta o temporada con vigencia, sin inventar precios ni descuentos no dados.',
    channels: ['whatsapp', 'mail'],
    toneGuide: 'Directo y atractivo, sin exagerar ni prometer de más.',
    cta: 'Aprovechar antes de la fecha o pedir informes.',
  },
  {
    key: 'cita_recordatorio',
    label: 'Cita / recordatorio',
    objective: 'Confirmar o recordar una cita o visita y facilitar reagendar.',
    channels: ['whatsapp'],
    toneGuide: 'Claro y breve, con los datos de la cita si se dan.',
    cta: 'Confirmar asistencia o proponer otro horario.',
  },
  {
    key: 'cotizacion',
    label: 'Cotización',
    objective: 'Enviar o dar seguimiento a una cotización y resolver dudas para avanzar.',
    channels: ['whatsapp', 'mail'],
    toneGuide: 'Profesional y transparente; sin inventar montos.',
    cta: 'Confirmar si la propuesta funciona o agendar llamada para ajustarla.',
  },
  {
    key: 'agradecimiento_resena',
    label: 'Agradecimiento / reseña',
    objective: 'Agradecer la compra o el servicio y pedir una reseña o recomendación.',
    channels: ['whatsapp', 'mail'],
    toneGuide: 'Genuino y corto; la reseña se pide como favor, no obligación.',
    cta: 'Dejar reseña o recomendar a alguien.',
  },
  {
    key: 'bienvenida',
    label: 'Bienvenida',
    objective: 'Primer mensaje a un lead que acaba de registrarse: dar la bienvenida y el siguiente paso.',
    channels: ['whatsapp', 'mail'],
    toneGuide: 'Cálido y orientador; un solo siguiente paso.',
    cta: 'Completar el siguiente paso o responder una pregunta inicial.',
  },
  {
    key: 'invitacion_evento',
    label: 'Invitación a evento',
    objective: 'Invitar a un evento, webinar, apertura o demo con fecha y beneficio claros.',
    channels: ['whatsapp', 'mail'],
    toneGuide: 'Entusiasta sin exagerar; datos concretos si se dan.',
    cta: 'Confirmar asistencia o registrarse.',
  },
  {
    key: 'recuperacion',
    label: 'Recuperación',
    objective: 'Recuperar a quien abandonó un registro o compra, resolviendo la duda probable.',
    channels: ['mail', 'whatsapp'],
    toneGuide: 'Empático, sin presión; ofrecer ayuda.',
    cta: 'Retomar donde se quedó o pedir ayuda.',
  },
];

export function intentionByKey(key: string | null | undefined): MessageIntention | null {
  if (!key) return null;
  return MESSAGE_INTENTIONS.find((i) => i.key === key) || null;
}

export function intentionsForChannel(channel: MessageChannel): MessageIntention[] {
  return MESSAGE_INTENTIONS.filter((i) => i.channels.includes(channel));
}
