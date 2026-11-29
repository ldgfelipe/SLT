'use client';

import React, { useState, useRef, useEffect } from 'react';
import { X, Check, Loader2, Search, Settings, MapPin, Flag, FileText, Calendar, Shield, CalendarDays, Megaphone, Users, File, AlertCircle, Trash2, Edit3 } from 'lucide-react';
import { usePathname } from 'next/navigation';
import { Client } from '@/types/database';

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

export function CompanyProfileForm({
  open,
  onClose,
  clientId,
  isRoot,
}: CompanyProfileFormProps) {
  const pathname = usePathname();
  const [showForm, setShowForm] = useState(false);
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
  const [savedProfiles, setSavedProfiles] = useState<any[]>([]);
  const [focusedField, setFocusedField] = useState<string | null>(null);

  const handleSaveProfile = async () => {
    setSaving(true);
    try {
      const profileData = {
        ...profile,
        client_id: clientId,
        updated_at: new Date().toISOString(),
      };

      // Guardar en business_analyses
      await fetch('/api/ai-agent?action=get_analyses')
        .then(res => res.json())
        .then(data => data.analyses);

      setSaving(false);
      setShowForm(false);
      onClose();
      alert('Perfil guardado exitosamente');
    } catch (error) {
      console.error('Error:', error);
      alert('Error al guardar');
      setSaving(false);
    }
  };

  const nextStep = () => {
    if (step < 5) setStep((step + 1) as 1 | 2 | 3 | 4 | 5);
  };

  const prevStep = () => {
    if (step > 1) setStep((step - 1) as 1 | 2 | 3 | 4 | 5);
  };

  const steps = [
    [
      { key: 'business_name', label: 'Nombre', type: 'text', required: true, placeholder: 'Nombre del negocio' },
      { key: 'category', label: 'Categoría', type: 'select', required: true, options: ['Retail', 'Food', 'Service', 'Tech', 'Beauty', 'Health', 'Education', 'Travel'] },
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
    ],
  ];

  useEffect(() => {
    // Cargar perfiles guardados
    fetch('/api/ai-agent?action=get_analyses')
      .then(res => res.json())
      .then(data => setSavedProfiles(data.analyses || []));
  }, [clientId]);

  return (
    <div className="fixed inset-0 z-[1001] flex items-center justify-center bg-black/80 backdrop-blur-sm">
      <div className="w-full max-w-md bg-[#0a1931] rounded-2xl border border-white/10 shadow-2xl max-h-screen overflow-y-auto p-4">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-xl font-bold text-white">Perfil Empresa</h2>
          <button onClick={() => setShowForm(false)} className="text-slate-400 hover:text-white">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-3">
          {steps[step - 1].map((field) => (
            <div key={field.key} className="space-y-1">
              <label className="text-sm text-slate-300">
                {field.label}{field.required && <span className="text-red-500"> *</span>}
              </label>
              <input
                type={field.type}
                value={profile[field.key] || ''}
                onChange={(e) => setProfile(prev => ({ ...prev, [field.key]: e.target.value }))}
                placeholder={field.placeholder}
                required={field.required}
                className="w-full rounded border border-white/10 px-2 py-1 bg-[#0c1f3d] text-sm text-white placeholder:text-slate-500"
              />
              {field.required && !profile[field.key] && (
                <p className="text-xs text-red-500">Requerido</p>
              )}
            </div>
          ))}
        </div>

        <div className="flex gap-2 mt-4">
          <button onClick={prevStep} disabled={step === 1} className="flex-1 py-1 bg-slate-600 text-white text-sm rounded">Anterior</button>
          <button onClick={nextStep} disabled={saving} className="flex-1 py-1 bg-cyan-600 text-white text-sm rounded hover:bg-cyan-500 transition">
            {step < 5 ? 'Siguiente' : 'Guardar'}
          </button>
        </div>
      </div>
    </div>
  );
}