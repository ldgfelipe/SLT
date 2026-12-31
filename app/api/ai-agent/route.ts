import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/app/actions/auth';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { canAccessClient } from '@/lib/growth/access';
import type { SocialProvider } from '@/types/database';
import { getSettings } from '@/lib/app/settings';
import { intentionByKey } from '@/lib/messaging/intentions';
import { isMissingSchemaError } from '@/lib/messaging/templates';
import { saveClientNichoColumns } from '@/lib/clients/profile';

// Modelos :free verificados hoy (2026-12-26) en el catálogo oficial de
// OpenRouter (https://openrouter.ai/api/v1/models): precio $0, endpoint
// /chat/completions y response_format (JSON). El catálogo rota cada pocas
// semanas: si un modelo deja de existir, su llamada devuelve 404 y se pasa
// al siguiente de la lista. Excluidos a propósito:
// - nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free,
//   nvidia/nemotron-3.5-lightning:free y
//   nvidia/nemotron-3-ultra-550b-a55b:free (ya no anuncian
//   response_format, así que rechazarían el pedido de JSON; los dos
//   últimos salieron de la rotación el 2026-12-26).
// - scaledown/toolcall:free (solo tool calls, no devuelve texto).
// - ~recursive/flint-latest:free y ~z-ai/glm-latest:free (alias de
//   modelos ya incluidos).
const FREE_MODEL_ROTATION: string[] = [
  'google/gemma-4-31b-it:free',
  'google/gemma-4-26b-a4b-it:free',
  'z-ai/glm-5.3:free',
  'prime-intellect/intellect-4:free',
  'particle-ai/particle-1:free',
  'nvidia/nemotron-3.5-super-vl:free',
  'recursive/flint-v1.1:free',
  'liquid/lfm-3-1.7b:free',
  'openrouter/free',
];

// Modelos de Groq verificados (2026-12-06): plan gratis permanente
// (~1.000 peticiones/día por modelo, 8.000 tokens/min, 200.000 tokens/día;
// el límite que manda es el de tokens). Groq cuenta prompt_tokens +
// max_tokens contra los 8.000/min ANTES de generar, por eso las llamadas
// a Groq se limitan a GROQ_MAX_TOKENS. Los modelos Llama de Groq ya no
// están en el plan gratis (retirados ago-2026): no usar llama-3.3-70b-versatile.
const GROQ_MODELS: string[] = ['openai/gpt-oss-120b', 'openai/gpt-oss-20b'];
const GROQ_MAX_TOKENS = 3500;

// Detecta si un error 429 de OpenRouter es el límite DIARIO de la cuenta
// (50 peticiones/día con menos de $10 comprados; 1.000/día con $10 o más),
// que es común a todos los modelos :free. En ese caso rotar no sirve:
// ningún modelo gratis responderá hasta las 00:00 UTC. Un 429 sin estas
// marcas es un límite por modelo o por proveedor (saturación) y sí admite
// rotación. Es una heurística sobre el cuerpo del error: OpenRouter marca
// el límite diario con free_model_daily_requests o con un mensaje de
// "free models per day"; el 429 del proveedor trae error.metadata
// .provider_code y no menciona el límite diario gratis.
function isDailyFreeLimit(errorBody: unknown): boolean {
  const text = JSON.stringify(errorBody ?? '').toLowerCase();
  if (text.includes('free_model_daily_requests')) return true;
  const mentionsFree = text.includes('free');
  const mentionsDaily =
    text.includes('per day') || text.includes('per-day') || text.includes('daily');
  const mentionsLimit =
    text.includes('limit') ||
    text.includes('exceed') ||
    text.includes('quota') ||
    text.includes('reached');
  return mentionsFree && mentionsDaily && mentionsLimit;
}

// Configuraciones por proveedor de IA.
// OpenRouter es compatible con la API de OpenAI y tiene modelos :free a $0
// (20 peticiones/min, 50/día gratis; 1.000/día con una compra única de $10).
// NOTA: el antiguo proveedor "openroute" era OpenRouteService (rutas y
// direcciones), no tiene nada que ver con IA y se eliminó.
const PROVIDERS_CONFIG = {
  openai: {
    name: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1/chat/completions',
    apiHeader: 'Authorization',
    apiValue: 'Bearer ',
    models: ['gpt-4o', 'gpt-4', 'gpt-3.5-turbo'],
    defaultModel: 'gpt-4o',
  },
  freellmapi: {
    name: 'freellmapi',
    baseUrl: 'https://api.freellmapi.com/v1/chat/completions',
    apiHeader: 'Authorization',
    apiValue: 'Bearer ',
    models: ['auto', 'freellm/fast', 'freellm/pro'],
    defaultModel: 'auto',
  },
  openrouter: {
    name: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1/chat/completions',
    apiHeader: 'Authorization',
    apiValue: 'Bearer ',
    models: FREE_MODEL_ROTATION,
    defaultModel: 'google/gemma-4-31b-it:free',
    fallbackModel: 'openrouter/free',
  },
  groq: {
    name: 'Groq',
    baseUrl: 'https://api.groq.com/openai/v1/chat/completions',
    apiHeader: 'Authorization',
    apiValue: 'Bearer ',
    models: GROQ_MODELS,
    defaultModel: 'openai/gpt-oss-120b',
    maxTokens: GROQ_MAX_TOKENS,
  },
};

// Obtener configuración actual del proveedor desde Supabase.
// Antes usaba .select(...).in('key', [6 claves]).single(): .single() con
// varias filas siempre falla (PGRST116) y caía al default sin key. Ahora se
// leen las claves con getSettings, que además descifra app_settings.value.
async function getProviderConfig() {
  const settings = await getSettings([
    'ia_provider',
    'ia_api_key',
    'ia_model',
    'ia_temperature',
    'ia_max_tokens',
    'ia_timeout',
    'groq_api_key',
  ]).catch(() => ({} as Record<string, string | null>));

  const requested = settings.ia_provider || 'openrouter';
  const provider = (PROVIDERS_CONFIG as Record<string, any>)[requested]
    ? requested
    : 'openrouter';
  const providerConfig =
    (PROVIDERS_CONFIG as Record<string, any>)[provider] ||
    PROVIDERS_CONFIG.openrouter;

  const groqApiKey = settings.groq_api_key || '';
  const iaApiKey = settings.ia_api_key || '';
  const configuredMaxTokens = parseInt(settings.ia_max_tokens || '4000') || 4000;
  return {
    provider,
    // La llave del proveedor principal: Groq usa groq_api_key, los demás ia_api_key.
    apiKey: provider === 'groq' ? groqApiKey : iaApiKey,
    iaApiKey,
    groqApiKey,
    model: settings.ia_model || providerConfig.defaultModel,
    temperature: parseFloat(settings.ia_temperature || '0.7') || 0.7,
    // Groq cuenta prompt_tokens + max_tokens contra los 8.000/min antes de
    // generar: se limita a GROQ_MAX_TOKENS para no rebotar con 413.
    maxTokens:
      provider === 'groq'
        ? Math.min(configuredMaxTokens, GROQ_MAX_TOKENS)
        : configuredMaxTokens,
    timeout: parseInt(settings.ia_timeout || '60') || 60,
    config: providerConfig,
  };
}

// Error de IA con mensaje claro para el usuario y código HTTP.
class AIError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status = 503, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

// Extrae un objeto JSON de la respuesta del modelo (tolera ```json y texto
// alrededor del JSON).
function parseJsonContent(content: string): any {
  const cleaned = content
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '');
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) return JSON.parse(cleaned.slice(start, end + 1));
    throw new AIError('La IA no devolvió un JSON válido.', 503);
  }
}

