/**
 * Catálogo de claves configurables desde el sitio.
 * Las variables `NEXT_PUBLIC_*` y el bootstrap de Supabase NO van aquí.
 */
export interface SecretKeyDef {
  key: string;
  label: string;
  hint?: string;
  group: string;
  placeholder?: string;
}

export const SECRET_KEY_GROUPS: Array<{ id: string; label: string }> = [
  { id: 'ai', label: 'Asistente de IA (OpenRouter)' },
  { id: 'groq', label: 'Groq (respaldo)' },
  { id: 'security', label: 'Seguridad' },
  { id: 'meta', label: 'Meta / Facebook / Instagram' },
  { id: 'tiktok', label: 'TikTok' },
  { id: 'linkedin', label: 'LinkedIn' },
  { id: 'x', label: 'X (Twitter)' },
  { id: 'threads', label: 'Threads' },
  { id: 'youtube', label: 'YouTube' },
];

export const SECRET_KEYS: SecretKeyDef[] = [
  // Asistente de IA (OpenRouter): modelos :free a $0, 20 peticiones/min
  // y 50/día gratis (1.000/día con una compra única de $10 en OpenRouter).
  { key: 'ia_provider', label: 'IA_PROVIDER', group: 'ai',
    placeholder: 'openrouter', hint: 'Proveedor de IA: openrouter (gratis) u openai.' },
  { key: 'ia_api_key', label: 'IA_API_KEY', group: 'ai',
    hint: 'Llave de OpenRouter (se crea en openrouter.ai/keys). Sin ella el análisis y el plan devuelven un error claro, no una plantilla.' },
  { key: 'openai_api_key', label: 'OPENAI_API_KEY', group: 'ai',
    hint: 'Llave de OpenAI para generar imágenes (DALL-E). Se lee solo en el servidor; nunca viaja al navegador. Sin ella, las propuestas quedan sin imagen.' },
  { key: 'ia_model', label: 'IA_MODEL', group: 'ai',
    placeholder: 'auto', hint: 'auto (recomendado): rota automáticamente entre los modelos gratis verificados (Gemma 4, Ernie, Nemotron...); o escribe un modelo concreto, p. ej. google/gemma-4-31b-it:free, que se prueba primero y luego rota por el resto.' },

  // Groq (respaldo): plan gratis permanente (~200.000 tokens/día). Entra
  // solo cuando OpenRouter agota su límite diario o falla en todos sus
  // modelos gratis. Sin esta llave, el asistente sigue funcionando solo
  // con OpenRouter, como antes.
  { key: 'groq_api_key', label: 'GROQ_API_KEY', group: 'groq',
    hint: 'Llave de Groq (se crea en console.groq.com/keys). Respaldo gratis del asistente de IA; se guarda cifrada.' },

  // Seguridad
  { key: 'CRON_SECRET', label: 'CRON_SECRET', group: 'security',
    hint: 'Debe coincidir con la que usan los crons (Supabase o Vercel).' },
  { key: 'TOKEN_ENCRYPTION_KEY', label: 'TOKEN_ENCRYPTION_KEY', group: 'security',
    hint: 'Clave maestra para cifrar tokens. Si no existe, se usa SUPABASE_SERVICE_ROLE_KEY.' },
  { key: 'OAUTH_STATE_SECRET', label: 'OAUTH_STATE_SECRET', group: 'security',
    hint: 'Firma del estado OAuth. Si se omite, se usa TOKEN_ENCRYPTION_KEY.' },

  // Meta
  { key: 'META_APP_ID', label: 'META_APP_ID', group: 'meta',
    hint: 'ID de la app de Facebook para OAuth de FB / IG / Threads.' },
  { key: 'META_APP_SECRET', label: 'META_APP_SECRET', group: 'meta',
    hint: 'Secreto de la app de Facebook.' },
  { key: 'META_GRAPH_VERSION', label: 'META_GRAPH_VERSION', group: 'meta',
    placeholder: 'v20.0', hint: 'Opcional. Por defecto v20.0.' },
  { key: 'META_AD_ACCOUNT_ID', label: 'META_AD_ACCOUNT_ID', group: 'meta',
    placeholder: '1121420584106874', hint: 'Sin el prefijo act_.' },
  { key: 'META_PAGE_ID', label: 'META_PAGE_ID', group: 'meta',
    placeholder: '1320047334532792' },
  { key: 'IG_USER_ID', label: 'IG_USER_ID', group: 'meta',
    placeholder: '17841414535979831' },
  { key: 'META_WEBHOOK_VERIFY_TOKEN', label: 'META_WEBHOOK_VERIFY_TOKEN', group: 'meta',
    hint: 'Token de verificación del webhook de Meta.' },

  // TikTok
  { key: 'TIKTOK_CLIENT_KEY', label: 'TIKTOK_CLIENT_KEY', group: 'tiktok' },
  { key: 'TIKTOK_CLIENT_SECRET', label: 'TIKTOK_CLIENT_SECRET', group: 'tiktok' },
  { key: 'TIKTOK_SANDBOX_TARGET', label: 'TIKTOK_SANDBOX_TARGET', group: 'tiktok',
    placeholder: 'User ID de prueba', hint: 'Solo para sandbox/testing. Dejar vacío para producción.' },

  // LinkedIn
  { key: 'LINKEDIN_CLIENT_ID', label: 'LINKEDIN_CLIENT_ID', group: 'linkedin' },
  { key: 'LINKEDIN_CLIENT_SECRET', label: 'LINKEDIN_CLIENT_SECRET', group: 'linkedin' },
  { key: 'LINKEDIN_API_VERSION', label: 'LINKEDIN_API_VERSION', group: 'linkedin',
    placeholder: '202410', hint: 'Opcional. Por defecto 202410.' },

  // X
  { key: 'X_CLIENT_ID', label: 'X_CLIENT_ID', group: 'x' },
  { key: 'X_CLIENT_SECRET', label: 'X_CLIENT_SECRET', group: 'x' },

  // Threads
  { key: 'THREADS_APP_ID', label: 'THREADS_APP_ID', group: 'threads' },
  { key: 'THREADS_APP_SECRET', label: 'THREADS_APP_SECRET', group: 'threads' },

  // YouTube
  { key: 'GOOGLE_CLIENT_ID', label: 'GOOGLE_CLIENT_ID', group: 'youtube' },
  { key: 'GOOGLE_CLIENT_SECRET', label: 'GOOGLE_CLIENT_SECRET', group: 'youtube' },
];

export const SECRET_KEYS_BY_KEY: Record<string, SecretKeyDef> =
  Object.fromEntries(SECRET_KEYS.map((item) => [item.key, item]));

export const SECRET_KEY_KEYS = SECRET_KEYS.map((item) => item.key);
