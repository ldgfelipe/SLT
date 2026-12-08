import { getSetting, setSettings, deleteSetting } from '@/lib/app/settings';

/**
 * Reglas de conversión del tracking (etiqueta de conversión).
 *
 * Sin migración: las reglas de cada sitio se guardan como JSON en
 * `app_settings` (clave `tracking_conversion_rules:<site_id>`, cifrada por
 * lib/app/settings) y el resultado se marca en `tracking_events` usando el
 * `event_type = 'conversion'` que ya existe + `metadata` jsonb.
 */

export type ConversionRuleType = 'page' | 'form' | 'click';
export type ConversionMatchMode = 'contains' | 'equals' | 'starts_with';

export interface ConversionRule {
  id: string;
  /** Nombre visible de la conversión, ej. "Registro", "Compra". */
  name: string;
  type: ConversionRuleType;
  match: ConversionMatchMode;
  /**
   * Qué debe coincidir:
   * - page: ruta o fragmento de URL, ej. "/gracias" o "/checkout/success".
   * - form: id, name, action o selector del formulario; "*" = cualquier formulario.
   * - click: texto, href o selector del elemento; "*" = cualquier clic.
   */
  value: string;
  /** Valor opcional para valuar la conversión. */
  conversionValue?: number | null;
  enabled: boolean;
}

export interface ConversionEventDescriptor {
  /** pageview | form_submit | click | conversion */
  eventKind: string;
  url: string;
  formId?: string | null;
  formName?: string | null;
  formAction?: string | null;
  formSelector?: string | null;
  elementText?: string | null;
  elementSelector?: string | null;
  href?: string | null;
}

export const MAX_CONVERSION_RULES = 20;

function rulesKey(siteId: string): string {
  return `tracking_conversion_rules:${siteId}`;
}

function cleanText(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}

/** Normaliza/valida reglas venidas de la UI o de app_settings. */
export function sanitizeConversionRules(raw: unknown): ConversionRule[] {
  if (!Array.isArray(raw)) return [];
  const rules: ConversionRule[] = [];

  for (const item of raw.slice(0, MAX_CONVERSION_RULES)) {
    if (!item || typeof item !== 'object') continue;
    const source = item as Record<string, unknown>;
    const type = source.type;
    if (type !== 'page' && type !== 'form' && type !== 'click') continue;

    const value = cleanText(source.value, 500);
    if (!value) continue;

    const match =
      source.match === 'equals' || source.match === 'starts_with'
        ? source.match
        : 'contains';

    const rawValue = source.conversionValue;
    const conversionValue =
      typeof rawValue === 'number' && Number.isFinite(rawValue) && rawValue >= 0
        ? Math.min(rawValue, 1_000_000_000)
        : null;

    rules.push({
      id: cleanText(source.id, 80) || `rule-${rules.length + 1}`,
      name: cleanText(source.name, 120) || 'Conversión',
      type,
      match,
      value,
      conversionValue,
      enabled: source.enabled !== false,
    });
  }

  return rules;
}

export async function getConversionRulesForSite(
  siteId: string
): Promise<ConversionRule[]> {
  try {
    const raw = await getSetting(rulesKey(siteId));
    if (!raw) return [];
    return sanitizeConversionRules(JSON.parse(raw));
  } catch (error) {
    console.warn('[conversion-rules] load:', error);
    return [];
  }
}

export async function saveConversionRulesForSite(
  siteId: string,
  rules: ConversionRule[]
): Promise<void> {
  const clean = sanitizeConversionRules(rules);
  if (clean.length === 0) {
    await deleteSetting(rulesKey(siteId));
    return;
  }
  await setSettings({ [rulesKey(siteId)]: JSON.stringify(clean) });
}

function normalize(value: string): string {
  return value.trim().toLowerCase();
}

function matchesValue(
  candidate: string,
  rule: ConversionRule
): boolean {
  const expected = normalize(rule.value);
  if (expected === '*') return true;
  const actual = normalize(candidate);
  if (!actual) return false;
  if (rule.match === 'equals') return actual === expected;
  if (rule.match === 'starts_with') return actual.startsWith(expected);
  return actual.includes(expected);
}

function pageCandidates(url: string): string[] {
  const candidates = [url];
  try {
    const parsed = new URL(url);
    candidates.push(parsed.pathname);
    candidates.push(`${parsed.pathname}${parsed.search}`);
  } catch {
    // url no parseable: se compara tal cual
  }
  return candidates;
}

/** Devuelve la primera regla activa que el evento cumple, o null. */
export function matchConversionRule(
  rules: ConversionRule[],
  event: ConversionEventDescriptor
): ConversionRule | null {
  for (const rule of rules) {
    if (!rule.enabled) continue;

    if (rule.type === 'page') {
      if (event.eventKind !== 'pageview') continue;
      // Para "equals" comparamos contra la ruta; para el resto basta
      // cualquier candidato (ruta, ruta+query o URL completa).
      const candidates =
        rule.match === 'equals'
          ? pageCandidates(event.url).slice(1, 2)
          : pageCandidates(event.url);
      const pool = candidates.length > 0 ? candidates : [event.url];
      if (pool.some((candidate) => matchesValue(candidate, rule))) return rule;
    } else if (rule.type === 'form') {
      if (event.eventKind !== 'form_submit') continue;
      const candidates = [
        event.formId,
        event.formName,
        event.formAction,
        event.formSelector,
      ].filter((value): value is string => Boolean(value));
      if (
        normalize(rule.value) === '*' ||
        candidates.some((candidate) => matchesValue(candidate, rule))
      ) {
        return rule;
      }
    } else if (rule.type === 'click') {
      if (event.eventKind !== 'click') continue;
      const candidates = [
        event.elementText,
        event.href,
        event.elementSelector,
      ].filter((value): value is string => Boolean(value));
      if (
        normalize(rule.value) === '*' ||
        candidates.some((candidate) => matchesValue(candidate, rule))
      ) {
        return rule;
      }
    }
  }
  return null;
}
