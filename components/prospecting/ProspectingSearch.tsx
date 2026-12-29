'use client';

import React, { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { searchProspects, saveProspects } from '@/app/actions/prospecting';
import { PROSPECT_CATEGORIES, type Prospect } from '@/lib/prospecting/osm';
import { Search, Loader2, MapPin, Phone, Globe, Mail, Clock, MessageCircle } from 'lucide-react';
import { whatsappLink } from '@/lib/contact/whatsapp';

const inputClass =
  'w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-transparent focus:ring-2 focus:ring-indigo-500 focus:outline-none';

export function ProspectingSearch({ clientId }: { clientId: string }) {
  const router = useRouter();
  const [categoryKey, setCategoryKey] = useState(PROSPECT_CATEGORIES[0].key);
  const [categoryFilter, setCategoryFilter] = useState('');
  const [whatsappMessage, setWhatsappMessage] = useState(
    'Hola, {negocio}. Les escribo de una agencia de marketing. ¿Les puedo compartir una idea breve para conseguir más clientes?'
  );
  const [locality, setLocality] = useState('');
  const [radiusKm, setRadiusKm] = useState(10);
  const [results, setResults] = useState<Prospect[] | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [sourceNote, setSourceNote] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const category = useMemo(
    () => PROSPECT_CATEGORIES.find((c) => c.key === categoryKey),
    [categoryKey]
  );
  const categoryGroups = useMemo(() => {
    const q = categoryFilter.trim().toLowerCase();
    const filtered = q
      ? PROSPECT_CATEGORIES.filter(
          (c) =>
            c.label.toLowerCase().includes(q) || c.group.toLowerCase().includes(q)
        )
      : PROSPECT_CATEGORIES;
    const groups = new Map<string, typeof filtered>();
    for (const c of filtered) {
      const list = groups.get(c.group) || [];
      list.push(c);
      groups.set(c.group, list);
    }
    return Array.from(groups.entries());
  }, [categoryFilter]);
  const saveable = useMemo(
    () => (results || []).filter((p) => p.email || p.phone),
    [results]
  );

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    startTransition(async () => {
      const res = await searchProspects({
        clientId,
        categoryKey,
        locality,
        radiusKm,
      });
      if (!res.success) {
        setError(res.error);
        setResults(null);
        return;
      }
      setResults(res.result.prospects);
      setSelected(
        new Set(res.result.prospects.filter((p) => p.email || p.phone).map((p) => p.osmId))
      );
      setSourceNote(
        res.result.source === 'nominatim-fallback'
          ? `Overpass no respondió; resultados de la búsqueda de respaldo de OpenStreetMap cerca de ${res.result.centerLabel}.`
          : `Resultados de OpenStreetMap cerca de ${res.result.centerLabel}.`
      );
    });
  };

  const toggle = (osmId: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(osmId)) next.delete(osmId);
      else next.add(osmId);
      return next;
    });
  };

  const handleSave = () => {
    if (!results) return;
    const chosen = results.filter((p) => selected.has(p.osmId));
    if (chosen.length === 0) return;
    setError(null);
    setMessage(null);
    startTransition(async () => {
      const res = await saveProspects({
        clientId,
        categoryLabel: category?.label || categoryKey,
        locality,
        prospects: chosen,
      });
      if (!res.success) {
        setError(res.error || 'No se pudieron guardar los prospectos.');
        return;
      }
      const parts = [`${res.saved ?? 0} prospecto(s) guardado(s) en Contactos.`];
      if (res.duplicates) parts.push(`${res.duplicates} duplicado(s) omitido(s).`);
      if (res.skippedNoContact) {
        parts.push(
          `${res.skippedNoContact} sin email ni teléfono no se guardaron.`
        );
      }
      if (res.errors?.length) parts.push(`Errores: ${res.errors.join(' | ')}`);
      setMessage(parts.join(' '));
      router.refresh();
    });
  };

  return (
    <div className="space-y-6">
      <form
        onSubmit={handleSearch}
        className="grid gap-3 sm:grid-cols-[1fr_1fr_120px_auto] items-end rounded-xl border border-slate-200 dark:border-slate-800 p-4"
      >
        <label className="block">
          <span className="text-xs font-medium text-slate-500">
            Giro ({PROSPECT_CATEGORIES.length} categorías)
          </span>
          <input
            className={`${inputClass} mb-1`}
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            placeholder="Filtrar giro… ej. taller, farmacia, hotel"
          />
          <select
            className={inputClass}
            value={categoryKey}
            onChange={(e) => setCategoryKey(e.target.value)}
          >
            {categoryGroups.map(([group, categories]) => (
              <optgroup key={group} label={group}>
                {categories.map((c) => (
                  <option key={c.key} value={c.key}>
                    {c.label}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          {categoryGroups.length === 0 && (
            <span className="text-xs text-amber-600 dark:text-amber-400">
              Ningún giro coincide con el filtro.
            </span>
          )}
        </label>
        <label className="block">
          <span className="text-xs font-medium text-slate-500">Localidad / ciudad</span>
          <input
            className={inputClass}
            value={locality}
            onChange={(e) => setLocality(e.target.value)}
            placeholder="Ej. Guadalajara, Jalisco"
            required
          />
        </label>
        <label className="block">
          <span className="text-xs font-medium text-slate-500">Radio (km)</span>
          <input
            className={inputClass}
            type="number"
            min={1}
            max={50}
            value={radiusKm}
            onChange={(e) => setRadiusKm(Number(e.target.value))}
          />
        </label>
        <button
          type="submit"
          disabled={isPending}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50"
        >
          {isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
          Buscar
        </button>
      </form>

      {error && (
        <div className="rounded-lg border border-red-300 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      )}
      {message && (
        <div className="rounded-lg border border-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-300">
          {message}
        </div>
      )}

      <label className="block rounded-xl border border-slate-200 dark:border-slate-800 p-4">
        <span className="text-xs font-medium text-slate-500">
          Mensaje de WhatsApp (editable; {'{negocio}'} se reemplaza por el nombre)
        </span>
        <textarea
          className={`${inputClass} mt-1`}
          rows={2}
          value={whatsappMessage}
          onChange={(e) => setWhatsappMessage(e.target.value)}
        />
        <span className="text-xs text-slate-400">
          El botón abre WhatsApp con el mensaje listo; nada se envía hasta que tú
          des enviar.
        </span>
      </label>

      {results !== null && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-slate-500">
              {results.length} negocio(s) encontrado(s), {saveable.length} guardable(s)
              (con email o teléfono). {sourceNote}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                className="text-xs px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700"
                onClick={() => setSelected(new Set(saveable.map((p) => p.osmId)))}
              >
                Marcar guardables
              </button>
              <button
                type="button"
                className="text-xs px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700"
                onClick={() => setSelected(new Set())}
              >
                Desmarcar
              </button>
              <button
                type="button"
                disabled={isPending || selected.size === 0}
                onClick={handleSave}
                className="text-xs px-3 py-1.5 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                Guardar elegidos ({selected.size})
              </button>
            </div>
          </div>

          {results.length === 0 && (
            <p className="text-sm text-slate-500">
              OpenStreetMap no trae negocios de este giro en esa zona. La cobertura en
              México es parcial; prueba otro giro, una ciudad más grande o un radio mayor.
            </p>
          )}

          <ul className="divide-y divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800">
            {results.map((p) => (
              <li key={p.osmId} className="flex gap-3 p-4">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={selected.has(p.osmId)}
                  disabled={!p.email && !p.phone}
                  onChange={() => toggle(p.osmId)}
                  aria-label={`Elegir ${p.name}`}
                />
                <div className="min-w-0 space-y-1">
                  <p className="text-sm font-medium">{p.name}</p>
                  {p.address && (
                    <p className="text-xs text-slate-500 flex items-center gap-1">
                      <MapPin className="w-3 h-3 shrink-0" /> {p.address}
                    </p>
                  )}
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                    {p.phone && (
                      <span className="inline-flex items-center gap-1">
                        <Phone className="w-3 h-3" /> {p.phone}
                      </span>
                    )}
                    {p.phone &&
                      whatsappLink(
                        p.phone,
                        p.name,
                        whatsappMessage.split('{negocio}').join(p.name)
                      ) && (
                        <a
                          href={
                            whatsappLink(
                              p.phone,
                              p.name,
                              whatsappMessage.split('{negocio}').join(p.name)
                            ) as string
                          }
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2 py-0.5 font-medium text-white hover:bg-emerald-700"
                        >
                          <MessageCircle className="w-3 h-3" /> WhatsApp
                        </a>
                      )}
                    {p.email ? (
                      <span className="inline-flex items-center gap-1">
                        <Mail className="w-3 h-3" /> {p.email}
                      </span>
                    ) : p.phone ? (
                      <span className="text-amber-600 dark:text-amber-400">
                        Sin email: se guarda con teléfono
                      </span>
                    ) : (
                      <span className="text-amber-600 dark:text-amber-400">
                        Sin email ni teléfono: no se puede guardar
                      </span>
                    )}
                    {p.website && (
                      <a
                        href={p.website.startsWith('http') ? p.website : `https://${p.website}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-indigo-600 hover:underline"
                      >
                        <Globe className="w-3 h-3" /> {p.website}
                      </a>
                    )}
                    {p.openingHours && (
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" /> {p.openingHours}
                      </span>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      <p className="text-xs text-slate-400">
        Datos de{' '}
        <a
          href="https://www.openstreetmap.org/copyright"
          target="_blank"
          rel="noopener noreferrer"
          className="underline"
        >
          OpenStreetMap
        </a>{' '}
        y sus colaboradores (ODbL). La cobertura en México es parcial: sirve para
        validar el flujo; una fuente pagada puede agregarse después.
      </p>
    </div>
  );
}
