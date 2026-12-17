/**
 * Prospección local Fase 1: búsqueda de negocios por localidad + giro
 * con OpenStreetMap (Nominatim + Overpass), gratis y sin clave.
 *
 * Reimplementación clean-room con APIs públicas; no usa código de terceros.
 * Uso justo OSM: User-Agent identificado, geocodificación con caché en
 * memoria y atribución visible en la UI (ODbL).
 */

export interface ProspectCategory {
  key: string;
  label: string;
  /** Filtros Overpass, ej. '["amenity"="dentist"]' */
  osmFilters: string[];
  /** Término para el fallback de búsqueda por categoría en Nominatim */
  nominatimTerm: string;
}

export const PROSPECT_CATEGORIES: ProspectCategory[] = [
  { key: 'dentista', label: 'Clínicas dentales', osmFilters: ['["amenity"="dentist"]', '["healthcare"="dentist"]'], nominatimTerm: 'dentist' },
  { key: 'restaurante', label: 'Restaurantes', osmFilters: ['["amenity"="restaurant"]'], nominatimTerm: 'restaurant' },
  { key: 'taller', label: 'Talleres mecánicos', osmFilters: ['["shop"="car_repair"]'], nominatimTerm: 'car repair' },
  { key: 'clinica', label: 'Clínicas', osmFilters: ['["amenity"="clinic"]', '["healthcare"="clinic"]'], nominatimTerm: 'clinic' },
  { key: 'farmacia', label: 'Farmacias', osmFilters: ['["amenity"="pharmacy"]'], nominatimTerm: 'pharmacy' },
  { key: 'gimnasio', label: 'Gimnasios', osmFilters: ['["leisure"="fitness_centre"]'], nominatimTerm: 'gym' },
  { key: 'belleza', label: 'Salones de belleza', osmFilters: ['["shop"="hairdresser"]', '["shop"="beauty"]'], nominatimTerm: 'hairdresser' },
  { key: 'veterinaria', label: 'Veterinarias', osmFilters: ['["amenity"="veterinary"]'], nominatimTerm: 'veterinary' },
  { key: 'cafeteria', label: 'Cafeterías', osmFilters: ['["amenity"="cafe"]'], nominatimTerm: 'cafe' },
  { key: 'hotel', label: 'Hoteles', osmFilters: ['["tourism"="hotel"]'], nominatimTerm: 'hotel' },
];

export interface Prospect {
  osmId: string;
  name: string;
  address: string | null;
  phone: string | null;
  website: string | null;
  email: string | null;
  openingHours: string | null;
  lat: number | null;
  lon: number | null;
}

export interface ProspectSearchResult {
  prospects: Prospect[];
  source: 'overpass' | 'nominatim-fallback';
  centerLabel: string;
}

const USER_AGENT = 'SLT-Prospecting/1.0 (plataforma de agencia; contacto via dashboard)';
const NOMINATIM = 'https://nominatim.openstreetmap.org';
const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];