// Intenta una llamada de chat con JSON en UN proveedor, rotando por sus
// modelos: OpenRouter rota por FREE_MODEL_ROTATION; Groq por GROQ_MODELS;
// otros proveedores prueban su modelo y su fallbackModel si lo tienen.
// Ante 429/404/5xx, JSON inválido o timeout de un modelo, se pasa al
// siguiente sin devolver error todavía; solo si todos fallan se devuelve
// un AIError. El 429 del límite DIARIO de OpenRouter se detecta por el
// cuerpo del error (isDailyFreeLimit) o por los headers X-RateLimit, y
// corta la rotación de inmediato, porque ningún modelo gratis de
// OpenRouter responderá hasta las 00:00 UTC (código 'daily_limit').
// El 401 (llave inválida, código 'invalid_key') y el 402 (sin créditos,
// código 'no_credits') se reportan de inmediato, sin rotar: ningún
// modelo los arregla.
// NOTA: OpenRouter también acepta un campo `models` con fallbacks en el
// body, pero no se usa aquí a propósito: con él los errores por modelo
// quedan ocultos dentro de una sola respuesta y no se podría detectar el
// límite diario ni registrar qué modelo falló y con qué status.
async function tryProviderModels(
  providerKey: string,
  providerCfg: any,
  apiKey: string,
  models: string[],
  messages: any[],
  opts: { maxTokens: number; timeout: number; temperature: number }
): Promise<any> {
  const displayName =
    providerKey === 'groq'
      ? 'Groq'
      : providerKey === 'openrouter'
        ? 'OpenRouter'
        : providerKey;
  const keyHint =
    providerKey === 'groq'
      ? 'Revisa GROQ_API_KEY en Configuración → Groq (respaldo).'
      : 'Revisa IA_API_KEY en Configuración → Asistente de IA.';
  const useJsonFormat = providerKey === 'openrouter' || providerKey === 'groq';
  const baseUrl = providerCfg.baseUrl;

  let lastError: any = null;
  let sawRateLimit = false;

  for (const model of models) {
    try {
      const response = await fetch(baseUrl, {
        method: 'POST',
        headers: {
          [providerCfg.apiHeader || 'Authorization']: `${providerCfg.apiValue || 'Bearer '}${apiKey}`,
          'Content-Type': 'application/json',
          'X-Title': 'SLT',
        },
        body: JSON.stringify({
          model,
          messages,
          temperature: opts.temperature ?? 0.7,
          max_tokens: opts.maxTokens ?? 4000,
          ...(useJsonFormat
            ? { response_format: { type: 'json_object' } }
            : {}),
        }),
        signal: AbortSignal.timeout((opts.timeout || 60) * 1000),
      });

      if (!response.ok) {
        const text = await response.text().catch(() => '');
        let errorBody: any = null;
        try {
          errorBody = JSON.parse(text);
        } catch {
          // Cuerpo de error no-JSON.
        }
        const errMessage =
          errorBody?.error?.message || text || `HTTP ${response.status}`;

        if (response.status === 401) {
          throw new AIError(
            `La llave de ${displayName} no es válida o caducó. ${keyHint}`,
            401,
            'invalid_key'
          );
        }
        if (response.status === 402) {
          throw new AIError(
            `${displayName} requiere créditos para este modelo o la cuenta tiene saldo negativo. Usa un modelo gratis y revisa el saldo.`,
            402,
            'no_credits'
          );
        }
        if (response.status === 429) {
          sawRateLimit = true;
          const resetMs = Number(
            response.headers.get('x-ratelimit-reset') || 0
          );
          const remaining = response.headers.get('x-ratelimit-remaining');
          // Límite diario (solo OpenRouter): el reset está a más de 5
          // minutos (el límite por minuto se resetea en ~60 s). El cuerpo
          // del error también lo marca.
          const dailyByHeaders =
            remaining === '0' && resetMs > Date.now() + 5 * 60 * 1000;
          if (
            providerKey === 'openrouter' &&
            (isDailyFreeLimit(errorBody ?? text) || dailyByHeaders)
          ) {
            throw new AIError(
              'Se agotó el límite diario gratis de OpenRouter (50 peticiones por día en la cuenta). Ningún modelo gratis responderá hasta las 00:00 UTC. Una compra única de $10 en OpenRouter lo sube a 1.000 peticiones por día.',
              429,
              'daily_limit'
            );
          }
          console.warn(
            `[ai-agent] ${displayName} ${model} devolvió 429 (límite por modelo/proveedor); rotando al siguiente modelo.`
          );
          lastError = new AIError(
            `El modelo ${model} devolvió límite de peticiones (429).`,
            429,
            'rate_limit'
          );
          continue;
        }
        if (response.status === 404 || response.status === 400) {
          console.warn(
            `[ai-agent] ${displayName} ${model} no disponible (${response.status}): ${String(errMessage).slice(0, 160)}; rotando al siguiente modelo.`
          );
          lastError = new AIError(
            `El modelo ${model} no está disponible (${response.status}).`,
            503
          );
          continue;
        }
        console.warn(
          `[ai-agent] ${displayName} ${model} falló con ${response.status}; rotando al siguiente modelo.`
        );
        lastError = new AIError(
          `${displayName} respondió ${response.status}: ${String(errMessage).slice(0, 200)}`,
          503
        );
        continue;
      }

      const result = await response.json();
      const content = result.choices?.[0]?.message?.content;
      if (!content) {
        console.warn(
          `[ai-agent] ${displayName} ${model} no devolvió contenido; rotando al siguiente modelo.`
        );
        lastError = new AIError('La IA no devolvió contenido.', 503);
        continue;
      }
      console.log(
        `[ai-agent] ${displayName} respondió con el modelo ${result.model || model}.`
      );
      return parseJsonContent(
        typeof content === 'string' ? content : JSON.stringify(content)
      );
    } catch (error: any) {
      if (error instanceof AIError) {
        // 401/402/límite diario: no mejoran con otro modelo del mismo
        // proveedor, se reportan ya (el llamador decide si prueba otro
        // proveedor). Un JSON inválido (sin código) sí rota.
        if (
          error.code === 'invalid_key' ||
          error.code === 'no_credits' ||
          error.code === 'daily_limit' ||
          error.code === 'rate_limit'
        ) {
          throw error;
        }
        lastError = error;
        continue;
      }
      if (error?.name === 'TimeoutError' || error?.name === 'AbortError') {
        console.warn(
          `[ai-agent] ${displayName} ${model} tardó demasiado en responder; rotando al siguiente modelo.`
        );
        lastError = new AIError(
          'La IA tardó demasiado en responder. Intenta de nuevo.',
          504
        );
        continue;
      }
      console.warn(
        `[ai-agent] Error de red con ${displayName} ${model}: ${error?.message || error}; rotando al siguiente modelo.`
      );
      lastError = error;
      continue;
    }
  }

  if (sawRateLimit) {
    throw new AIError(
      providerKey === 'openrouter'
        ? 'Todos los modelos gratis de OpenRouter devolvieron límite de peticiones (429). Espera unos minutos y vuelve a intentar; si el mensaje persiste, el límite diario de la cuenta (50 peticiones por día) puede estar agotado: se reinicia a las 00:00 UTC, y una compra única de $10 en OpenRouter lo sube a 1.000 peticiones por día.'
        : `Todos los modelos de ${displayName} devolvieron límite de peticiones (429). Espera unos minutos y vuelve a intentar.`,
      429,
      'rate_limit'
    );
  }
  throw lastError || new AIError('No se pudo contactar con la IA.', 503);
}

