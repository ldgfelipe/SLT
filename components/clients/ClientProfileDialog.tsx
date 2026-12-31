'use client';

import React, { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, X } from 'lucide-react';
import {
  getClientProfile,
  saveClientProfile,
} from '@/app/actions/client-profile';
import { defaultWhatsAppTemplate } from '@/lib/contact/whatsapp';
import { NicheSelect } from './NicheSelect';

const inputClass =
  'w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-transparent focus:ring-2 focus:ring-indigo-500 focus:outline-none';
const labelClass =
  'block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1';

/**
 * Ficha del cliente: nicho, datos del negocio y mensaje de WhatsApp
 * propio. Se precarga lo guardado y al guardar se fusiona con el perfil
 * activo (no pisa competidores ni demás datos del Agente IA).
 */
export function ClientProfileDialog({
  clientId,
  clientName,
  open,
  onClose,
}: {
  clientId: string;
  clientName: string;
  open: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sector, setSector] = useState('');
  const [propuesta, setPropuesta] = useState('');
  const [publico, setPublico] = useState('');
  const [tono, setTono] = useState('');
  const [ubicacion, setUbicacion] = useState('');
  const [whatsappMessage, setWhatsappMessage] = useState('');
  const [brandColors, setBrandColors] = useState('');
  const [socialPlatforms, setSocialPlatforms] = useState('');
  const [yearsInActivity, setYearsInActivity] = useState('');
  const [yearlyRevenue, setYearlyRevenue] = useState('');
  const [numberEmployees, setNumberEmployees] = useState('');
  const [phase2Ready, setPhase2Ready] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    setError(null);
    getClientProfile(clientId)
      .then((res) => {
        if (!res.success) {
          setError(res.error);
          return;
        }
        setSector(res.profile.sector);
        setPropuesta(res.profile.propuestaDeValor);
        setPublico(res.profile.publicoObjetivo);
        setTono(res.profile.tonoMarca);
        setUbicacion(res.profile.ubicacion);
        setWhatsappMessage(res.profile.whatsappMessage);
        setBrandColors(res.profile.brandColors);
        setSocialPlatforms(res.profile.socialPlatforms);
        setYearsInActivity(res.profile.yearsInActivity);
        setYearlyRevenue(res.profile.yearlyRevenue);
        setNumberEmployees(res.profile.numberEmployees);
        setPhase2Ready(res.profile.phase2Ready);
      })
      .catch(() => setError('No se pudo cargar la ficha.'))
      .finally(() => setLoading(false));
  }, [open, clientId]);

  if (!open) return null;

  const handleSave = () => {
    setError(null);
    startTransition(async () => {
      const res = await saveClientProfile(clientId, {
        sector,
        propuestaDeValor: propuesta,
        publicoObjetivo: publico,
        tonoMarca: tono,
        ubicacion,
        brandColors,
        socialPlatforms,
        yearsInActivity,
        yearlyRevenue,
        numberEmployees,
        whatsappMessage,
      });
      if (!res.success) {
        setError(res.error);
        return;
      }
      router.refresh();
      if (res.warning) {
        // Guardó como Fase 1: avisar y dejar la ficha abierta para leerlo.
        setNotice(res.warning);
        setPhase2Ready(false);
        return;
      }
      onClose();
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 shadow-2xl">
        <div className="flex items-start justify-between mb-1">
          <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
            Ficha de {clientName}
          </h3>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            aria-label="Cerrar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
          El nicho y estos datos alimentan las propuestas con IA de mail y
          WhatsApp para este cliente.
        </p>

        {error && (
          <div className="p-3 mb-4 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs">
            {error}
          </div>
        )}

        {notice && (
          <div className="p-3 mb-4 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs">
            {notice}
          </div>
        )}
        {!loading && !phase2Ready && !notice && (
          <div className="p-3 mb-4 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs">
            Falta pegar el SQL de la Fase 2 en Supabase: por ahora la ficha
            guarda como en la Fase 1 y los campos nuevos de abajo aún no se
            persisten.
          </div>
        )}

        {loading ? (
          <div className="flex items-center gap-2 text-sm text-slate-500 py-8">
            <Loader2 className="w-4 h-4 animate-spin" /> Cargando ficha…
          </div>
        ) : (
          <div className="space-y-4">
            <div>
              <label className={labelClass}>Tipo de negocio / nicho</label>
              <NicheSelect sector={sector} onChange={setSector} />
            </div>
            <div>
              <label className={labelClass}>Propuesta de valor</label>
              <textarea
                rows={2}
                value={propuesta}
                onChange={(e) => setPropuesta(e.target.value)}
                placeholder="Qué hace bien este negocio y por qué elegirlo"
                className={inputClass}
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={labelClass}>Público objetivo</label>
                <input
                  type="text"
                  value={publico}
                  onChange={(e) => setPublico(e.target.value)}
                  placeholder="Ej. adultos 30-50 de la zona"
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Tono de marca</label>
                <input
                  type="text"
                  value={tono}
                  onChange={(e) => setTono(e.target.value)}
                  placeholder="Ej. profesional y cercano"
                  className={inputClass}
                />
              </div>
            </div>
            <div>
              <label className={labelClass}>Ubicación</label>
              <input
                type="text"
                value={ubicacion}
                onChange={(e) => setUbicacion(e.target.value)}
                placeholder="Ej. Guadalajara, Jalisco"
                className={inputClass}
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={labelClass}>Colores de marca</label>
                <input type="text" value={brandColors} onChange={(e) => setBrandColors(e.target.value)} placeholder="#0a1931, #00d4ff" className={inputClass} />
              </div>
              <div>
                <label className={labelClass}>Redes sociales</label>
                <input type="text" value={socialPlatforms} onChange={(e) => setSocialPlatforms(e.target.value)} placeholder="instagram, facebook, tiktok" className={inputClass} />
              </div>
              <div>
                <label className={labelClass}>Años en actividad</label>
                <input type="number" min="0" value={yearsInActivity} onChange={(e) => setYearsInActivity(e.target.value)} placeholder="Ej. 5" className={inputClass} />
              </div>
              <div>
                <label className={labelClass}>Número de empleados</label>
                <input type="number" min="0" value={numberEmployees} onChange={(e) => setNumberEmployees(e.target.value)} placeholder="Ej. 12" className={inputClass} />
              </div>
            </div>
            <div>
              <label className={labelClass}>Ingresos anuales</label>
              <input type="text" value={yearlyRevenue} onChange={(e) => setYearlyRevenue(e.target.value)} placeholder="Ej. $1-5 MDP" className={inputClass} />
            </div>
            <div>
              <div className="flex items-center justify-between">
                <label className={labelClass}>
                  Mensaje de WhatsApp de este cliente
                </label>
                <button
                  type="button"
                  onClick={() => setWhatsappMessage('')}
                  className="text-[11px] font-medium text-indigo-600 hover:text-indigo-800 dark:text-indigo-400"
                >
                  Usar default
                </button>
              </div>
              <textarea
                rows={3}
                value={whatsappMessage}
                onChange={(e) => setWhatsappMessage(e.target.value)}
                placeholder={defaultWhatsAppTemplate()}
                className={inputClass}
              />
              <p className="text-[11px] text-slate-400 mt-1">
                Vacío = se usa el mensaje default del sistema. Variables:{' '}
                {'{negocio}'} o {'{nombre}'} (destinatario), {'{cliente}'},{' '}
                {'{nicho}'}.
              </p>
            </div>

            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={onClose}
                disabled={isPending}
                className="px-3.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSave}
                disabled={isPending}
                className="flex items-center gap-2 px-4 py-2 text-xs font-medium bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg transition disabled:opacity-50"
              >
                {isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Guardar ficha
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