const geocodeCache = new Map<string, { lat: number; lon: number; label: string }>();

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function geocodeCity(locality: string): Promise<{ lat: number; lon: number; label: string }> {
  const key = locality.trim().toLowerCase();
  const cached = geocodeCache.get(key);
  if (cached) return cached;

  const url = `${NOMINATIM}/search?format=jsonv2&limit=1&q=${encodeURIComponent(locality)}`;
  const res = await fetchWithTimeout(
    url,
    { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' } },
    15000
  );
  if (!res.ok) throw new Error(`Nominatim respondió ${res.status} al buscar la localidad.`);
  const data = (await res.json()) as Array<{ lat: string; lon: string; display_name: string }>;
  if (!data.length) throw new Error(`No se encontró la localidad "${locality}". Revisa el nombre o agrega el estado/país.`);
  const result = {
    lat: Number(data[0].lat),
    lon: Number(data[0].lon),
    label: data[0].display_name,
  };
  geocodeCache.set(key, result);
  return result;
}

function buildAddress(tags: Record<string, string>): string | null {
  const street = [tags['addr:street'], tags['addr:housenumber']].filter(Boolean).join(' ');
  const parts = [
    street,
    tags['addr:suburb'] || tags['addr:neighbourhood'],
    tags['addr:city'],
    tags['addr:postcode'],
  ].filter(Boolean);
  return parts.length ? parts.join(', ') : null;
}

function prospectFromTags(
  osmId: string,
  tags: Record<string, string>,
  lat: number | null,
  lon: number | null
): Prospect | null {
  const name = (tags.name || '').trim();
  if (!name) return null;
  return {
    osmId,
    name,
    address: buildAddress(tags),
    phone: tags.phone || tags['contact:phone'] || null,
    website: tags.website || tags['contact:website'] || null,
    email: (tags.email || tags['contact:email'] || '').trim().toLowerCase() || null,
    openingHours: tags.opening_hours || null,
    lat,
    lon,
  };
}

function dedupeProspects(prospects: Prospect[]): Prospect[] {
  const seen = new Set<string>();
  const out: Prospect[] = [];
  for (const p of prospects) {
    const phoneKey = p.phone ? p.phone.replace(/\D/g, '') : '';
    const keys = [p.osmId, phoneKey ? `tel:${phoneKey}` : '', p.email ? `mail:${p.email}` : ''].filter(Boolean);
    if (keys.some((k) => seen.has(k))) continue;
    keys.forEach((k) => seen.add(k));
    out.push(p);
  }
  return out;
}

async function searchOverpass(
  category: ProspectCategory,
  center: { lat: number; lon: number },
  radiusKm: number
): Promise<Prospect[]> {
  const radiusM = Math.round(radiusKm * 1000);
  const clauses = category.osmFilters
    .map((f) => `nwr${f}(around:${radiusM},${center.lat},${center.lon});`)
    .join('\n');
  const query = `[out:json][timeout:25];\n(\n${clauses}\n);\nout center tags 100;`;

  let lastError: Error | null = null;
  for (const endpoint of OVERPASS_ENDPOINTS) {
    try {
      const res = await fetchWithTimeout(
        endpoint,
        {
          method: 'POST',
          headers: {
            'User-Agent': USER_AGENT,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: `data=${encodeURIComponent(query)}`,
        },
        30000
      );
      if (!res.ok) throw new Error(`Overpass respondió ${res.status}`);
      const data = (await res.json()) as {
        elements?: Array<{
          type: string;
          id: number;
          lat?: number;
          lon?: number;
          center?: { lat: number; lon: number };
          tags?: Record<string, string>;
        }>;
      };
      const prospects = (data.elements || [])
        .map((el) =>
          prospectFromTags(
            `${el.type}/${el.id}`,
            el.tags || {},
            el.lat ?? el.center?.lat ?? null,
            el.lon ?? el.center?.lon ?? null
          )
        )
        .filter((p): p is Prospect => p !== null);
      return dedupeProspects(prospects);
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
    }
  }
  throw lastError || new Error('Overpass no respondió.');
}

async function searchNominatimFallback(
  category: ProspectCategory,
  center: { lat: number; lon: number },
  radiusKm: number
): Promise<Prospect[]> {
  // Caja aproximada del radio (1 grado lat ≈ 111 km)
  const dLat = radiusKm / 111;
  const dLon = radiusKm / (111 * Math.max(0.2, Math.cos((center.lat * Math.PI) / 180)));
  const viewbox = [
    center.lon - dLon,
    center.lat + dLat,
    center.lon + dLon,
    center.lat - dLat,
  ].join(',');
  const url =
    `${NOMINATIM}/search?format=jsonv2&limit=50&extratags=1&addressdetails=1` +
    `&viewbox=${viewbox}&bounded=1&q=${encodeURIComponent(category.nominatimTerm)}`;
  const res = await fetchWithTimeout(
    url,
    { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' } },
    20000
  );
  if (!res.ok) throw new Error(`Nominatim respondió ${res.status} en la búsqueda de respaldo.`);
  const data = (await res.json()) as Array<{
    osm_type: string;
    osm_id: number;
    lat: string;
    lon: string;
    name?: string;
    display_name: string;
    extratags?: Record<string, string>;
    address?: Record<string, string>;
  }>;
  const prospects = data
    .map((item) => {
      const tags: Record<string, string> = { ...(item.extratags || {}) };
      if (!tags.name) tags.name = item.name || item.display_name.split(',')[0];
      if (item.address) {
        tags['addr:street'] = tags['addr:street'] || item.address.road || '';
        tags['addr:housenumber'] = tags['addr:housenumber'] || item.address.house_number || '';
        tags['addr:suburb'] = tags['addr:suburb'] || item.address.suburb || item.address.neighbourhood || '';
        tags['addr:city'] = tags['addr:city'] || item.address.city || item.address.town || '';
        tags['addr:postcode'] = tags['addr:postcode'] || item.address.postcode || '';
      }
      return prospectFromTags(
        `${item.osm_type}/${item.osm_id}`,
        tags,
        Number(item.lat),
        Number(item.lon)
      );
    })
    .filter((p): p is Prospect => p !== null);
  return dedupeProspects(prospects);
}

export async function searchProspectsOSM(input: {
  categoryKey: string;
  locality: string;
  radiusKm: number;
}): Promise<ProspectSearchResult> {
  const category = PROSPECT_CATEGORIES.find((c) => c.key === input.categoryKey);
  if (!category) throw new Error('Giro no válido.');
  const locality = input.locality.trim();
  if (!locality) throw new Error('Indica la localidad o ciudad.');
  const radiusKm = Math.min(50, Math.max(1, Number(input.radiusKm) || 10));

  const center = await geocodeCity(locality);
  try {
    const prospects = await searchOverpass(category, center, radiusKm);
    return { prospects, source: 'overpass', centerLabel: center.label };
  } catch {
    // Overpass a veces no responde (timeout en instancias públicas):
    // respaldo con búsqueda por categoría de Nominatim acotada a la zona.
    const prospects = await searchNominatimFallback(category, center, radiusKm);
    return { prospects, source: 'nominatim-fallback', centerLabel: center.label };
  }
}