// Una llamada de chat con JSON: proveedor principal (ia_provider, por
// defecto OpenRouter) y, si falla en todos sus modelos o se agota su
// límite diario, Groq como respaldo cuando hay groq_api_key configurada
// (y viceversa si el principal es Groq y hay ia_api_key). Sin la llave
// del respaldo, el comportamiento es el mismo que antes. Un 401 (llave
// inválida) o 402 (sin créditos) se reporta aparte, sin probar el otro
// proveedor: la llave hay que corregirla, no rotarla.
async function callChatJSON(config: any, messages: any[]): Promise<any> {
  const primaryName: string = config.provider || 'openrouter';
  const primaryCfg =
    (PROVIDERS_CONFIG as Record<string, any>)[primaryName] ||
    PROVIDERS_CONFIG.openrouter;

  const attempts: Array<{ name: string; cfg: any; apiKey: string }> = [];
  const pushAttempt = (name: string, cfg: any, apiKey: string) => {
    if (apiKey && !attempts.some((a) => a.name === name)) {
      attempts.push({ name, cfg, apiKey });
    }
  };
  pushAttempt(primaryName, primaryCfg, config.apiKey || '');
  if (primaryName === 'openrouter') {
    pushAttempt('groq', PROVIDERS_CONFIG.groq, config.groqApiKey || '');
  } else if (primaryName === 'groq') {
    pushAttempt('openrouter', PROVIDERS_CONFIG.openrouter, config.iaApiKey || '');
  }

  if (attempts.length === 0) {
    const missingMsg =
      primaryName === 'groq'
        ? 'Falta configurar la llave de Groq. Créala en https://console.groq.com/keys y guárdala en Configuración → Groq (respaldo) (GROQ_API_KEY).'
        : 'Falta configurar la llave de OpenRouter. Créala en https://openrouter.ai/keys y guárdala en Configuración → Asistente de IA (IA_API_KEY).';
    throw new AIError(missingMsg, 503, 'missing_key');
  }

  const modelsFor = (name: string, cfg: any): string[] => {
    if (name === 'openrouter') {
      const configured =
        typeof config.model === 'string' ? config.model.trim() : '';
      const ordered =
        configured && configured !== 'auto'
          ? [configured, ...FREE_MODEL_ROTATION]
          : [...FREE_MODEL_ROTATION];
      return [...new Set(ordered)];
    }
    if (name === 'groq') {
      const configured =
        typeof config.model === 'string' ? config.model.trim() : '';
      const ordered =
        configured && GROQ_MODELS.includes(configured)
          ? [configured, ...GROQ_MODELS]
          : [...GROQ_MODELS];
      return [...new Set(ordered)];
    }
    const list = [config.model];
    const fallback = cfg?.fallbackModel;
    if (fallback && fallback !== config.model) list.push(fallback);
    return list;
  };

  const maxTokensFor = (name: string): number =>
    name === 'groq'
      ? Math.min(config.maxTokens ?? 4000, GROQ_MAX_TOKENS)
      : (config.maxTokens ?? 4000);

  const failures: Array<{ name: string; error: any }> = [];
  for (const attempt of attempts) {
    try {
      return await tryProviderModels(
        attempt.name,
        attempt.cfg,
        attempt.apiKey,
        modelsFor(attempt.name, attempt.cfg),
        messages,
        {
          maxTokens: maxTokensFor(attempt.name),
          timeout: config.timeout || 60,
          temperature: config.temperature ?? 0.7,
        }
      );
    } catch (error: any) {
      if (
        error instanceof AIError &&
        (error.code === 'invalid_key' || error.code === 'no_credits')
      ) {
        throw error;
      }
      failures.push({ name: attempt.name, error });
      if (attempt !== attempts[attempts.length - 1]) {
        console.warn(
          `[ai-agent] ${attempt.name} falló (${error?.message || error}); probando el proveedor de respaldo.`
        );
      }
    }
  }

  const last = failures[failures.length - 1];
  const detail = failures
    .map((f) => `${f.name}: ${f.error?.message || f.error}`)
    .join(' | ');
  throw new AIError(
    failures.length > 1
      ? `Se agotaron los proveedores de IA (${failures.map((f) => f.name).join(' y ')}). ${detail}`
      : detail || 'No se pudo contactar con la IA.',
    last?.error instanceof AIError ? last.error.status : 503,
    last?.error instanceof AIError ? last.error.code : undefined
  );
}

