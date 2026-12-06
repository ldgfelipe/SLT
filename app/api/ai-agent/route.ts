import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/app/actions/auth';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { canAccessClient } from '@/lib/growth/access';
import type { SocialProvider } from '@/types/database';
import { getSettings } from '@/lib/app/settings';

// Modelos :free verificados hoy (2026-12-06) en el catálogo oficial de
// OpenRouter (https://openrouter.ai/api/v1/models): precio $0, endpoint
// /chat/completions y response_format (JSON). El catálogo rota cada pocas
// semanas: si un modelo deja de existir, su llamada devuelve 404 y se pasa
// al siguiente de la lista. Excluidos a propósito:
// - nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free (no soporta
//   response_format, así que rechazaría el pedido de JSON).
// - scaledown/toolcall:free (solo tool calls, no devuelve texto).
// - ~recursive/flint-latest:free (alias de recursive/flint-v1.1:free).
const FREE_MODEL_ROTATION: string[] = [
  'google/gemma-4-31b-it:free',
  'google/gemma-4-26b-a4b-it:free',
  'baidu/ernie-5.5-flash-preview:free',
  'nvidia/nemotron-3.5-lightning:free',
  'nvidia/nemotron-3-ultra-550b-a55b:free',
  'particle-ai/particle-1:free',
  'recursive/flint-v1.1:free',
  'liquid/lfm-3-1.7b:free',
  'openrouter/free',
];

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
  ]).catch(() => ({} as Record<string, string | null>));

  const requested = settings.ia_provider || 'openrouter';
  const provider = (PROVIDERS_CONFIG as Record<string, any>)[requested]
    ? requested
    : 'openrouter';
  const providerConfig =
    (PROVIDERS_CONFIG as Record<string, any>)[provider] ||
    PROVIDERS_CONFIG.openrouter;

  return {
    provider,
    apiKey: settings.ia_api_key || '',
    model: settings.ia_model || providerConfig.defaultModel,
    temperature: parseFloat(settings.ia_temperature || '0.7') || 0.7,
    maxTokens: parseInt(settings.ia_max_tokens || '4000') || 4000,
    timeout: parseInt(settings.ia_timeout || '60') || 60,
    config: providerConfig,
  };
}

