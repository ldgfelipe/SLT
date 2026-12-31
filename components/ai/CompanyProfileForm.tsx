'use client';

import React, { useState, useEffect } from 'react';
import { X, Loader2, AlertCircle } from 'lucide-react';
import { usePathname } from 'next/navigation';
import { NICHOS } from '@/lib/nichos';

interface CompanyProfileFormProps {
  open: boolean;
  onClose: () => void;
  clientId?: string;
  isRoot?: boolean;
}

export interface CompanyProfileData {
  business_name: string;
  category: string;
  description: string;
  target_audience: string;
  competitors: string;
  brand_colors: string;
  tone: string;
  years_in_activity?: number;
  main_objectives: string;
  unique_value_proposition: string;
  geographic_location: string;
  social_platforms: string[];
  yearly_revenue?: string;
  number_employees?: number;
  [key: string]: any; // Permite acceso dinámico como profile[field.key]
}

interface StepField {
  key: string;
  label: string;
  type: 'text' | 'select' | 'textarea';
  required?: boolean;
  placeholder?: string;
  options?: string[];
}

export function CompanyProfileForm({
  open,
  onClose,
  clientId,
  isRoot,
}: CompanyProfileFormProps) {
  const pathname = usePathname();
  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [profile, setProfile] = useState<CompanyProfileData>({
    business_name: '',
    category: '',
    description: '',
    target_audience: '',
    competitors: '',
    brand_colors: '#0a1931, #00d4ff',
    tone: 'Profesional',
    years_in_activity: undefined,
    main_objectives: '',
    unique_value_proposition: '',
    geographic_location: '',
    social_platforms: ['instagram', 'facebook'],
    yearly_revenue: undefined,
    number_employees: undefined,
  } as CompanyProfileData);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSaveProfile = async () => {
    if (!profile.business_name || !String(profile.business_name).trim()) {
      setError('El nombre del negocio es requerido.');
      setStep(1);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const response = await fetch('/api/ai-agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'save_business_profile',
          ...profile,
          client_id: clientId,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data.error || 'Error al guardar el perfil.');
        setSaving(false);
        return;
      }
      setSaving(false);
      onClose();
      alert('Perfil guardado exitosamente');
    } catch (err) {
      console.error('Error al guardar el perfil:', err);
      setError('Error de conexión al guardar el perfil.');
      setSaving(false);
    }
  };

  const nextStep = () => {
    if (step < 5) setStep((step + 1) as 1 | 2 | 3 | 4 | 5);
  };

  const prevStep = () => {
    if (step > 1) setStep((step - 1) as 1 | 2 | 3 | 4 | 5);
  };

  const steps: StepField[][] = [
    [
      { key: 'business_name', label: 'Nombre', type: 'text', required: true, placeholder: 'Nombre del negocio' },
      { key: 'category', label: 'Nicho / categoría del ramo', type: 'select', required: true },
      { key: 'years_in_activity', label: 'Años', type: 'text', placeholder: 'Años en actividad' },
    ],
    [
      { key: 'description', label: 'Descripción', type: 'textarea', required: true, placeholder: 'Descripción' },
      { key: 'target_audience', label: 'Audiencia', type: 'text', required: true, placeholder: 'Audiencia objetivo' },
    ],
    [
      { key: 'competitors', label: 'Competidores', type: 'text', required: true, placeholder: 'Competidores' },
      { key: 'brand_colors', label: 'Colores', type: 'text', placeholder: 'Colores marca' },
    ],
    [
      { key: 'tone', label: 'Tono', type: 'select', required: true, options: ['Profesional', 'Amigable', 'Creativo', 'Divertido', 'Serio'] },
      { key: 'unique_value_proposition', label: 'Propuesta Valor', type: 'textarea', required: true, placeholder: 'Propuesta de valor' },
    ],
    [
      { key: 'geographic_location', label: 'Ubicación', type: 'text', required: true, placeholder: 'Ubicación' },
      { key: 'social_platforms', label: 'Plataformas', type: 'select', required: true, options: ['Instagram', 'Facebook', 'TikTok', 'LinkedIn', 'X', 'YouTube'] },
      { key: 'yearly_revenue', label: 'Ingresos', type: 'text', placeholder: 'Ingresos anuales' },
      { key: 'number_employees', label: 'Empleados', type: 'text', placeholder: 'Número de empleados' },
    ],
  ];

  // Precargar el perfil guardado al abrir el formulario
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const loadProfile = async () => {
      setLoading(true);
      setError(null);
      try {
        const response = await fetch('/api/ai-agent', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'get_business_profile', client_id: clientId }),
        });
        const data = await response.json();
        if (cancelled) return;
        if (response.ok) {
          const p = data.profile;
          setProfile((prev) => ({
            ...prev,
            business_name: data.business_name || prev.business_name,
            category: p?.sector || prev.category,
            description: p?.propuesta_de_valor || prev.description,
            target_audience: p?.publico_objetivo || prev.target_audience,
            competitors: Array.isArray(p?.competidores) ? p.competidores.join(', ') : prev.competitors,
            tone: p?.tono_marca || prev.tone,
            main_objectives: p?.objetivo_principal || prev.main_objectives,
            unique_value_proposition: p?.propuesta_de_valor || prev.unique_value_proposition,
            geographic_location: p?.ubicacion || prev.geographic_location,
            brand_colors: Array.isArray(p?.brand_colors) && p.brand_colors.length > 0
              ? p.brand_colors.join(', ')
              : prev.brand_colors,
            social_platforms: Array.isArray(p?.social_platforms) && p.social_platforms.length > 0
              ? p.social_platforms
              : prev.social_platforms,
            years_in_activity: p?.years_in_activity ?? prev.years_in_activity,
            yearly_revenue: p?.yearly_revenue || prev.yearly_revenue,
            number_employees: p?.number_employees ?? prev.number_employees,
          }));
        }
      } catch (err) {
        console.error('Error cargando el perfil de empresa:', err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    loadProfile();
    return () => {
      cancelled = true;
    };
  }, [open, clientId]);

  const fieldValue = (field: StepField): string => {
    const value = profile[field.key];
    if (Array.isArray(value)) return value[0] || '';
    return value ?? '';
  };

  const handleFieldChange = (field: StepField, value: string) => {
    if (field.key === 'social_platforms') {
      setProfile((prev) => ({ ...prev, social_platforms: value ? [value.toLowerCase()] : [] }));
    } else {
      setProfile((prev) => ({ ...prev, [field.key]: value }));
    }
  };

  return (
    <div className="fixed inset-0 z-[1001] flex items-center justify-center bg-black/80 backdrop-blur-sm">
      <div className="w-full max-w-md bg-[#0a1931] rounded-2xl border border-white/10 shadow-2xl max-h-screen overflow-y-auto p-4">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-xl font-bold text-white">Perfil Empresa</h2>
          <button onClick={onClose} className="text-slate-400 hover:text-white">
            <X className="h-5 w-5" />
          </button>
        </div>

        {loading && (
          <p className="flex items-center gap-2 text-sm text-slate-400 mb-3">
            <Loader2 className="h-4 w-4 animate-spin" /> Cargando perfil...
          </p>
        )}

        {error && (
          <p className="flex items-start gap-2 text-sm text-red-400 bg-red-500/10 border border-red-500/20 rounded-lg px-3 py-2 mb-3">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" /> {error}
          </p>
        )}

        <div className="space-y-3">
          {steps[step - 1].map((field) => (
            <div key={field.key} className="space-y-1">
              <label className="text-sm text-slate-300">
                {field.label}{field.required && <span className="text-red-500"> *</span>}
              </label>
              {field.type === 'select' ? (
                <select
                  value={fieldValue(field)}
                  onChange={(e) => handleFieldChange(field, e.target.value)}
                  required={field.required}
                  className="w-full rounded border border-white/10 px-2 py-1 bg-[#0c1f3d] text-sm text-white"
                >
                  <option value="">Selecciona</option>
                  {field.key === 'category' ? (
                    <>
                      {fieldValue(field) &&
                        !NICHOS.some(
                          (n) => `${n.group} / ${n.label}` === fieldValue(field)
                        ) && (
                          <option value={fieldValue(field)}>
                            {fieldValue(field)} (actual)
                          </option>
                        )}
                      {Array.from(
                        NICHOS.reduce((map, n) => {
                          const list = map.get(n.group) || [];
                          list.push(n);
                          map.set(n.group, list);
                          return map;
                        }, new Map<string, typeof NICHOS>()).entries()
                      ).map(([group, nichos]) => (
                        <optgroup key={group} label={group}>
                          {nichos.map((n) => (
                            <option
                              key={n.key}
                              value={`${n.group} / ${n.label}`}
                            >
                              {n.label}
                            </option>
                          ))}
                        </optgroup>
                      ))}
                    </>
                  ) : (
                    field.options?.map((option) => (
                      <option key={option} value={option}>{option}</option>
                    ))
                  )}
                </select>
              ) : field.type === 'textarea' ? (
                <textarea
                  value={fieldValue(field)}
                  onChange={(e) => handleFieldChange(field, e.target.value)}
                  placeholder={field.placeholder}
                  required={field.required}
                  rows={3}
                  className="w-full rounded border border-white/10 px-2 py-1 bg-[#0c1f3d] text-sm text-white placeholder:text-slate-500 resize-y"
                />
              ) : (
                <input
                  type={field.type}
                  value={fieldValue(field)}
                  onChange={(e) => handleFieldChange(field, e.target.value)}
                  placeholder={field.placeholder}
                  required={field.required}
                  className="w-full rounded border border-white/10 px-2 py-1 bg-[#0c1f3d] text-sm text-white placeholder:text-slate-500"
                />
              )}
              {field.required && !fieldValue(field) && (
                <p className="text-xs text-red-500">Requerido</p>
              )}
            </div>
          ))}
        </div>

        <div className="flex gap-2 mt-4">
          <button onClick={prevStep} disabled={step === 1} className="flex-1 py-1 bg-slate-600 text-white text-sm rounded">Anterior</button>
          <button
            onClick={step < 5 ? nextStep : handleSaveProfile}
            disabled={saving || loading}
            className="flex-1 py-1 bg-cyan-600 text-white text-sm rounded hover:bg-cyan-500 transition disabled:opacity-60"
          >
            {saving ? 'Guardando...' : step < 5 ? 'Siguiente' : 'Guardar'}
          </button>
        </div>
      </div>
    </div>
  );
}