// Carga el contexto del negocio guardado: perfil activo, nombre del cliente
// (vive en clients.name) y análisis más reciente.
async function loadBusinessContext(supabase: any, clientId: string | null) {
  // clientId puede ser null (el POST ya devuelve 400 antes para las acciones
  // que lo requieren); en ese caso no hay contexto que cargar.
  if (!clientId) {
    return { profile: null, businessName: null, latestAnalysis: null };
  }
  const { data: profile } = await supabase
    .from('business_profiles')
    .select('*')
    .eq('client_id', clientId)
    .eq('activo', true)
    .order('creado_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  let businessName: string | null = null;
  if (profile) {
    const { data: clientRow } = await supabase
      .from('clients')
      .select('name')
      .eq('id', clientId)
      .single();
    businessName = clientRow?.name || null;
  }

  const { data: latestAnalysis } = await supabase
    .from('business_analyses')
    .select('*')
    .eq('client_id', clientId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  return { profile: profile || null, businessName, latestAnalysis: latestAnalysis || null };
}

// Mini-fichas de competencia (Capa A1): cada competidor trae nombre/@ o URL,
// red(es) y una frase de "qué hace bien", escritas por el usuario en el
// formulario de análisis. No hay búsqueda web ni scraping (eso es la Capa
// A2, con coste): la IA trabaja con estos datos y debe marcar en su
// respuesta qué es dato dado por el usuario y qué es inferencia suya.
function formatCompetitorProfiles(profiles: any): string {
  if (!Array.isArray(profiles) || profiles.length === 0) return '';
  return profiles
    .filter((p: any) => p && (p.name || p.handle))
    .map((p: any) => {
      const name = String(p.name || p.handle || '').trim();
      const handle =
        p.handle && String(p.handle).trim() && String(p.handle).trim() !== name
          ? ` (${String(p.handle).trim()})`
          : '';
      const platforms = p.platforms ? ` — Redes: ${String(p.platforms).trim()}` : '';
      const notes = p.notes ? ` — Qué hace bien: ${String(p.notes).trim()}` : '';
      return `- ${name}${handle}${platforms}${notes}`;
    })
    .join('\n');
}

// Formatea el análisis de competencia guardado en analysis_data para
// alimentar el prompt del plan: qué le funciona a cada competidor y qué
// huecos deja, para que cada propuesta tenga un porqué (angle).
function formatCompetitorAnalysis(analysisData: any): string {
  const list = analysisData?.competitor_analysis;
  if (!Array.isArray(list) || list.length === 0) return '';
  const lines = list.map((c: any) => {
    const works = Array.isArray(c.what_works) ? c.what_works.join('; ') : '';
    const opps = Array.isArray(c.opportunities) ? c.opportunities.join('; ') : '';
    return `- ${c.name || 'Competidor'}${c.handle ? ` (${c.handle})` : ''}${c.platforms?.length ? ` — Redes: ${c.platforms.join(', ')}` : ''}${works ? ` — Le funciona: ${works}` : ''}${opps ? ` — Huecos: ${opps}` : ''}`;
  });
  const diff = Array.isArray(analysisData?.differentiation)
    ? analysisData.differentiation.join(' | ')
    : '';
  return `${lines.join('\n')}${diff ? `\nDiferenciación: ${diff}` : ''}`;
}

// Análisis de negocio con IA real (OpenRouter, con Groq como respaldo si se agota). Si la IA falla, lanza AIError
// con un mensaje claro: nunca se devuelve una plantilla silenciosa.
async function analyzeBusiness(data: any, config: any): Promise<any> {
  const competitorBlock = formatCompetitorProfiles(data.competitor_profiles);
  const analysis = await callChatJSON(config, [
    {
      role: 'system',
      content:
        'Eres un experto en marketing y análisis de negocios. Respondes siempre con un objeto JSON válido, sin texto fuera del JSON, en español.',
    },
    {
      role: 'user',
      content: `Analiza el siguiente negocio y devuelve un JSON con: category, target_audience, competitors (array), brand_colors (array de hex), tone, key_messages (array de 3 mensajes clave específicos de este negocio, no genéricos), insights (array de 3 recomendaciones concretas y específicas para este negocio), competitor_analysis (array por competidor: name, handle, platforms (array), content_types (array), frequency, tone, what_works (array), opportunities (array)) y differentiation (array de 3 formas concretas de diferenciarse de la competencia).

Nombre: ${data.business_name}
Categoría: ${data.category || 'General'}
Descripción: ${data.description || ''}
Audiencia objetivo: ${data.target_audience || 'General'}
${competitorBlock ? `Competencia (datos dados por el usuario; en competitor_analysis marca qué es dato dado y qué es inferencia tuya):\n${competitorBlock}` : `Competidores: ${(data.competitors || []).join(', ') || 'Ninguno'}`}
Colores de marca: ${(data.brand_colors || []).join(', ') || 'Ninguno'}
Tono de comunicación: ${data.tone || 'Profesional'}`,
    },
  ]);

  return {
    category: analysis.category || data.category || 'General',
    target_audience: analysis.target_audience || data.target_audience || 'General',
    competitors: Array.isArray(analysis.competitors)
      ? analysis.competitors
      : data.competitors || [],
    brand_colors: Array.isArray(analysis.brand_colors)
      ? analysis.brand_colors
      : data.brand_colors || [],
    tone: analysis.tone || data.tone || 'Profesional',
    key_messages: Array.isArray(analysis.key_messages) ? analysis.key_messages : [],
    insights: Array.isArray(analysis.insights) ? analysis.insights : [],
    competitor_analysis: Array.isArray(analysis.competitor_analysis)
      ? analysis.competitor_analysis
      : [],
    differentiation: Array.isArray(analysis.differentiation)
      ? analysis.differentiation
      : [],
  };
}

// Generar plan de publicación con IA real (OpenRouter) en UNA sola llamada:
// todo el plan (análisis + posts) sale de esa llamada, para no gastar el
// límite gratuito (50 peticiones/día) con una llamada por post.
// Mantiene la estructura de plan_data que ya espera el calendario
// (posts con campo `date`; se añade también `fecha_posteo` con el mismo valor
// porque el diálogo lo muestra con ese nombre).
async function generateContentPlan(
  data: any,
  config: any,
  context: { analysis?: any; profile?: any }
) {
  const totalPosts = (data.duration_weeks || 1) * (data.posts_per_week || 3);
  // Configuración de campaña (Paso 5): si el cliente tiene una campaña
  // vigente creada desde Campañas, su objetivo, presupuesto y fechas
  // alimentan el plan y acotan el rango de fechas de las propuestas.
  const campaign = data.campaign || null;
  let totalDays = (data.duration_weeks || 1) * 7;
  const startDate = new Date();
  startDate.setDate(startDate.getDate() + 1); // el plan empieza mañana
  startDate.setHours(12, 0, 0, 0);
  if (campaign?.starts_at) {
    const campaignStart = new Date(campaign.starts_at);
    if (!isNaN(campaignStart.getTime()) && campaignStart > startDate) {
      startDate.setTime(campaignStart.getTime());
      startDate.setHours(12, 0, 0, 0);
    }
  }
  if (campaign?.ends_at) {
    const campaignEnd = new Date(campaign.ends_at);
    if (!isNaN(campaignEnd.getTime()) && campaignEnd >= startDate) {
      const campaignDays =
        Math.ceil((campaignEnd.getTime() - startDate.getTime()) / 86400000) + 1;
      totalDays = Math.max(1, Math.min(totalDays, campaignDays));
    }
  }
  const campaignBlock = campaign
    ? [
        campaign.name ? `Campaña: ${campaign.name}` : '',
        campaign.objective ? `Objetivo de campaña: ${campaign.objective}` : '',
        campaign.budget ? `Presupuesto de campaña: $${campaign.budget}` : '',
        campaign.starts_at && campaign.ends_at
          ? `Fechas de campaña: ${String(campaign.starts_at).slice(0, 10)} a ${String(campaign.ends_at).slice(0, 10)}`
          : '',
        campaign.cycle ? `Ciclo de campaña: ${campaign.cycle}` : '',
        'Cada propuesta debe servir al objetivo de esta campaña y caber en su presupuesto y fechas.',
      ]
        .filter(Boolean)
        .join('\n')
    : '';
  const businessName = data.business_name || 'Negocio';
  const analysisData = context.analysis?.analysis_data || context.analysis || null;
  const competitorAnalysisBlock = formatCompetitorAnalysis(analysisData);

  const result = await callChatJSON(config, [
    {
      role: 'system',
      content:
        'Eres un estratega de contenido para redes sociales. Respondes siempre con un objeto JSON válido, sin texto fuera del JSON, en español.',
    },
    {
      role: 'user',
      content: `Genera un plan de contenido para este negocio. Devuelve un JSON con: posts (array de ${totalPosts} publicaciones) y suggestions (array de 3 consejos). Cada post debe tener: titulo, descripcion (copy listo para publicar, específico del negocio, en el tono indicado), hashtag, hora_sugerida (HH:MM), tipo (texto, imagen, video o carrusel), plataforma (una de: ${data.platforms.join(', ')}), angle (por qué existe este post: responder a lo que hace un competidor, diferenciarse en algo concreto o aprovechar un hueco que deja la competencia) y competitor_ref (nombre del competidor al que responde el post, o null si no responde a ninguno). Reparte los posts a lo largo de ${data.duration_weeks} semana(s), ${data.posts_per_week} por semana. No incluyas fechas: las asigna el sistema.

Negocio: ${businessName}
Categoría: ${data.category || 'General'}
Descripción / propuesta de valor: ${data.description || ''}
Audiencia objetivo: ${data.target_audience || 'General'}
Competidores: ${(data.competitors || []).join(', ') || 'Ninguno'}
Tono de comunicación: ${data.tone || 'Profesional'}
${analysisData?.key_messages ? `Mensajes clave del análisis: ${analysisData.key_messages.join(' | ')}` : ''}
${analysisData?.insights ? `Insights del análisis: ${analysisData.insights.join(' | ')}` : ''}
${competitorAnalysisBlock ? `Análisis de competencia (cada propuesta debe nacer de aquí o de la diferenciación):\n${competitorAnalysisBlock}` : ''}${campaignBlock ? `\n${campaignBlock}` : ''}`, 
    },
  ]);

  const postsRaw = Array.isArray(result.posts) ? result.posts : [];
  if (postsRaw.length === 0) {
    throw new AIError('La IA no devolvió publicaciones para el plan.', 503);
  }

  const posts = postsRaw.slice(0, totalPosts).map((p: any, i: number) => {
    // Fecha: la que dé la IA si es válida y cae dentro del plan; si no,
    // se reparte uniformemente desde mañana a lo largo del plan.
    let dateStr: string | null = null;
    const rawDate = typeof p.date === 'string' ? p.date : typeof p.fecha_posteo === 'string' ? p.fecha_posteo : null;
    if (rawDate && /^\d{4}-\d{2}-\d{2}$/.test(rawDate)) {
      const d = new Date(`${rawDate}T12:00:00`);
      const end = new Date(startDate);
      end.setDate(end.getDate() + totalDays);
      if (!isNaN(d.getTime()) && d >= startDate && d < end) dateStr = rawDate;
    }
    if (!dateStr) {
      const d = new Date(startDate);
      d.setDate(startDate.getDate() + Math.floor((i * totalDays) / totalPosts));
      dateStr = d.toISOString().split('T')[0];
    }
    const tipo = ['texto', 'imagen', 'video', 'carrusel'].includes(p.tipo) ? p.tipo : 'texto';
    return {
      date: dateStr,
      fecha_posteo: dateStr,
      platforms: data.platforms,
      plataforma: data.platforms.includes(p.plataforma) ? p.plataforma : data.platforms[0],
      titulo: p.titulo || `Publicación ${i + 1} - ${businessName}`,
      descripcion: p.descripcion || '',
      hashtag: p.hashtag || '',
      hora_sugerida: p.hora_sugerida || '10:00',
      tipo,
      // Capa A1: por qué existe el post y a qué competidor responde (null si
      // a ninguno). Vive en plan_data; la tabla posts no tiene estas columnas.
      angle: typeof p.angle === 'string' ? p.angle : '',
      competitor_ref: typeof p.competitor_ref === 'string' ? p.competitor_ref : null,
    };
  });

  return {
    plan: {
      name: data.name,
      duration_weeks: data.duration_weeks,
      total_posts: posts.length,
      posts_per_week: data.posts_per_week,
      platforms: data.platforms,
      campaign: campaign
        ? {
            id: campaign.id || null,
            name: campaign.name || null,
            objective: campaign.objective || null,
            budget: campaign.budget ?? null,
            starts_at: campaign.starts_at || null,
            ends_at: campaign.ends_at || null,
            cycle: campaign.cycle || null,
          }
        : null,
      posts,
    },
    suggestions: Array.isArray(result.suggestions) && result.suggestions.length > 0
      ? result.suggestions
      : [
          'Mantén consistencia en los horarios de publicación',
          'Interactúa con tus seguidores en las primeras 2 horas',
          'Usa emojis para incrementar el engagement en Instagram',
        ],
  };
}

// Generar prompt de imagen (siempre local)
function generateImagePrompt(data: any, config: any) {
  const provider = config.provider || 'openrouter';
  const model = config.model || 'google/gemma-4-31b-it:free';
  
  // Prompt genérico que puede usarse con cualquier proveedor
  return `Prompt creativo para: ${data.prompt} • Proveedor: ${provider} • Modelo: ${model}`;
}


// Normaliza el objetivo del formulario al enum del CHECK de business_profiles.
// Si no es reconocible, null (para no romper el CHECK).
function normalizeObjetivoPrincipal(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const v = value.trim().toLowerCase();
  if (['trafico_a_funnel', 'aumentar_presencia_de_marca', 'leads', 'ventas'].includes(v)) return v;
  if (v.includes('funnel') || v.includes('tráfic') || v.includes('trafic')) return 'trafico_a_funnel';
  if (v.includes('marca') || v.includes('presencia') || v.includes('visibilidad')) return 'aumentar_presencia_de_marca';
  if (v.includes('lead')) return 'leads';
  if (v.includes('venta')) return 'ventas';
  return null;
}

function toTextArray(value: unknown): string[] {
  if (Array.isArray(value)) return value.map((v) => String(v).trim()).filter(Boolean);
  if (typeof value === 'string') return value.split(',').map((s) => s.trim()).filter(Boolean);
  return [];
}

// Endpoint principal
export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: 'No autenticado.' }, { status: 401 });
  }

  const { action, ...payload } = await request.json();
  const supabase = getSupabaseAdmin();

  // Obtener configuración del proveedor de IA
  const config = await getProviderConfig();

  // Obtener client_id del usuario
  const { data: userData } = await supabase
    .from('users')
    .select('client_id, role')
    .eq('id', user.id)
    .single();

  // Sin ambiente activo no se adivina: antes root caía en el primer cliente
  // por created_at y el análisis/plan podía mezclarse entre clientes.
  let clientId: string | null = userData?.client_id || null;

  // El payload puede indicar el ambiente activo (p. ej. el formulario de perfil);
  // se respeta solo si el usuario tiene acceso a ese cliente.
  const requestedClientId =
    typeof (payload as any)?.client_id === 'string' ? (payload as any).client_id : null;
  if (requestedClientId && requestedClientId !== clientId) {
    if (!canAccessClient(user, requestedClientId)) {
      return NextResponse.json({ error: 'No tienes acceso a ese cliente.' }, { status: 403 });
    }
    clientId = requestedClientId;
  }

  // Para acciones que no requieren guardado, permitir sin client_id
  const actionsWithoutClientId = ['generate_image_prompt'];
  const requiresClientId = !actionsWithoutClientId.includes(action);

  if (!clientId && requiresClientId) {
    return NextResponse.json({
      error: 'No hay un cliente/ambiente activo seleccionado. Selecciona un ambiente antes de continuar.'
    }, { status: 400 });
  }

  try {
    switch (action) {
      case 'analyze_business': {
        let {
          business_name,
          category,
          description,
          target_audience,
          competitors,
          brand_colors,
          tone
        } = payload as {
          business_name?: string;
          category?: string;
          description?: string;
          target_audience?: string;
          competitors?: string[] | string;
          brand_colors?: string[] | string;
          tone?: string;
        };
        // Capa A1: mini-fichas de competencia del formulario (nombre/@ o URL,
        // redes y qué hace bien). Si vienen fichas y no viene lista de
        // nombres, los nombres se derivan de las fichas.
        const competitorProfiles = Array.isArray((payload as any).competitor_profiles)
          ? (payload as any).competitor_profiles.filter(
              (p: any) => p && (p.name || p.handle)
            )
          : [];

        // Completar con el perfil guardado del cliente: "Analizar negocio"
        // debe usar los datos que ya se tienen, aunque el diálogo no los mande.
        const ctx = await loadBusinessContext(supabase, clientId);
        const savedProfile = ctx.profile;
        business_name =
          (typeof business_name === 'string' && business_name.trim()
            ? business_name.trim()
            : ctx.businessName) || undefined;
        category = category || savedProfile?.sector || undefined;
        description = description || savedProfile?.propuesta_de_valor || undefined;
        target_audience = target_audience || savedProfile?.publico_objetivo || undefined;
        const competitorList = toTextArray(competitors);
        competitors =
          competitorList.length > 0
            ? competitorList
            : competitorProfiles.length > 0
              ? competitorProfiles.map((p: any) => p.name || p.handle).filter(Boolean)
              : savedProfile?.competidores || [];
        brand_colors = toTextArray(brand_colors);
        tone = tone || savedProfile?.tono_marca || 'Profesional';

        if (!business_name) {
          return NextResponse.json(
            { error: 'Primero guarda el perfil de la empresa en la pestaña Perfil: falta el nombre del negocio.' },
            { status: 400 }
          );
        }

        let analysis;
        try {
          analysis = await analyzeBusiness({
            business_name,
            category,
            description,
            target_audience,
            competitors,
            competitor_profiles: competitorProfiles,
            brand_colors,
            tone
          }, config);
        } catch (error: any) {
          const status = error instanceof AIError ? error.status : 503;
          return NextResponse.json(
            { error: error?.message || 'No se pudo generar el análisis con IA.' },
            { status }
          );
        }

        const { data: saved, error: analysisInsertError } = await supabase
          .from('business_analyses')
          .insert({
            client_id: clientId,
            business_name,
            category,
            description,
            target_audience,
            competitors,
            brand_colors,
            tone,
            // Las mini-fichas tal como las escribió el usuario viajan dentro
            // de analysis_data (jsonb, sin migración) para que al recargar
            // el diálogo las restaure completas, no solo el nombre.
            analysis_data: { ...analysis, competitor_profiles: competitorProfiles }
          })
          .select()
          .single();
        if (analysisInsertError || !saved) {
          return NextResponse.json(
            { error: `No se pudo guardar el análisis: ${analysisInsertError?.message || 'error desconocido'}` },
            { status: 500 }
          );
        }

        return NextResponse.json({ analysis: saved }, { status: 201 });
      }

      case 'generate_content_plan': {
        const {
          name,
          duration_weeks,
          platforms,
          posts_per_week,
          business_name,
          category,
          description,
          target_audience,
          competitors,
          brand_colors,
          tone
        } = payload as {
          name: string;
          duration_weeks: number;
          platforms: SocialProvider[];
          posts_per_week: number;
          business_name?: string;
          category?: string;
          description?: string;
          target_audience?: string;
          competitors?: string[] | string;
          brand_colors?: string[] | string;
          tone?: string;
        };

        if (!name || !platforms || !duration_weeks) {
          return NextResponse.json({
            error: 'name, duration_weeks y platforms son requeridos.'
          }, { status: 400 });
        }

        // El plan se genera con IA desde el perfil guardado y el análisis
        // más reciente del cliente (no con la plantilla local).
        const planCtx = await loadBusinessContext(supabase, clientId);

        // Paso 5: la campaña vigente creada desde Campañas (sin ID externo
        // de Meta) alimenta el plan con objetivo, presupuesto y fechas.
        // Si el payload trae campaign_id, se usa esa campaña del cliente.
        let campaignContext: any = null;
        if (clientId) {
          const requestedCampaignId =
            typeof (payload as any)?.campaign_id === 'string'
              ? (payload as any).campaign_id
              : null;
          let campaignQuery = supabase
            .from('campaigns')
            .select('*')
            .eq('client_id', clientId);
          campaignQuery = requestedCampaignId
            ? campaignQuery.eq('id', requestedCampaignId)
            : campaignQuery.is('external_campaign_id', null);
          const { data: campaignRows } = await campaignQuery
            .order('created_at', { ascending: false })
            .limit(5);
          const today = new Date();
          today.setHours(0, 0, 0, 0);
          const vigente = (campaignRows || []).find((row: any) => {
            if (!row?.ends_at) return true;
            const end = new Date(row.ends_at);
            return !isNaN(end.getTime()) && end >= today;
          });
          if (vigente) {
            campaignContext = {
              id: vigente.id,
              name: vigente.name,
              objective: vigente.objective,
              budget: vigente.budget,
              starts_at: vigente.starts_at,
              ends_at: vigente.ends_at,
              cycle: vigente.metadata?.cycle || null,
            };
          }
        }
        const planSaved = planCtx.profile;
        let planData;
        try {
          planData = await generateContentPlan(
            {
              ...payload,
              business_name: business_name || planCtx.businessName,
              category: category || planSaved?.sector,
              description: description || planSaved?.propuesta_de_valor,
              target_audience: target_audience || planSaved?.publico_objetivo,
              competitors: toTextArray(competitors).length > 0
                ? toTextArray(competitors)
                : planSaved?.competidores || [],
              brand_colors: toTextArray(brand_colors),
              tone: tone || planSaved?.tono_marca || 'Profesional',
              campaign: campaignContext,
            },
            config,
            { analysis: planCtx.latestAnalysis, profile: planSaved }
          );
        } catch (error: any) {
          const status = error instanceof AIError ? error.status : 503;
          return NextResponse.json(
            { error: error?.message || 'No se pudo generar el plan con IA.' },
            { status }
          );
        }

        const { data: saved, error: planInsertError } = await supabase
          .from('content_plans')
          .insert({
            client_id: clientId,
            name,
            duration_weeks,
            platforms,
            posts_per_week,
            plan_data: planData
          })
          .select()
          .single();
        if (planInsertError || !saved) {
          return NextResponse.json(
            { error: `No se pudo guardar el plan: ${planInsertError?.message || 'error desconocido'}` },
            { status: 500 }
          );
        }

        return NextResponse.json({ plan: saved }, { status: 201 });
      }

      case 'generate_image_prompt': {
        const { prompt, plan_id } = payload as {
          prompt: string;
          plan_id?: string;
        };
        
        if (!prompt) {
          return NextResponse.json({ error: 'prompt es requerido.' }, { status: 400 });
        }

        // Usar el modelo y proveedor configurados
        const promptPrompt = generateImagePrompt({ prompt }, config);

        return NextResponse.json({ 
          prompt: promptPrompt,
          model: config.model,
          provider: config.provider
        }, { status: 200 });
      }

      case 'save_business_profile': {
        const {
          business_name,
          category,
          description,
          target_audience,
          competitors,
          tone,
          main_objectives,
          unique_value_proposition,
          geographic_location,
          brand_colors,
          social_platforms,
          years_in_activity,
          yearly_revenue,
          number_employees,
        } = payload as {
          business_name?: string;
          category?: string;
          description?: string;
          target_audience?: string;
          competitors?: string | string[];
          tone?: string;
          main_objectives?: string;
          unique_value_proposition?: string;
          geographic_location?: string;
          brand_colors?: string | string[];
          social_platforms?: string | string[];
          years_in_activity?: number | string;
          yearly_revenue?: string;
          number_employees?: number | string;
        };

        if (!business_name || !String(business_name).trim()) {
          return NextResponse.json({ error: 'business_name es requerido.' }, { status: 400 });
        }

        const propuesta =
          (unique_value_proposition && String(unique_value_proposition).trim()) ||
          (description && String(description).trim()) ||
          null;

        // Fusionar con el perfil activo: guardar desde el Agente IA no debe
        // pisar la ficha del cliente (nicho, ubicación, etc.) ni viceversa.
        const { data: currentProfile } = await supabase
          .from('business_profiles')
          .select('*')
          .eq('client_id', clientId)
          .eq('activo', true)
          .order('creado_at', { ascending: false })
          .limit(1)
          .maybeSingle();

        // Desactivar el perfil activo anterior del cliente (solo 1 activo a la vez)
        const { error: deactivateError } = await supabase
          .from('business_profiles')
          .update({ activo: false })
          .eq('client_id', clientId)
          .eq('activo', true);
        if (deactivateError) {
          return NextResponse.json(
            { error: `No se pudo guardar el perfil: ${deactivateError.message}` },
            { status: 500 }
          );
        }

        const mergedProfile: Record<string, any> = currentProfile
          ? { ...currentProfile }
          : {};
        delete mergedProfile.id;
        delete mergedProfile.creado_at;
        delete mergedProfile.actualizado_at;
        delete mergedProfile.creado_por;
        delete mergedProfile.actualizado_por;
        const competitorArray = toTextArray(competitors);
        const toIntOrNull = (value: unknown): number | null => {
          const n = parseInt(String(value ?? ''), 10);
          return Number.isFinite(n) ? n : null;
        };
        const profileRow: Record<string, any> = {
            ...mergedProfile,
            client_id: clientId,
            sector: category || mergedProfile.sector || null,
            propuesta_de_valor: propuesta || mergedProfile.propuesta_de_valor || null,
            publico_objetivo: target_audience || mergedProfile.publico_objetivo || null,
            ubicacion: geographic_location || mergedProfile.ubicacion || null,
            tono_marca: tone || mergedProfile.tono_marca || 'profesional',
            competidores:
              competitorArray.length > 0
                ? competitorArray
                : mergedProfile.competidores || [],
            objetivo_principal:
              normalizeObjetivoPrincipal(main_objectives) ||
              mergedProfile.objetivo_principal ||
              null,
            version: (currentProfile?.version || 0) + 1,
            activo: true,
            // Fase 2: campos que antes no se persistían. Si el SQL aún no
            // se pega en Supabase, el insert se reintenta sin ellos.
            brand_colors: toTextArray(brand_colors),
            social_platforms: toTextArray(social_platforms),
            years_in_activity: toIntOrNull(years_in_activity),
            yearly_revenue: yearly_revenue?.trim() ? yearly_revenue.trim() : null,
            number_employees: toIntOrNull(number_employees),
        };
        let { data: saved, error: insertError } = await supabase
          .from('business_profiles')
          .insert(profileRow)
          .select()
          .single();
        if (insertError && isMissingSchemaError(insertError)) {
          const fallback = { ...profileRow };
          delete fallback.brand_colors;
          delete fallback.social_platforms;
          delete fallback.years_in_activity;
          delete fallback.yearly_revenue;
          delete fallback.number_employees;
          const retry = await supabase
            .from('business_profiles')
            .insert(fallback)
            .select()
            .single();
          saved = retry.data;
          insertError = retry.error;
        }
        if (insertError) {
          return NextResponse.json(
            { error: `No se pudo guardar el perfil: ${insertError.message}` },
            { status: 500 }
          );
        }

        // El nombre del negocio vive en clients.name (business_profiles no tiene columna de nombre)
        const { data: clientRow } = await supabase
          .from('clients')
          .select('name')
          .eq('id', clientId)
          .single();
        if (clientRow && clientRow.name !== business_name) {
          await supabase.from('clients').update({ name: business_name }).eq('id', clientId);
        }

        if (clientId && category) {
          await saveClientNichoColumns(clientId, category).catch(() => false);
        }
        return NextResponse.json({ profile: saved }, { status: 201 });
      }

      case 'generate_message_proposal': {
        const { channel, intention: intentionKey, instruction } = payload as {
          channel?: string;
          intention?: string;
          instruction?: string;
        };
        if (channel !== 'whatsapp' && channel !== 'mail') {
          return NextResponse.json(
            { error: 'channel debe ser whatsapp o mail.' },
            { status: 400 }
          );
        }
        const intention = intentionByKey(intentionKey);
        if (!intention) {
          return NextResponse.json(
            { error: 'Intención no válida.' },
            { status: 400 }
          );
        }
        if (!intention.channels.includes(channel)) {
          return NextResponse.json(
            { error: `La intención "${intention.label}" no aplica para ${channel === 'mail' ? 'correo' : 'WhatsApp'}.` },
            { status: 400 }
          );
        }

        const ctx = await loadBusinessContext(supabase, clientId);
        const profile = ctx.profile;
        const businessName = ctx.businessName || 'el negocio';
        const nicho = profile?.sector || 'sin nicho definido';
        const extraInstruction =
          typeof instruction === 'string' ? instruction.trim().slice(0, 1000) : '';

        const channelRules =
          channel === 'whatsapp'
            ? `Canal: WhatsApp. Cada variante es UN mensaje corto (máximo ~600 caracteres), sin asunto, listo para pegar. Conserva las variables {negocio} (destinatario), {cliente} (nombre del negocio que escribe) y {nicho} tal cual donde apliquen; no las sustituyas por datos inventados. Devuelve JSON: {"variants":[{"mensaje":"..."},{"mensaje":"..."},{"mensaje":"..."}]}`
            : `Canal: correo. Cada variante trae asunto y HTML simple compatible con un editor de campañas (párrafos <p>, negritas <strong>, enlaces <a href="#"> solo si aplica; sin scripts, sin estilos externos, sin pie de baja porque el envío lo agrega). Conserva las variables {{nombre}}, {{empresa}} y {{giro}} tal cual donde apliquen; no las sustituyas por datos inventados. Devuelve JSON: {"variants":[{"asunto":"...","html":"..."},{"asunto":"...","html":"..."},{"asunto":"...","html":"..."}]}`;

        const prompt = `Eres un copywriter para negocios locales. Propón 3 variantes DISTINTAS de mensaje según la intención, en español de México, en voz del negocio (primera persona plural), listas para que el usuario las revise y edite. Nada se envía automáticamente.

Negocio que escribe: ${businessName}
Nicho / ramo: ${nicho}
Propuesta de valor: ${profile?.propuesta_de_valor || 'no definida'}
Público objetivo: ${profile?.publico_objetivo || 'no definido'}
Tono de marca: ${profile?.tono_marca || 'profesional'}
Ubicación: ${profile?.ubicacion || 'no definida'}
Servicios principales: ${Array.isArray(profile?.servicios_principales) ? profile.servicios_principales.join(', ') : 'no definidos'}

Intención: ${intention.label}
Objetivo: ${intention.objective}
Guía de tono: ${intention.toneGuide}
Llamado a la acción típico: ${intention.cta}
${extraInstruction ? `Instrucción adicional del usuario: ${extraInstruction}` : ''}

Reglas: no inventes precios, descuentos, fechas, promesas ni datos que no estén arriba; si falta un dato, deja un hueco entre corchetes como [fecha] o [precio]. ${channelRules}
Responde SOLO con el JSON, sin texto alrededor.`;

        let result: any;
        try {
          result = await callChatJSON(config, [
            { role: 'system', content: 'Respondes solo JSON válido en español.' },
            { role: 'user', content: prompt },
          ]);
        } catch (error: any) {
          const status = error instanceof AIError ? error.status : 503;
          return NextResponse.json(
            { error: error?.message || 'No se pudo generar la propuesta con IA.' },
            { status }
          );
        }

        const rawVariants = Array.isArray(result?.variants) ? result.variants : [];
        const variants = rawVariants
          .filter((v: any) => v && typeof v === 'object')
          .map((v: any) =>
            channel === 'whatsapp'
              ? { mensaje: String(v.mensaje || '').trim() }
              : {
                  asunto: String(v.asunto || '').trim(),
                  html: String(v.html || '').trim(),
                }
          )
          .filter((v: any) =>
            channel === 'whatsapp' ? Boolean(v.mensaje) : Boolean(v.asunto && v.html)
          )
          .slice(0, 3);

        if (variants.length === 0) {
          return NextResponse.json(
            { error: 'La IA no devolvió variantes válidas. Inténtalo de nuevo.' },
            { status: 503 }
          );
        }

        return NextResponse.json(
          { variants, channel, intention: intention.key, nicho },
          { status: 200 }
        );
      }

      case 'get_business_profile': {
        const { data: profile } = await supabase
          .from('business_profiles')
          .select('*')
          .eq('client_id', clientId)
          .eq('activo', true)
          .order('creado_at', { ascending: false })
          .limit(1)
          .maybeSingle();

        const { data: clientRow } = await supabase
          .from('clients')
          .select('name')
          .eq('id', clientId)
          .single();

        return NextResponse.json(
          { profile: profile || null, business_name: clientRow?.name || null },
          { status: 200 }
        );
      }

      case 'get_analyses': {
        const { data } = await supabase
          .from('business_analyses')
          .select('*')
          .eq('client_id', clientId)
          .order('created_at', { ascending: false });

        return NextResponse.json({ analyses: data }, { status: 200 });
      }

      case 'get_plans': {
        const { data } = await supabase
          .from('content_plans')
          .select('*')
          .eq('client_id', clientId)
          .order('created_at', { ascending: false });

        return NextResponse.json({ plans: data }, { status: 200 });
      }

      case 'get_generated_images': {
        const { data } = await supabase
          .from('generated_images')
          .select('*')
          .eq('client_id', clientId)
          .order('created_at', { ascending: false });

        return NextResponse.json({ images: data }, { status: 200 });
      }

      case 'save_to_calendar': {
        const { plan, posts } = payload as { plan: any; posts: any[] };

        if (!plan || !posts?.length) {
          return NextResponse.json({ error: 'plan y posts son requeridos.' }, { status: 400 });
        }

        const savedPosts: any[] = [];
        const savedIndexes: number[] = [];
        const duplicateIndexes: number[] = [];
        const errors: Array<{ index: number; titulo: string; error: string }> = [];
        let skipped = 0;

        for (let index = 0; index < posts.length; index++) {
          const post = posts[index];
          // Capa C (aprobación): solo se guardan las propuestas aprobadas en
          // el diálogo. Un post con approved:false no se inserta: se queda
          // como borrador en el plan y no cuenta como error. Sin la marca
          // approved (llamadas antiguas) se trata como aprobado.
          if (post.approved === false) {
            skipped += 1;
            continue;
          }
          // La fecha puede venir como fecha_posteo (la genera el plan) o date.
          // Antes, si faltaba fecha_posteo, se usaba una fecha aleatoria dentro
          // de 7 días; ahora se usa mañana como fecha predecible.
          const postDate = post.fecha_posteo || post.date || new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().split('T')[0];
          const postTime = post.hora_sugerida || '10:00';
          const scheduledAt = `${postDate}T${postTime}:00`;
          // La tabla posts no tiene columna hashtag: el hashtag del plan se
          // anexa al copy al guardar, para que no se pierda (antes se
          // descartaba en silencio). Si ya va dentro del copy, no se duplica.
          const rawHashtag = Array.isArray(post.hashtag) ? post.hashtag.join(' ') : String(post.hashtag || '');
          const hashtagText = rawHashtag.split(/\s+/).map((t: string) => t.trim()).filter(Boolean)
            .map((t: string) => (t.startsWith('#') ? t : `#${t}`)).join(' ');
          const baseCopy = String(post.descripcion || '').trim();
          const descripcionFinal = !hashtagText || baseCopy.includes(hashtagText)
            ? (post.descripcion ?? null)
            : (baseCopy ? `${baseCopy}\n\n${hashtagText}` : hashtagText);

          // Anti-duplicados: guardar dos veces el mismo plan no debe crear
          // dos borradores idénticos. Si ya existe un post de este cliente
          // con el mismo título, copy y fecha/hora, se omite y se reporta
          // como duplicado en vez de insertarlo de nuevo.
          const { data: duplicateCandidates, error: duplicateError } = await supabase
            .from('posts')
            .select('id, descripcion')
            .eq('client_id', clientId)
            .eq('titulo', post.titulo)
            .eq('scheduled_at', scheduledAt)
            .limit(20);
          const existingPost = (duplicateCandidates || []).find(
            (candidate: any) => (candidate.descripcion ?? null) === descripcionFinal
          );
          if (duplicateError) {
            errors.push({
              index,
              titulo: post.titulo || `Publicación ${index + 1}`,
              error: `No se pudo verificar duplicados: ${duplicateError.message}`,
            });
            continue;
          }
          if (existingPost) {
            duplicateIndexes.push(index);
            continue;
          }

          const { data: savedPost, error: insertError } = await supabase
            .from('posts')
            .insert({
              client_id: clientId,
              titulo: post.titulo,
              descripcion: descripcionFinal,
              imagen_url: post.imagen_url || null,
              plataformas: plan.platforms || ['instagram'],
              scheduled_at: scheduledAt,
              // Las propuestas llegan como BORRADOR: nada se programa sin
              // aprobación explícita. Pasan a 'queued' solo con "Aprobar y
              // programar" en el calendario (PATCH /api/posts/[id]); el cron
              // solo publica los 'queued', así que un borrador nunca se
              // publica solo.
              status: 'draft',
              external_post_ids: {},
              attempts: 0
            })
            .select()
            .single();

          if (insertError || !savedPost) {
            errors.push({
              index,
              titulo: post.titulo || `Publicación ${index + 1}`,
              error: insertError?.message || 'No se pudo guardar la publicación.',
            });
            continue;
          }
          savedPosts.push(savedPost);
          savedIndexes.push(index);
        }

        if (savedPosts.length === 0 && duplicateIndexes.length > 0 && errors.length === 0) {
          return NextResponse.json({
            saved: 0,
            total: posts.length,
            skipped,
            duplicates: duplicateIndexes.length,
            savedIndexes,
            duplicateIndexes,
            posts: [],
            errors,
          }, { status: 200 });
        }

        if (savedPosts.length === 0) {
          return NextResponse.json({
            error:
              skipped > 0 && errors.length === 0
                ? 'Ninguna publicación aprobada para guardar en el calendario.'
                : 'No se pudo guardar ninguna publicación en el calendario.',
            errors,
            skipped,
            duplicates: duplicateIndexes.length,
            savedIndexes,
            duplicateIndexes,
          }, { status: skipped > 0 && errors.length === 0 ? 400 : 500 });
        }

        return NextResponse.json({ saved: savedPosts.length, total: posts.length, skipped, duplicates: duplicateIndexes.length, savedIndexes, duplicateIndexes, posts: savedPosts, errors }, { status: 201 });
      }

      default:
        return NextResponse.json({ 
          error: 'Acción no válida. Usa: analyze_business, generate_content_plan, generate_image_prompt, get_analyses, get_plans, get_generated_images, save_business_profile, get_business_profile, generate_message_proposal' 
        }, { status: 400 });
    }
  } catch (error: any) {
    console.error('[ai-agent] error:', error);
    return NextResponse.json({ error: error.message || 'Error interno.' }, { status: 500 });
  }
}

// Endpoint GET para compatibilidad
export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: 'No autenticado.' }, { status: 401 });
  }

  const action = request.nextUrl.searchParams.get('action');
  const clientIdParam = request.nextUrl.searchParams.get('client_id');

  // Si hay acción específica, pasarla como payload POST, con el ambiente
  // activo si viene (antes se perdía y caía en el cliente por defecto).
  if (action) {
    const body = JSON.stringify(
      clientIdParam ? { action, client_id: clientIdParam } : { action }
    );
    const fakeRequest: NextRequest = {
      nextUrl: new URL('http://localhost'),
      headers: { 'content-type': 'application/json' },
      text: () => Promise.resolve(body),
    } as any;
    return POST(fakeRequest);
  }

  return NextResponse.json({ error: 'Usa POST con acción parámetro' }, { status: 400 });
}
