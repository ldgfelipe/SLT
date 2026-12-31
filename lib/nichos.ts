import { PROSPECT_CATEGORIES } from '@/lib/prospecting/osm';

/**
 * Taxonomía de nichos del cliente: reutiliza las 147 categorías de
 * Prospección (11 grupos) y agrega giros B2B que OpenStreetMap no cubre
 * bien, más "Otro" con texto libre. Sin migración, el nicho elegido se
 * guarda como texto en business_profiles.sector ("Grupo / Categoría",
 * con precisión opcional entre paréntesis).
 */
export interface Nicho {
  key: string;
  label: string;
  group: string;
}

const B2B_NICHOS: Nicho[] = [
  { key: 'construccion', group: 'Empresas y servicios B2B', label: 'Construcción y desarrollos' },
  { key: 'transporte', group: 'Empresas y servicios B2B', label: 'Transporte y paquetería' },
  { key: 'manufactura', group: 'Empresas y servicios B2B', label: 'Manufactura e industria' },
  { key: 'agroindustria', group: 'Empresas y servicios B2B', label: 'Agroindustria y campo' },
  { key: 'eventos', group: 'Empresas y servicios B2B', label: 'Eventos y producción' },
  { key: 'educacion-en-linea', group: 'Empresas y servicios B2B', label: 'Educación en línea y cursos' },
  { key: 'gobierno-ong', group: 'Empresas y servicios B2B', label: 'Gobierno, ONG y asociaciones' },
  { key: 'otro', group: 'Otro', label: 'Otro (especificar)' },
];

export const NICHOS: Nicho[] = [
  ...PROSPECT_CATEGORIES.map((c) => ({ key: c.key, label: c.label, group: c.group })),
  ...B2B_NICHOS,
];

export function nichoLabel(nicho: Nicho, precision?: string): string {
  const base = nicho.key === 'otro' ? 'Otro' : `${nicho.group} / ${nicho.label}`;
  const extra = (precision || '').trim();
  return extra ? `${base} (${extra})` : base;
}

/** Encuentra el nicho que corresponde a un sector guardado, si existe. */
export function nichoFromSector(sector: string | null | undefined): Nicho | null {
  if (!sector) return null;
  const clean = sector.replace(/\s*\([^)]*\)\s*$/, '').trim().toLowerCase();
  return (
    NICHOS.find(
      (n) =>
        `${n.group} / ${n.label}`.toLowerCase() === clean ||
        n.label.toLowerCase() === clean ||
        n.key === clean
    ) || null
  );
}

export function precisionFromSector(sector: string | null | undefined): string {
  if (!sector) return '';
  const match = sector.match(/\(([^)]*)\)\s*$/);
  return match ? match[1].trim() : '';
}
