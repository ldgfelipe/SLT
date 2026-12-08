import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import {
  extractClientIp,
  isExcludedIp,
} from '@/lib/tracking/ip-exclusions';
import { enforceTrackingLimit } from '@/lib/tracking/enforce-limit';
import {
  getConversionRulesForSite,
  matchConversionRule,
} from '@/lib/tracking/conversion-rules';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Accept',
  'Access-Control-Max-Age': '86400',
};

const BOT_UA_REGEX = /bot|crawl|spider|slurp|mediapartners|facebookexternalhit|headless|phantom|selenium|puppeteer|wget|curl|python-requests|scrapy/i;

const ATTRIBUTION_COLUMNS = [
  'referrer',
  'landing_url',
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'fingerprint',
  'metadata',
];

function cleanString(value: unknown, maxLength: number): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, maxLength) : null;
}

const METADATA_KEYS = [
  'session_id',
  'page_title',
  'screen',
  'viewport',
  // Acción capturada por el pixel (formulario propio, clic, etc.).
  // Los campos conversion_* los pone el servidor, nunca el cliente.
  'event_kind',
  'element_text',
  'element_selector',
  'href',
  'form_id',
  'form_name',
  'form_action',
  'form_selector',
  'form_method',
];

function sanitizeMetadata(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object') return {};

  const source = raw as Record<string, unknown>;
  const metadata: Record<string, string> = {};
  for (const key of METADATA_KEYS) {
    const value = source[key];
    if (typeof value === 'string' && value.trim() !== '') {
      metadata[key] = value.trim().slice(0, 500);
    }
  }
  return metadata;
}

function normalizeEventKind(eventType: unknown, metadata: Record<string, string>): string {
  const raw =
    typeof eventType === 'string' && eventType.trim()
      ? eventType.trim()
      : metadata.event_kind || 'pageview';
  if (raw === 'conversion' || raw === 'form_submit' || raw === 'click') return raw;
  return 'pageview';
}

function isMissingAttributionColumn(message: string | undefined): boolean {
  const text = (message || '').toLowerCase();
  if (!text) return false;
  const looksMissing =
    text.includes('does not exist') ||
    text.includes('could not find') ||
    text.includes('schema cache') ||
    text.includes('undefined column');
  return looksMissing && ATTRIBUTION_COLUMNS.some((column) => text.includes(column));
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: corsHeaders });
}

