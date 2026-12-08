'use client';

import React, { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { saveConversionRules } from '@/app/actions/tracking-conversion-rules';
import type {
  ConversionMatchMode,
  ConversionRule,
  ConversionRuleType,
} from '@/lib/tracking/conversion-rules';
import { Target, Plus, Trash2, Loader2, Check } from 'lucide-react';

interface ConversionRulesProps {
  sites: Array<{ id: string; domain: string }>;
  initialRulesBySite: Record<string, ConversionRule[]>;
}

const TYPE_LABELS: Record<ConversionRuleType, string> = {
  page: 'Página visitada',
  form: 'Envío de formulario',
  click: 'Clic',
};

const VALUE_PLACEHOLDERS: Record<ConversionRuleType, string> = {
  page: 'Ej. /gracias o /checkout/success',
  form: 'Ej. registro, #form-compra o * para cualquier formulario',
  click: 'Ej. Comprar ahora, /checkout o #btn-pagar',
};

const inputClass =
  'w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-transparent focus:ring-2 focus:ring-indigo-500 focus:outline-none';

export function ConversionRules({ sites, initialRulesBySite }: ConversionRulesProps) {
  const router = useRouter();
  const [siteId, setSiteId] = useState(sites[0]?.id || '');
  const [rulesBySite, setRulesBySite] =
    useState<Record<string, ConversionRule[]>>(initialRulesBySite);
  const [name, setName] = useState('');
  const [type, setType] = useState<ConversionRuleType>('page');
  const [match, setMatch] = useState<ConversionMatchMode>('contains');
  const [value, setValue] = useState('');
  const [conversionValue, setConversionValue] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const rules = useMemo(
    () => rulesBySite[siteId] || [],
    [rulesBySite, siteId]
  );

  if (sites.length === 0) return null;

  const persist = (nextRules: ConversionRule[]) => {
    setError(null);
    setMessage(null);
    startTransition(async () => {
      const res = await saveConversionRules({ siteId, rules: nextRules });
      if (!res.success) {
        setError(res.error || 'Error al guardar las reglas.');
        return;
      }
      setRulesBySite((prev) => ({ ...prev, [siteId]: res.rules }));
      setMessage('Reglas de conversión guardadas.');
      router.refresh();
    });
  };

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!value.trim()) return;
    const parsedValue = conversionValue.trim()
      ? Number(conversionValue)
      : null;
    const rule: ConversionRule = {
      id: `rule-${Date.now()}`,
      name: name.trim() || 'Conversión',
      type,
      match,
      value: value.trim(),
      conversionValue:
        parsedValue != null && Number.isFinite(parsedValue) && parsedValue >= 0
          ? parsedValue
          : null,
      enabled: true,
    };
    setName('');
    setValue('');
    setConversionValue('');
    persist([...rules, rule]);
  };

  const handleDelete = (ruleId: string) => {
    persist(rules.filter((rule) => rule.id !== ruleId));
  };

  const handleToggle = (ruleId: string) => {
    persist(
      rules.map((rule) =>
        rule.id === ruleId ? { ...rule, enabled: !rule.enabled } : rule
      )
    );
  };

  return (
    <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm space-y-4">
      <div className="flex items-start gap-2">
        <Target className="w-5 h-5 text-emerald-600 mt-0.5" />
        <div>
          <h2 className="font-semibold text-base text-slate-900 dark:text-slate-100">
            Etiqueta de conversión
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-2xl">
            Indica qué página o acción del sitio cuenta como conversión. El
            pixel capta visitas, envíos de formularios propios y clics; si la
            acción cumple una regla, se registra como conversión y se suma en
            las métricas de abajo.
          </p>
        </div>
      </div>

      {sites.length > 1 && (
        <div className="max-w-sm">
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
            Sitio
          </label>
          <select
            value={siteId}
            onChange={(e) => setSiteId(e.target.value)}
            className={inputClass}
          >
            {sites.map((site) => (
              <option key={site.id} value={site.id}>
                {site.domain}
              </option>
            ))}
          </select>
        </div>
      )}

      {error && (
        <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs">
          {error}
        </div>
      )}
      {message && (
        <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs flex items-center gap-1.5">
          <Check className="w-3.5 h-3.5" /> {message}
        </div>
      )}

      {rules.length > 0 ? (
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {rules.map((rule) => (
            <li
              key={rule.id}
              className="py-2.5 flex flex-wrap items-center gap-2 text-sm"
            >
              <span className="font-semibold text-slate-800 dark:text-slate-100">
                {rule.name}
              </span>
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                {TYPE_LABELS[rule.type]}
              </span>
              <span className="text-xs text-slate-500 font-mono">
                {rule.match === 'equals'
                  ? 'es igual a'
                  : rule.match === 'starts_with'
                    ? 'empieza con'
                    : 'contiene'}{' '}
                {rule.value}
              </span>
              {rule.conversionValue != null && (
                <span className="text-xs text-slate-500">
                  Valor: {rule.conversionValue}
                </span>
              )}
              <span className="flex-1" />
              <label className="flex items-center gap-1.5 text-xs text-slate-500">
                <input
                  type="checkbox"
                  checked={rule.enabled}
                  disabled={isPending}
                  onChange={() => handleToggle(rule.id)}
                />
                Activa
              </label>
              <button
                type="button"
                disabled={isPending}
                onClick={() => handleDelete(rule.id)}
                className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg transition disabled:opacity-50"
                aria-label={`Eliminar regla ${rule.name}`}
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-slate-400">
          Sin reglas todavía: las visitas se registran, pero nada cuenta como
          conversión salvo que el sitio llame a{' '}
          <code className="font-mono">slt.track(&apos;conversion&apos;)</code>.
        </p>
      )}

      <form
        onSubmit={handleAdd}
        className="grid grid-cols-1 md:grid-cols-6 gap-3 items-end"
      >
        <div className="md:col-span-1">
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
            Nombre
          </label>
          <input
            type="text"
            placeholder="Ej. Registro"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={inputClass}
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
            Acción
          </label>
          <select
            value={type}
            onChange={(e) => setType(e.target.value as ConversionRuleType)}
            className={inputClass}
          >
            <option value="page">Página visitada</option>
            <option value="form">Envío de formulario</option>
            <option value="click">Clic</option>
          </select>
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
            Coincidencia
          </label>
          <select
            value={match}
            onChange={(e) => setMatch(e.target.value as ConversionMatchMode)}
            className={inputClass}
          >
            <option value="contains">Contiene</option>
            <option value="equals">Es igual a</option>
            <option value="starts_with">Empieza con</option>
          </select>
        </div>
        <div className="md:col-span-2">
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
            Página o acción *
          </label>
          <input
            type="text"
            required
            placeholder={VALUE_PLACEHOLDERS[type]}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            className={inputClass}
          />
        </div>
        <div className="flex gap-2">
          <div className="flex-1">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Valor
            </label>
            <input
              type="number"
              min="0"
              step="any"
              placeholder="Opcional"
              value={conversionValue}
              onChange={(e) => setConversionValue(e.target.value)}
              className={inputClass}
            />
          </div>
          <button
            type="submit"
            disabled={isPending}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium transition shadow-sm disabled:opacity-50 self-end"
          >
            {isPending ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Plus className="w-4 h-4" />
            )}
            Agregar
          </button>
        </div>
      </form>
    </div>
  );
}
