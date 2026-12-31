'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { BookmarkPlus, Loader2, Trash2 } from 'lucide-react';
import {
  deleteTemplateForClient,
  listTemplatesForClient,
  saveTemplateForClient,
} from '@/app/actions/message-templates';
import type { MessageChannel } from '@/lib/messaging/intentions';
import type { MessageTemplate } from '@/lib/messaging/templates';

/**
 * Biblioteca de plantillas del cliente por canal e intención (Fase 2).
 * Guardar el mensaje actual (editado o variante de IA elegida), aplicar
 * una plantilla al editor y borrarla. Si el SQL de la Fase 2 aún no se
 * pega en Supabase, avisa claro y el resto sigue como en la Fase 1.
 */
export function TemplateLibrary({
  clientId,
  canal,
  intencion,
  getCurrent,
  onApply,
}: {
  clientId: string;
  canal: MessageChannel;
  intencion: string;
  getCurrent: () => { asunto?: string | null; cuerpo: string };
  onApply: (template: MessageTemplate) => void;
}) {
  const [templates, setTemplates] = useState<MessageTemplate[]>([]);
  const [migrationMissing, setMigrationMissing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [nombre, setNombre] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await listTemplatesForClient(clientId, canal, intencion);
    if (res.success) {
      setTemplates(res.templates);
      setMigrationMissing(res.migrationMissing);
    } else {
      setError(res.error);
    }
    setLoading(false);
  }, [clientId, canal, intencion]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSave = async () => {
    setError(null);
    setNotice(null);
    const current = getCurrent();
    if (!current.cuerpo.trim()) {
      setError('No hay mensaje que guardar todavía.');
      return;
    }
    setBusy(true);
    const res = await saveTemplateForClient({
      clientId,
      canal,
      intencion,
      nombre: nombre.trim() || 'Plantilla sin nombre',
      asunto: current.asunto || null,
      cuerpo: current.cuerpo,
    });
    setBusy(false);
    if (!res.success) {
      setError(res.error);
      if (res.migrationMissing) setMigrationMissing(true);
      return;
    }
    setNombre('');
    setNotice(`Plantilla "${res.template.nombre}" guardada para esta intención.`);
    load();
  };

  const handleDelete = async (template: MessageTemplate) => {
    if (!confirm(`¿Borrar la plantilla "${template.nombre}"?`)) return;
    setError(null);
    setNotice(null);
    const res = await deleteTemplateForClient(clientId, template.id);
    if (!res.success) {
      setError(res.error);
      return;
    }
    setNotice(`Plantilla "${template.nombre}" borrada.`);
    load();
  };

  return (
    <div className="space-y-2 rounded-lg border border-slate-500/25 bg-white/5 px-3 py-2.5">
      <p className="text-[11px] font-semibold uppercase tracking-wider opacity-70">
        Plantillas de este cliente · esta intención
      </p>
      {migrationMissing ? (
        <p className="text-xs opacity-80">
          La biblioteca se activa al pegar el SQL de la Fase 2 en Supabase.
          Mientras tanto, el mensaje sigue guardándose como en la Fase 1.
        </p>
      ) : (
        <>
          {loading ? (
            <p className="flex items-center gap-2 text-xs opacity-70">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Cargando plantillas…
            </p>
          ) : templates.length === 0 ? (
            <p className="text-xs opacity-70">
              Aún no hay plantillas para esta intención. Edita el mensaje o
              elige una variante de la IA y guárdala aquí.
            </p>
          ) : (
            <ul className="space-y-1.5">
              {templates.map((template) => (
                <li key={template.id} className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onApply(template)}
                    title="Aplicar al editor"
                    className="min-w-0 flex-1 truncate rounded-md border border-slate-500/25 px-2 py-1.5 text-left text-xs hover:border-indigo-400"
                  >
                    <span className="font-semibold">{template.nombre}</span>
                    {template.asunto ? (
                      <span className="opacity-70"> · {template.asunto}</span>
                    ) : null}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(template)}
                    title="Borrar plantilla"
                    className="rounded-md p-1.5 opacity-60 hover:text-rose-500 hover:opacity-100"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              placeholder="Nombre de la plantilla… ej. Primer contacto corto"
              className="min-w-[200px] flex-1 rounded-lg border border-slate-500/30 bg-transparent px-3 py-1.5 text-xs outline-none focus:border-indigo-400"
            />
            <button
              type="button"
              onClick={handleSave}
              disabled={busy}
              className="flex items-center gap-1.5 rounded-lg bg-slate-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-500 disabled:opacity-50"
            >
              {busy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <BookmarkPlus className="h-3.5 w-3.5" />
              )}
              Guardar mensaje actual como plantilla
            </button>
          </div>
        </>
      )}
      {notice && <p className="text-xs text-emerald-500">{notice}</p>}
      {error && <p className="text-xs text-rose-500">{error}</p>}
    </div>
  );
}
