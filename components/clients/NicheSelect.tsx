'use client';

import React, { useMemo, useState } from 'react';
import { NICHOS, nichoLabel, type Nicho } from '@/lib/nichos';

const inputClass =
  'w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-transparent focus:ring-2 focus:ring-indigo-500 focus:outline-none';

/**
 * Selector de nicho con filtro de texto y grupos (mismo patrón que
 * Prospección). El valor es el texto que se guarda en
 * business_profiles.sector; la precisión opcional va entre paréntesis.
 */
export function NicheSelect({
  sector,
  onChange,
}: {
  sector: string;
  onChange: (sector: string) => void;
}) {
  const [filter, setFilter] = useState('');
  const [precision, setPrecision] = useState(() => {
    const match = sector.match(/\(([^)]*)\)\s*$/);
    return match ? match[1] : '';
  });

  const selected: Nicho | null = useMemo(() => {
    const clean = sector.replace(/\s*\([^)]*\)\s*$/, '').trim().toLowerCase();
    return (
      NICHOS.find(
        (n) =>
          `${n.group} / ${n.label}`.toLowerCase() === clean ||
          n.label.toLowerCase() === clean
      ) || null
    );
  }, [sector]);

  const groups = useMemo(() => {
    const q = filter.trim().toLowerCase();
    const filtered = q
      ? NICHOS.filter(
          (n) =>
            n.label.toLowerCase().includes(q) || n.group.toLowerCase().includes(q)
        )
      : NICHOS;
    const map = new Map<string, Nicho[]>();
    for (const n of filtered) {
      const list = map.get(n.group) || [];
      list.push(n);
      map.set(n.group, list);
    }
    return Array.from(map.entries());
  }, [filter]);

  const emit = (nicho: Nicho | null, extra: string) => {
    if (!nicho) {
      onChange(extra.trim());
      return;
    }
    onChange(nichoLabel(nicho, extra));
  };

  return (
    <div className="space-y-2">
      <input
        type="text"
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
        placeholder="Filtrar giro… ej. dental, restaurante, abogados"
        className={inputClass}
      />
      <select
        value={selected?.key || ''}
        onChange={(e) => {
          const nicho = NICHOS.find((n) => n.key === e.target.value) || null;
          emit(nicho, precision);
        }}
        className={inputClass}
      >
        <option value="">Sin nicho definido</option>
        {groups.map(([group, nichos]) => (
          <optgroup key={group} label={group}>
            {nichos.map((n) => (
              <option key={n.key} value={n.key}>
                {n.label}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
      <input
        type="text"
        value={precision}
        onChange={(e) => {
          setPrecision(e.target.value);
          emit(selected, e.target.value);
        }}
        placeholder={
          selected?.key === 'otro'
            ? 'Especifica el ramo… ej. renta de maquinaria pesada'
            : 'Precisión opcional… ej. ortodoncia invisible para adultos'
        }
        className={inputClass}
      />
      {sector && !selected && (
        <p className="text-[11px] text-slate-400">
          Nicho actual guardado: {sector}. Elige uno de la lista para reemplazarlo.
        </p>
      )}
    </div>
  );
}