export async function POST(req: NextRequest) {
  try {
    // Leemos como texto para aceptar text/plain (sin preflight CORS)
    const raw = await req.text();
    let body: any;
    try {
      body = JSON.parse(raw);
    } catch {
      return NextResponse.json(
        { error: 'JSON inválido' },
        { status: 400, headers: corsHeaders }
      );
    }

    const { site_id, visitor_id, url, event_type, contact_id, hp } = body || {};

    if (!site_id || !visitor_id || !url || !event_type) {
      return NextResponse.json(
        { error: 'Parámetros incompletos: site_id, visitor_id, url y event_type son requeridos' },
        { status: 400, headers: corsHeaders }
      );
    }

    // Honey pot: si el campo viene con valor, se asume bot y se descarta silenciosamente
    if (typeof hp === 'string' && hp.trim() !== '') {
      return NextResponse.json({ ok: true }, { status: 200, headers: corsHeaders });
    }

    // Filtrar bots por User-Agent
    const userAgent = req.headers.get('user-agent') || '';
    if (BOT_UA_REGEX.test(userAgent)) {
      return NextResponse.json({ ok: true }, { status: 200, headers: corsHeaders });
    }

    const metadata = sanitizeMetadata(body.metadata);
    const eventKind = normalizeEventKind(event_type, metadata);
    metadata.event_kind = eventKind;

    const baseInsert = {
      tracking_site_id: site_id,
      visitor_id,
      contact_id: contact_id || null,
      // Se resuelve abajo con las reglas de conversión del sitio.
      // La tabla solo admite 'pageview' | 'conversion' (check existente):
      // formularios y clics que no convierten se guardan como pageview
      // con metadata.event_kind = 'form_submit' | 'click'.
      event_type: eventKind === 'conversion' ? 'conversion' : 'pageview',
      url: cleanString(url, 4096) || '',
    };

    const fullInsert = {
      ...baseInsert,
      referrer: cleanString(body.referrer, 2048),
      landing_url: cleanString(body.landing_url, 4096),
      utm_source: cleanString(body.utm_source, 200),
      utm_medium: cleanString(body.utm_medium, 200),
      utm_campaign: cleanString(body.utm_campaign, 200),
      utm_term: cleanString(body.utm_term, 200),
      utm_content: cleanString(body.utm_content, 200),
      fingerprint: cleanString(body.fingerprint, 64),
      metadata,
    };

    const supabaseAdmin = getSupabaseAdmin();
    let siteClientId: string | undefined;

    // Regla de exclusión de IP (pruebas internas, datos de la agencia, etc.)
    try {
      const { data: siteRow } = await supabaseAdmin
        .from('tracking_sites')
        .select('client_id')
        .eq('id', site_id)
        .maybeSingle();

      siteClientId = siteRow?.client_id as string | undefined;

      if (siteClientId) {
        const clientIp = extractClientIp(req);
        if (await isExcludedIp(supabaseAdmin, siteClientId, clientIp)) {
          return NextResponse.json({ ok: true }, { status: 200, headers: corsHeaders });
        }

        // Límite de registros: purga los más antiguos si se alcanzó el máximo
        await enforceTrackingLimit(supabaseAdmin, siteClientId);
      }
    } catch (exclusionError) {
      console.warn('[api/track] ip exclusion/limit check:', exclusionError);
    }

    // Etiqueta de conversión: si el evento cumple una regla del sitio
    // (página visitada, envío de formulario propio o clic), se registra
    // como conversión para poder valuarla en el dashboard.
    let isConversion = eventKind === 'conversion';
    try {
      const rules = await getConversionRulesForSite(String(site_id));
      const matched = matchConversionRule(rules, {
        eventKind,
        url: baseInsert.url,
        formId: metadata.form_id,
        formName: metadata.form_name,
        formAction: metadata.form_action,
        formSelector: metadata.form_selector,
        elementText: metadata.element_text,
        elementSelector: metadata.element_selector,
        href: metadata.href,
      });
      if (matched) {
        isConversion = true;
        metadata.conversion_rule_id = matched.id;
        metadata.conversion_name = matched.name;
        metadata.conversion_rule_type = matched.type;
        if (matched.conversionValue != null) {
          metadata.conversion_value = String(matched.conversionValue);
        }
      } else if (isConversion) {
        // Conversión manual vía window.slt.track('conversion', { name, value })
        const manualName = cleanString(body.conversion_name, 120);
        if (manualName) metadata.conversion_name = manualName;
        const manualValue = Number(body.conversion_value);
        if (Number.isFinite(manualValue) && manualValue >= 0) {
          metadata.conversion_value = String(Math.min(manualValue, 1_000_000_000));
        }
      }
    } catch (ruleError) {
      console.warn('[api/track] conversion rules:', ruleError);
    }
    if (isConversion) {
      baseInsert.event_type = 'conversion';
      fullInsert.event_type = 'conversion';
    }

    let { error } = await supabaseAdmin.from('tracking_events').insert(fullInsert);

    // Si la migración de atribución aún no se aplicó, guardamos lo básico.
    if (error && isMissingAttributionColumn(error.message)) {
      console.warn(
        '[api/track] Columnas de atribución pendientes. Ejecuta supabase/migrations/20261104_tracking_attribution.sql'
      );
      const retry = await supabaseAdmin.from('tracking_events').insert(baseInsert);
      error = retry.error;
    }

    if (error) {
      console.error('[api/track] insert error:', error);
      return NextResponse.json(
        { error: error.message },
        { status: 500, headers: corsHeaders }
      );
    }

    return NextResponse.json(
      { ok: true, conversion: isConversion },
      { status: 200, headers: corsHeaders }
    );
  } catch (error: any) {
    console.error('[api/track] error:', error);
    return NextResponse.json(
      { error: error.message || 'Error registrando evento' },
      { status: 500, headers: corsHeaders }
    );
  }
}
