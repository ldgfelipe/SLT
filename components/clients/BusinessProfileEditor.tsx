'use client';

import React, { useState, useTransition, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { Save, Loader2, XCircle, CheckCircle, AlertCircle, Info } from 'lucide-react';

interface BusinessProfileEditorProps {
  clientId: string;
  open: boolean;
  setOpen: (open: boolean) => void;
}

interface BusinessProfileFormValues {
  sector: string;
  servicios_principales: string[];
  propuesta_de_valor: string;
  diferenciadores: string[];
  publico_objetivo: string;
  ubicacion: string;
  idioma: string;
  tono_marca: string;
  sitio_web_url: string;
  paginas_destino: { nombre: string; url: string; objetivo: string; oferta: string }[];
  competidores: string[];
  objetivo_principal: 'trafico_a_funnel' | 'aumentar_presencia_de_marca' | 'leads' | 'ventas';
  objetivo_mensual_leads: number;
  presupuesto_tiempo_semanal: string;
  palabras_clave: string[];
  temas_prohibidos: string[];
}

export function BusinessProfileEditor({ clientId, open, setOpen }: BusinessProfileEditorProps) {
  const router = useRouter();
  const [form, setForm] = useState<BusinessProfileFormValues>({
    sector: '',
    servicios_principales: [],
    propuesta_de_valor: '',
    diferenciadores: [],
    publico_objetivo: '',
    ubicacion: '',
    idioma: 'es-MX',
    tono_marca: 'profesional',
    sitio_web_url: '',
    paginas_destino: [],
    competidores: [],
    objetivo_principal: 'trafico_a_funnel',
    objetivo_mensual_leads: 0,
    presupuesto_tiempo_semanal: '',
    palabras_clave: [],
    temas_prohibidos: [],
  });
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const handleSave = async () => {
    setIsSaving(true);
    setError(null);
    try {
      // TODO: Llamar al API para guardar el perfil de negocio
      // Por ahora, simular y cerrar
      setIsSaving(false);
      setOpen(false);
      router.refresh();
    } catch (err) {
      console.error('Error guardando perfil:', err);
      setError('Error al guardar el perfil. Inténtalo de nuevo.');
      setIsSaving(false);
    }
  };

  const handleCancel = () => {
    setOpen(false);
  };

  return (
    <div className="fixed inset-0 z-[1001] flex items-center justify-center bg-black/80 backdrop-blur-sm">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-md w-full p-6 shadow-2xl animate-in fade-in">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
            Perfil de Negocio
          </h3>
          <button onClick={() => setOpen(false)} className="text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg p-1">
            <XCircle className="h-4 w-4" />
          </button>
        </div>

        {error && (
          <div className="p-3 mb-4 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs">
            {error}
          </div>
        )}

        <p className="text-sm text-slate-500 dark:text-slate-400 mb-4">
          Completa los datos de tu negocio. Esto será la fuente de verdad para todas las generaciones de contenido de IA.
        </p>

        <form className="space-y-4" onSubmit={async (e: React.FormEvent) => {
          e.preventDefault();
          await handleSave();
        }}>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                Sector
              </label>
              <input
                type="text"
                value={form.sector}
                onChange={(e) => setForm(prev => ({ ...prev, sector: e.target.value }))}
                placeholder="Ej. Inmobiliaria, Restaurante, Consultoría"
                className="w-full rounded border border-slate-300 dark:border-slate-700 px-3 py-2 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                disabled={isSaving}
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                Objetivo Principal
              </label>
              <select
                value={form.objetivo_principal}
                onChange={(e) => setForm(prev => ({ ...prev, objetivo_principal: e.target.value as any }))}
                className="w-full rounded border border-slate-300 dark:border-slate-700 px-3 py-2 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                disabled={isSaving}
              >
                <option value="trafico_a_funnel">Tráfico a Funnel</option>
                <option value="aumentar_presencia_de_marca">Aumentar Presencia de Marca</option>
                <option value="leads">Leads</option>
                <option value="ventas">Ventas</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                Servicios Principales
              </label>
              <div className="space-y-2">
                <label className="flex items-center gap-2 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800">
                  <input
                    type="checkbox"
                    checked={form.servicios_principales.includes('retail')}
                    onChange={(e) => setForm(prev => ({ ...prev, servicios_principales: e.target.checked ? [...prev.servicios_principales, 'retail'] : prev.servicios_principales.filter((s: string) => s !== 'retail') }))}
                    className="rounded border-slate-600"
                  />
                  <span className="text-sm">Retail / Comercio</span>
                </label>
                <label className="flex items-center gap-2 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800">
                  <input
                    type="checkbox"
                    checked={form.servicios_principales.includes('service')}
                    onChange={(e) => setForm(prev => ({ ...prev, servicios_principales: e.target.checked ? [...prev.servicios_principales, 'service'] : prev.servicios_principales.filter((s: string) => s !== 'service') }))}
                    className="rounded border-slate-600"
                  />
                  <span className="text-sm">Servicios</span>
                </label>
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                Objetivo Mensual Leads
              </label>
              <input
                type="number"
                value={form.objetivo_mensual_leads}
                onChange={(e) => setForm(prev => ({ ...prev, objetivo_mensual_leads: Number(e.target.value) }))}
                min="0"
                className="w-full rounded border border-slate-300 dark:border-slate-700 px-3 py-2 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                disabled={isSaving}
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              Público Objetivo
              <span className="text-xs text-slate-500">(descripción breve)</span>
            </label>
            <textarea
              value={form.publico_objetivo}
              onChange={(e) => setForm(prev => ({ ...prev, publico_objetivo: e.target.value }))}
              rows={3}
              className="w-full rounded border border-slate-300 dark:border-slate-700 px-3 py-2 focus:ring-2 focus:ring-indigo-500 focus:outline-none resize-y"
              disabled={isSaving}
              placeholder="Ej. Mujeres 25-40 años en CDMX interesadas en moda sostenible"
            ></textarea>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              Ubicación Geográfica
            </label>
            <input
              value={form.ubicacion}
              onChange={(e) => setForm(prev => ({ ...prev, ubicacion: e.target.value }))}
              placeholder="Ej. Ciudad de México, México"
              className="w-full rounded border border-slate-300 dark:border-slate-700 px-3 py-2 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
              disabled={isSaving}
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              Idioma
            </label>
            <select
              value={form.idioma}
              onChange={(e) => setForm(prev => ({ ...prev, idioma: e.target.value }))}
              className="w-full rounded border border-slate-300 dark:border-slate-700 px-3 py-2 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
              disabled={isSaving}
            >
              <option value="es-MX">Español (México)</option>
              <option value="en">English</option>
              <option value="pt-BR">Português (Brasil)</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              Tono de Marca
            </label>
            <select
              value={form.tono_marca}
              onChange={(e) => setForm(prev => ({ ...prev, tono_marca: e.target.value }))}
              className="w-full rounded border border-slate-300 dark:border-slate-700 px-3 py-2 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
              disabled={isSaving}
            >
              <option value="profesional">Profesional</option>
              <option value=" cercano">Cercano / Tratengal</option>
              <option value=" técnico">Técnico / Expert</option>
              <option value=" divertido">Divertido / Entretenido</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              Sitio Web URL
            </label>
            <input
              value={form.sitio_web_url}
              onChange={(e) => setForm(prev => ({ ...prev, sitio_web_url: e.target.value }))}
              placeholder="https://www.ejemplo.com"
              className="w-full rounded border border-slate-300 dark:border-slate-700 px-3 py-2 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
              disabled={isSaving}
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              Páginas de Destino (Funnels)
              <span className="text-xs text-slate-500">(agrega nombre, url, objetivo, oferta)</span>
            </label>
            <div className="space-y-2">
              {form.paginas_destino.map((p, i) => (
                <div key={i} className="rounded border border-slate-300 dark:border-slate-700 p-2">
                  <input
                    value={p.nombre}
                    onChange={(e) => {
      const nuevas = [...form.paginas_destino];
      nuevas[i] = { ...p, nombre: e.target.value };
      setForm(prev => ({ ...prev, paginas_destino: nuevas }));
    }}
                    placeholder="Nombre del funnel"
                    className="w-full rounded border border-slate-300 dark:border-slate-700 px-2 py-1 focus:ring-1 focus:ring-indigo-500 text-sm"
                  />
                  <input
                    value={p.url}
                    onChange={(e) => {
      const nuevas = [...form.paginas_destino];
      nuevas[i] = { ...p, url: e.target.value };
      setForm(prev => ({ ...prev, paginas_destino: nuevas }));
    }}
                    placeholder="https://ejemplo.com"
                    type="url"
                    className="w-full mt-1 rounded border border-slate-300 dark:border-slate-700 px-2 py-1 text-sm focus:ring-1 focus:ring-indigo-500"
                  />
                  <input
                    value={p.objetivo}
                    onChange={(e) => {
      const nuevas = [...form.paginas_destino];
      nuevas[i] = { ...p, objetivo: e.target.value };
      setForm(prev => ({ ...prev, paginas_destino: nuevas }));
    }}
                    placeholder="tráfico | leads | ventas | marca"
                    className="w-full mt-1 rounded border border-slate-300 dark:border-slate-700 px-2 py-1 text-sm focus:ring-1 focus:ring-indigo-500"
                  />
                  <input
                    value={p.oferta}
                    onChange={(e) => {
      const nuevas = [...form.paginas_destino];
      nuevas[i] = { ...p, oferta: e.target.value };
      setForm(prev => ({ ...prev, paginas_destino: nuevas }));
    }}
                    placeholder="Tu oferta o llamada a la acción"
                    className="w-full mt-1 rounded border border-slate-300 dark:border-slate-700 px-2 py-1 text-sm focus:ring-1 focus:ring-indigo-500"
                  />
                  <button
                    type="button"
                    onClick={() => {
      const nuevas = [...form.paginas_destino];
      nuevas.splice(i, 1);
      setForm(prev => ({ ...prev, paginas_destino: nuevas }));
    }}
                    className="mt-1 text-xs text-rose-600 hover:bg-rose-100 dark:hover:bg-rose-900 rounded p-1">
                    Quitar
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={() => {
      const nuevas = [...form.paginas_destino];
      nuevas.push({ nombre: '', url: '', objetivo: 'leads', oferta: '' });
      setForm(prev => ({ ...prev, paginas_destino: nuevas }));
    }}
                className="mt-1 text-sm text-indigo-600 hover:bg-indigo-100 dark:hover:bg-indigo-900 rounded px-2 py-1 añadir-funnel">
                Añadir otro funnel
              </button>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              Competidores (URLs o @usuarios, opcional)
            </label>
            <textarea
              value={form.competidores}
              onChange={(e) => setForm(prev => ({ ...prev, competidores: e.target.value.split('\n').filter((s: string) => s.trim()).map((s: string) => s.trim()) }))}
              rows={3}
              className="w-full rounded border border-slate-300 dark:border-slate-700 px-3 py-2 focus:ring-2 focus:ring-indigo-500 focus:outline-none resize-y"
              disabled={isSaving}
              placeholder="Ej. @competidor1, https://competidor.com"
            ></textarea>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              Palabras Clave
              <span className="text-xs text-slate-500">(separadas por coma)</span>
            </label>
            <input
              value={form.palabras_clave.join(', ')}
              onChange={(e) => setForm(prev => ({ ...prev, palabras_clave: e.target.value.split(',').filter((s: string) => s.trim()).map((s: string) => s.trim()) }))}
              placeholder="Ej. moda sostenible, diseño interior, lujo accesible"
              className="w-full rounded border border-slate-300 dark:border-slate-700 px-3 py-2 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
              disabled={isSaving}
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              Temas Prohibidos
              <span className="text-xs text-slate-500">(separados por coma)</span>
            </label>
            <textarea
              value={form.temas_prohibidos.join(', ')}
              onChange={(e) => setForm(prev => ({ ...prev, temas_prohibidos: e.target.value.split(',').filter((s: string) => s.trim()).map((s: string) => s.trim()) }))}
              rows={3}
              className="w-full rounded border border-slate-300 dark:border-slate-700 px-3 py-2 focus:ring-2 focus:ring-indigo-500 focus:outline-none resize-y"
              disabled={isSaving}
              placeholder="Ej. descuentos agresivos, lenguaje político"
            ></textarea>
          </div>

          <div className="flex gap-3">
            <button
              type="button"
              onClick={handleCancel}
              disabled={isSaving}
              className="flex-1 py-2 bg-slate-600 text-white text-sm rounded hover:bg-slate-800 dark:hover:bg-slate-700 transition disabled:opacity-50">
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="flex-1 py-2 bg-indigo-600 text-white text-sm rounded hover:bg-indigo-700 dark:hover:bg-indigo-800 transition">
              <Loader2 className="h-4 w-4 animate-spin me-2" /> Guardar Perfil
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}