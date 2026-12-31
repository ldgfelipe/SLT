import type { MessageChannel } from './intentions';

export interface MessageVariant {
  mensaje?: string;
  asunto?: string;
  html?: string;
}

/**
 * Pide 3 variantes de mensaje a la IA (1 petición) según nicho del
 * cliente + intención. Devuelve borradores editables; nada se guarda
 * ni se envía. Lanza Error con el mensaje claro del servidor
 * (401/429/503) para mostrarlo tal cual, sin éxito falso.
 */
export async function requestMessageProposal(params: {
  clientId: string;
  channel: MessageChannel;
  intention: string;
  instruction?: string;
}): Promise<MessageVariant[]> {
  const res = await fetch('/api/ai-agent', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      action: 'generate_message_proposal',
      client_id: params.clientId,
      channel: params.channel,
      intention: params.intention,
      instruction: params.instruction || '',
    }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !Array.isArray(data?.variants) || data.variants.length === 0) {
    throw new Error(
      data?.error || `No se pudo generar la propuesta (error ${res.status}).`
    );
  }
  return data.variants as MessageVariant[];
}