// Error de IA con mensaje claro para el usuario y código HTTP.
class AIError extends Error {
  status: number;
  constructor(message: string, status = 503) {
    super(message);
    this.status = status;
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

// Una llamada de chat al proveedor configurado, con respuesta JSON.
// Con OpenRouter rota por los modelos gratis verificados
// (FREE_MODEL_ROTATION): si IA_MODEL tiene un modelo concreto, se prueba
// primero y luego el resto de la lista; si está vacío o es "auto", se usa
// la lista tal cual. Ante 429/404/5xx, JSON inválido o timeout de un modelo,
// se pasa al siguiente sin devolver error todavía; solo si todos fallan se
// devuelve un AIError claro. El 429 del límite DIARIO de la cuenta se
// detecta por el cuerpo del error (isDailyFreeLimit) o por los headers
// X-RateLimit, y corta la rotación de inmediato, porque ningún modelo
// gratis responderá hasta las 00:00 UTC.
// NOTA: OpenRouter también acepta un campo `models` con fallbacks en el
// body, pero no se usa aquí a propósito: con él los errores por modelo
// quedan ocultos dentro de una sola respuesta y no se podría detectar el
// límite diario ni registrar qué modelo falló y con qué status.
async function callChatJSON(config: any, messages: any[]): Promise<any> {
  if (!config.apiKey) {
    throw new AIError(
      'Falta configurar la llave de OpenRouter. Créala en https://openrouter.ai/keys y guárdala en Configuración → Asistente de IA (IA_API_KEY).',
      503
    );
  }
  const baseUrl =
    config.config?.baseUrl || PROVIDERS_CONFIG.openrouter.baseUrl;
  const isOpenRouter = config.provider === 'openrouter';

  let models: string[];
  if (isOpenRouter) {
    const configured =
      typeof config.model === 'string' ? config.model.trim() : '';
    const ordered =
      configured && configured !== 'auto'
        ? [configured, ...FREE_MODEL_ROTATION]
        : [...FREE_MODEL_ROTATION];
    models = [...new Set(ordered)];
  } else {
    models = [config.model];
    const fallback = config.config?.fallbackModel;
    if (fallback && fallback !== config.model) models.push(fallback);
  }

  let lastError: any = null;
  let sawRateLimit = false;

  for (const model of models) {
    try {
      const response = await fetch(baseUrl, {
        method: 'POST',
        headers: {
          [config.config?.apiHeader || 'Authorization']: `${config.config?.apiValue || 'Bearer '}${config.apiKey}`,
          'Content-Type': 'application/json',
          'X-Title': 'SLT',
        },
        body: JSON.stringify({
          model,
          messages,
          temperature: config.temperature ?? 0.7,
          max_tokens: config.maxTokens ?? 4000,
          ...(isOpenRouter
            ? { response_format: { type: 'json_object' } }
            : {}),
        }),
        signal: AbortSignal.timeout((config.timeout || 60) * 1000),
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
            'La llave de OpenRouter no es válida o caducó. Revisa IA_API_KEY en Configuración → Asistente de IA.',
            401
          );
        }
        if (response.status === 402) {
          throw new AIError(
            'OpenRouter requiere créditos para este modelo o la cuenta tiene saldo negativo. Usa un modelo :free y revisa el saldo en openrouter.ai.',
            402
          );
        }
        if (response.status === 429) {
          sawRateLimit = true;
          const resetMs = Number(
            response.headers.get('x-ratelimit-reset') || 0
          );
          const remaining = response.headers.get('x-ratelimit-remaining');
          // Límite diario: el reset está a más de 5 minutos (el límite por
          // minuto se resetea en ~60 s). El cuerpo del error también lo marca.
          const dailyByHeaders =
            remaining === '0' && resetMs > Date.now() + 5 * 60 * 1000;
          if (isDailyFreeLimit(errorBody ?? text) || dailyByHeaders) {
            throw new AIError(
              'Se agotó el límite diario gratis de OpenRouter (50 peticiones por día en la cuenta). Ningún modelo gratis responderá hasta las 00:00 UTC. Una compra única de $10 en OpenRouter lo sube a 1.000 peticiones por día.',
              429
            );
          }
          console.warn(
            `[ai-agent] ${model} devolvió 429 (límite por modelo/proveedor); rotando al siguiente modelo gratis.`
          );
          lastError = new AIError(
            `El modelo ${model} devolvió límite de peticiones (429).`,
            429
          );
          continue;
        }
        if (response.status === 404 || response.status === 400) {
          console.warn(
            `[ai-agent] ${model} no disponible (${response.status}): ${String(errMessage).slice(0, 160)}; rotando al siguiente modelo gratis.`
          );
          lastError = new AIError(
            `El modelo ${model} no está disponible (${response.status}).`,
            503
          );
          continue;
        }
        console.warn(
          `[ai-agent] ${model} falló con ${response.status}; rotando al siguiente modelo gratis.`
        );
        lastError = new AIError(
          `OpenRouter respondió ${response.status}: ${String(errMessage).slice(0, 200)}`,
          503
        );
        continue;
      }

      const result = await response.json();
      const content = result.choices?.[0]?.message?.content;
      if (!content) {
        console.warn(
          `[ai-agent] ${model} no devolvió contenido; rotando al siguiente modelo gratis.`
        );
        lastError = new AIError('La IA no devolvió contenido.', 503);
        continue;
      }
      console.log(
        `[ai-agent] OpenRouter respondió con el modelo ${result.model || model}.`
      );
      return parseJsonContent(
        typeof content === 'string' ? content : JSON.stringify(content)
      );
    } catch (error: any) {
      if (error instanceof AIError) {
        // 401/429/402 no mejoran con otro modelo: se reportan ya. El 429
        // aquí solo llega si es el límite diario (los demás 429 se
        // convierten en lastError y rotan con `continue` de arriba).
        if (error.status === 401 || error.status === 429 || error.status === 402) throw error;
        lastError = error;
        continue;
      }
      if (error?.name === 'TimeoutError' || error?.name === 'AbortError') {
        console.warn(
          `[ai-agent] ${model} tardó demasiado en responder; rotando al siguiente modelo gratis.`
        );
        lastError = new AIError(
          'La IA tardó demasiado en responder. Intenta de nuevo.',
          504
        );
        continue;
      }
      console.warn(
        `[ai-agent] Error de red con ${model}: ${error?.message || error}; rotando al siguiente modelo gratis.`
      );
      lastError = error;
      continue;
    }
  }

  if (sawRateLimit) {
    throw new AIError(
      'Todos los modelos gratis de OpenRouter devolvieron límite de peticiones (429). Espera unos minutos y vuelve a intentar; si el mensaje persiste, el límite diario de la cuenta (50 peticiones por día) puede estar agotado: se reinicia a las 00:00 UTC, y una compra única de $10 en OpenRouter lo sube a 1.000 peticiones por día.',
      429
    );
  }
  throw lastError || new AIError('No se pudo contactar con la IA.', 503);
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

// Análisis de negocio con IA real (OpenRouter). Si la IA falla, lanza AIError
// con un mensaje claro: nunca se devuelve una plantilla silenciosa.
async function analyzeBusiness(data: any, config: any): Promise<any> {
  const analysis = await callChatJSON(config, [
    {
      role: 'system',
      content:
        'Eres un experto en marketing y análisis de negocios. Respondes siempre con un objeto JSON válido, sin texto fuera del JSON, en español.',
    },
    {
      role: 'user',
      content: `Analiza el siguiente negocio y devuelve un JSON con: category, target_audience, competitors (array), brand_colors (array de hex), tone, key_messages (array de 3 mensajes clave específicos de este negocio, no genéricos), insights (array de 3 recomendaciones concretas y específicas para este negocio).

Nombre: ${data.business_name}
Categoría: ${data.category || 'General'}
Descripción: ${data.description || ''}
Audiencia objetivo: ${data.target_audience || 'General'}
Competidores: ${(data.competitors || []).join(', ') || 'Ninguno'}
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
  const totalDays = (data.duration_weeks || 1) * 7;
  const startDate = new Date();
  startDate.setDate(startDate.getDate() + 1); // el plan empieza mañana
  const businessName = data.business_name || 'Negocio';
  const analysisData = context.analysis?.analysis_data || context.analysis || null;

  const result = await callChatJSON(config, [
    {
      role: 'system',
      content:
        'Eres un estratega de contenido para redes sociales. Respondes siempre con un objeto JSON válido, sin texto fuera del JSON, en español.',
    },
    {
      role: 'user',
      content: `Genera un plan de contenido para este negocio. Devuelve un JSON con: posts (array de ${totalPosts} publicaciones) y suggestions (array de 3 consejos). Cada post debe tener: titulo, descripcion (copy listo para publicar, específico del negocio, en el tono indicado), hashtag, hora_sugerida (HH:MM), tipo (texto, imagen, video o carrusel) y plataforma (una de: ${data.platforms.join(', ')}). Reparte los posts a lo largo de ${data.duration_weeks} semana(s), ${data.posts_per_week} por semana. No incluyas fechas: las asigna el sistema.

Negocio: ${businessName}
Categoría: ${data.category || 'General'}
Descripción / propuesta de valor: ${data.description || ''}
Audiencia objetivo: ${data.target_audience || 'General'}
Competidores: ${(data.competitors || []).join(', ') || 'Ninguno'}
Tono de comunicación: ${data.tone || 'Profesional'}
${analysisData?.key_messages ? `Mensajes clave del análisis: ${analysisData.key_messages.join(' | ')}` : ''}
${analysisData?.insights ? `Insights del análisis: ${analysisData.insights.join(' | ')}` : ''}`,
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
    };
  });

  return {
    plan: {
      name: data.name,
      duration_weeks: data.duration_weeks,
      total_posts: posts.length,
      posts_per_week: data.posts_per_week,
      platforms: data.platforms,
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

  // Si el usuario no tiene client_id, intentar usar el primer cliente disponible
  let clientId: string | null = userData?.client_id || null;

  if (!clientId && user.role === 'root') {
    // Root puede usar cualquier cliente, usar el primero disponible
    const { data: clients } = await supabase
      .from('clients')
      .select('id')
      .order('created_at')
      .limit(1);
    
    if (clients && clients.length > 0) {
      clientId = clients[0].id;
    }
  }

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
      error: 'Usuario no tiene client_id. Asigna un cliente al usuario o contacta al administrador.' 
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
        competitors = competitorList.length > 0 ? competitorList : savedProfile?.competidores || [];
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

        const { data: saved } = await supabase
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
            analysis_data: analysis
          })
          .select()
          .single();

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

        const { data: saved } = await supabase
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
        };

        if (!business_name || !String(business_name).trim()) {
          return NextResponse.json({ error: 'business_name es requerido.' }, { status: 400 });
        }

        const propuesta =
          (unique_value_proposition && String(unique_value_proposition).trim()) ||
          (description && String(description).trim()) ||
          null;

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

        const { data: saved, error: insertError } = await supabase
          .from('business_profiles')
          .insert({
            client_id: clientId,
            sector: category || null,
            propuesta_de_valor: propuesta,
            publico_objetivo: target_audience || null,
            ubicacion: geographic_location || null,
            tono_marca: tone || 'profesional',
            competidores: toTextArray(competitors),
            objetivo_principal: normalizeObjetivoPrincipal(main_objectives),
            activo: true,
          })
          .select()
          .single();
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

        return NextResponse.json({ profile: saved }, { status: 201 });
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

        for (const post of posts) {
          const postDate = post.fecha_posteo || new Date(Date.now() + Math.random() * 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
          const postTime = post.hora_sugerida || '10:00';

          const { data: savedPost } = await supabase
            .from('posts')
            .insert({
              client_id: clientId,
              titulo: post.titulo,
              descripcion: post.descripcion,
              imagen_url: post.imagen_url || null,
              plataformas: plan.platforms || ['instagram'],
              scheduled_at: `${postDate}T${postTime}:00`,
              status: 'queued',
              external_post_ids: {},
              attempts: 0
            })
            .select()
            .single();

          if (savedPost) savedPosts.push(savedPost);
        }

        return NextResponse.json({ saved: savedPosts.length, posts: savedPosts }, { status: 201 });
      }

      default:
        return NextResponse.json({ 
          error: 'Acción no válida. Usa: analyze_business, generate_content_plan, generate_image_prompt, get_analyses, get_plans, get_generated_images, save_business_profile, get_business_profile' 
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
  
  // Si hay acción específica, pasarla como payload POST
  if (action) {
    const body = JSON.stringify({ action });
    const fakeRequest: NextRequest = {
      nextUrl: new URL('http://localhost'),
      headers: { 'content-type': 'application/json' },
      text: () => Promise.resolve(body),
    } as any;
    return POST(fakeRequest);
  }

  return NextResponse.json({ error: 'Usa POST con acción parámetro' }, { status: 400 });
}