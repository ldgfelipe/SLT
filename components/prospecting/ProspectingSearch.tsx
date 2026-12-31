'use client';

import React, { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { searchProspects, saveProspects } from '@/app/actions/prospecting';
import { PROSPECT_CATEGORIES, type Prospect } from '@/lib/prospecting/osm';
import { Search, Loader2, MapPin, Phone, Globe, Mail, Clock, MessageCircle, Plus, Check, Sparkles, Save } from 'lucide-react';
import {
  whatsappLink,
  renderWhatsAppMessage,
  defaultWhatsAppTemplate,
} from '@/lib/contact/whatsapp';
import { intentionsForChannel } from '@/lib/messaging/intentions';
import {
  requestMessageProposal,
  type MessageVariant,
} from '@/lib/messaging/proposal-client';
import { saveWhatsAppMessageForClient } from '@/app/actions/client-profile';
import { TemplateLibrary } from '@/components/messaging/TemplateLibrary';

const inputClass =
  'w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-transparent focus:ring-2 focus:ring-indigo-500 focus:outline-none';

export function ProspectingSearch({
  clientId,
  clientName = '',
  nicho = '',
  initialWhatsAppMessage = '',
}: {
  clientId: string;
  clientName?: string;
  nicho?: string;
  initialWhatsAppMessage?: string;
}) {
  const router = useRouter();
  const [categoryKey, setCategoryKey] = useState(PROSPECT_CATEGORIES[0].key);
  const [categoryFilter, setCategoryFilter] = useState('');
  const [whatsappMessage, setWhatsappMessage] = useState(
    initialWhatsAppMessage || defaultWhatsAppTemplate()
  );
  const [intention, setIntention] = useState('primer_contacto');
  const [instruction, setInstruction] = useState('');
  const [variants, setVariants] = useState<MessageVariant[]>([]);
  const [proposing, setProposing] = useState(false);
  const [savingMessage, setSavingMessage] = useState(false);
  const [locality, setLocality] = useState('');
  const [radiusKm, setRadiusKm] = useState(10);
  const [results, setResults] = useState<Prospect[] | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [sourceNote, setSourceNote] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
  const [existingIds, setExistingIds] = useState<Set<string>>(new Set());
  const [savingId, setSavingId] = useState<string | null>(null);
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
    () =>
      (results || []).filter(
        (p) => (p.email || p.phone) && !savedIds.has(p.osmId) && !existingIds.has(p.osmId)
      ),
    [results, savedIds, existingIds]
  );

  const handlePropose = async () => {
    setError(null);
    setProposing(true);
    try {
      const result = await requestMessageProposal({
        clientId,
        channel: 'whatsapp',
        intention,
        instruction,
      });
      setVariants(result);
    } catch (err: any) {
      setError(err?.message || 'No se pudo generar la propuesta con IA.');
    } finally {
      setProposing(false);
    }
  };

  const handleSaveMessage = async () => {
    setError(null);
    setSavingMessage(true);
    try {
      const res = await saveWhatsAppMessageForClient(clientId, whatsappMessage);
      if (!res.success) {
        setError(res.error);
        return;
      }
      setMessage(
        whatsappMessage.trim()
          ? 'Mensaje guardado como el de este cliente. Se usará en Prospección y Contactos.'
          : 'Mensaje propio borrado: este cliente usará el default del sistema.'
      );
    } finally {
      setSavingMessage(false);
    }
  };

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
      setSavedIds(new Set());
      setExistingIds(new Set());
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

  const applySaveResult = (
    res: Awaited<ReturnType<typeof saveProspects>>,
    single?: Prospect
  ) => {
    const newSaved = res.savedIds || [];
    const newExisting = res.duplicateIds || [];
    if (newSaved.length) {
      setSavedIds((prev) => new Set([...prev, ...newSaved]));
    }
    if (newExisting.length) {
      setExistingIds((prev) => new Set([...prev, ...newExisting]));
    }
    if (newSaved.length || newExisting.length) {
      setSelected((prev) => {
        const next = new Set(prev);
        newSaved.forEach((id) => next.delete(id));
        newExisting.forEach((id) => next.delete(id));
        return next;
      });
    }
    const parts: string[] = [];
    if (single && newSaved.includes(single.osmId)) {
      parts.push(`${single.name} se agregó a Contactos.`);
    } else if (single && newExisting.includes(single.osmId)) {
      parts.push(`${single.name} ya estaba en Contactos.`);
    } else {
      parts.push(`${res.saved ?? 0} prospecto(s) guardado(s) en Contactos.`);
      if (res.duplicates) {
        parts.push(`${res.duplicates} ya existía(n) y se omitió(eron), sin detener a los demás.`);
      }
    }
    if (res.skippedNoContact) {
      parts.push(`${res.skippedNoContact} sin email ni teléfono no se guardaron.`);
    }
    if (res.migrationMissing) {
      parts.push(
        'Los prospectos sin correo no se pudieron guardar todavía: falta aplicar el SQL de la migración en Supabase (20261217_contacts_email_nullable.sql). Los demás sí se guardaron.'
      );
    }
    const otherErrors = (res.errorItems || []).filter(
      (e) => !e.message.includes('20261217_contacts_email_nullable')
    );
    if (otherErrors.length) {
      parts.push(
        `No se pudieron guardar: ${otherErrors.map((e) => `${e.name} (${e.message})`).join(' | ')}`
      );
    }
    setMessage(parts.join(' '));
    router.refresh();
  };

  const handleSave = () => {
    if (!results) return;
    const chosen = results.filter(
      (p) => selected.has(p.osmId) && !savedIds.has(p.osmId) && !existingIds.has(p.osmId)
    );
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
      if (!res.success && !(res.savedIds?.length || res.duplicateIds?.length)) {
        if (res.errorItems?.length || res.migrationMissing) applySaveResult(res);
        else setError(res.error || 'No se pudieron guardar los prospectos.');
        return;
      }
      applySaveResult(res);
    });
  };

  const handleSaveOne = (prospect: Prospect) => {
    setError(null);
    setMessage(null);
    setSavingId(prospect.osmId);
    startTransition(async () => {
      try {
        const res = await saveProspects({
          clientId,
          categoryLabel: category?.label || categoryKey,
          locality,
          prospects: [prospect],
        });
        if (!res.success && !(res.savedIds?.length || res.duplicateIds?.length)) {
          if (res.errorItems?.length || res.migrationMissing) applySaveResult(res, prospect);
          else setError(res.error || `No se pudo agregar ${prospect.name}.`);
          return;
        }
        applySaveResult(res, prospect);
      } finally {
        setSavingId(null);
      }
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

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
        <span className="text-xs font-medium text-slate-500">
          Mensaje de WhatsApp de {clientName || 'este cliente'}
          {nicho ? ` · Nicho: ${nicho}` : ''} (editable; {'{negocio}'},{' '}
          {'{cliente}'} y {'{nicho}'} se reemplazan al abrir WhatsApp)
        </span>
        <textarea
          className={inputClass}
          rows={2}
          value={whatsappMessage}
          onChange={(e) => setWhatsappMessage(e.target.value)}
        />
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-xs text-slate-500">
            Intención
            <select
              className={`${inputClass} mt-1`}
              value={intention}
              onChange={(e) => setIntention(e.target.value)}
            >
              {intentionsForChannel('whatsapp').map((i) => (
                <option key={i.key} value={i.key}>
                  {i.label}
                </option>
              ))}
            </select>
          </label>
          <input
            type="text"
            value={instruction}
            onChange={(e) => setInstruction(e.target.value)}
            placeholder="Instrucción opcional para la IA… ej. enfócalo en ortodoncia, sin descuento"
            className={`${inputClass} flex-1 min-w-[220px]`}
          />
          <button
            type="button"
            onClick={handlePropose}
            disabled={proposing}
            className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {proposing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            Proponer con IA
          </button>
          <button
            type="button"
            onClick={handleSaveMessage}
            disabled={savingMessage}
            className="flex items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 disabled:opacity-50"
          >
            {savingMessage ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Save className="w-3.5 h-3.5" />
            )}
            Guardar como mensaje de este cliente
          </button>
        </div>
        {variants.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs font-medium text-slate-500">
              3 variantes de la IA (borrador editable, nada se envía solo).
              Toca una para usarla:
            </p>
            {variants.map((variant, index) => (
              <button
                key={index}
                type="button"
                onClick={() => variant.mensaje && setWhatsappMessage(variant.mensaje)}
                className="block w-full rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-left text-sm text-slate-800 hover:border-indigo-400 dark:border-indigo-800 dark:bg-indigo-950/40 dark:text-slate-100"
              >
                <span className="font-semibold text-indigo-700 dark:text-indigo-300">
                  Variante {index + 1}:{' '}
                </span>
                {variant.mensaje}
              </button>
            ))}
          </div>
        )}
        <TemplateLibrary
          clientId={clientId}
          canal="whatsapp"
          intencion={intention}
          getCurrent={() => ({ cuerpo: whatsappMessage })}
          onApply={(template) => setWhatsappMessage(template.cuerpo)}
        />
        <span className="block text-xs text-slate-400">
          El botón abre WhatsApp con el mensaje listo; nada se envía hasta que tú
          des enviar. Editar sin guardar no pisa el mensaje configurado del
          cliente.
        </span>
      </div>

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
                  disabled={
                    (!p.email && !p.phone) || savedIds.has(p.osmId) || existingIds.has(p.osmId)
                  }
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
                        renderWhatsAppMessage(whatsappMessage, { negocio: p.name, cliente: clientName, nicho })
                      ) && (
                        <a
                          href={
                            whatsappLink(
                              p.phone,
                              p.name,
                              renderWhatsAppMessage(whatsappMessage, { negocio: p.name, cliente: clientName, nicho })
                            ) as string
                          }
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2 py-0.5 font-medium text-white hover:bg-emerald-700"
                        >
                          <MessageCircle className="w-3 h-3" /> WhatsApp
                        </a>
                      )}
                    {savedIds.has(p.osmId) ? (
                      <span className="inline-flex items-center gap-1 rounded-md bg-emerald-100 dark:bg-emerald-900/40 px-2 py-0.5 font-medium text-emerald-700 dark:text-emerald-300">
                        <Check className="w-3 h-3" /> Agregado
                      </span>
                    ) : existingIds.has(p.osmId) ? (
                      <span className="inline-flex items-center gap-1 rounded-md bg-slate-200 dark:bg-slate-800 px-2 py-0.5 font-medium text-slate-600 dark:text-slate-300">
                        <Check className="w-3 h-3" /> Ya existe
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={isPending || (!p.email && !p.phone)}
                        onClick={() => handleSaveOne(p)}
                        className="inline-flex items-center gap-1 rounded-md bg-indigo-600 px-2 py-0.5 font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
                      >
                        {savingId === p.osmId ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <Plus className="w-3 h-3" />
                        )}
                        Agregar
                      </button>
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
