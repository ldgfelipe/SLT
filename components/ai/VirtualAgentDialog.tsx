'use client';

import { useState, useEffect, type ChangeEvent } from 'react';
import { X, Brain, Calendar, Image as ImageIcon, BarChart3, Save, Loader2, Copy, ExternalLink, Check, Settings, User } from 'lucide-react';
import { usePathname } from 'next/navigation';
import type { SocialProvider } from '@/types/database';
import { PROVIDERS, SOCIAL_PROVIDERS } from '@/lib/growth/providers';
import { Client } from '@/types/database';
import { ClientSwitcher } from '@/components/layout/ClientSwitcher';
import { CompanyProfileForm, type CompanyProfileData } from '@/components/ai/CompanyProfileForm';

interface VirtualAgentDialogProps {
  open: boolean;
  onClose: () => void;
  clients?: Client[];
  activeClientId?: string;
  isRoot?: boolean;
}

type ActiveTab = 'analyze' | 'plans' | 'images' | 'profile';

interface BusinessForm {
  business_name: string;
  category: string;
  description: string;
  target_audience: string;
  competitors: string;
  brand_colors: string;
  tone: string;
}

// Capa A1: mini-ficha por competidor — nombre/@ o URL, red(es) y una frase de
// "qué hace bien", escritas por el usuario. No hay búsqueda web (Capa A2).
interface CompetitorProfile {
  name: string;
  handle: string;
  platforms: string;
  notes: string;
}

interface PlanForm {
  name: string;
  duration_weeks: number;
  platforms: SocialProvider[];
  posts_per_week: number;
  business_name: string;
  category: string;
  description: string;
  target_audience: string;
  competitors: string[];
  brand_colors: string[];
  tone: string;
  analysis_id: string;
}

export function VirtualAgentDialog({ 
  open, 
  onClose,
  clients = [],
  activeClientId,
  isRoot = false
}: VirtualAgentDialogProps) {
  const pathname = usePathname();
  const [activeTab, setActiveTab] = useState<ActiveTab>('analyze');
  const [saving, setSaving] = useState(false);
  const [savedAnalysis, setSavedAnalysis] = useState<any>(null);
  const [generatedPlan, setGeneratedPlan] = useState<any>(null);
  const [posts, setPosts] = useState<any[]>([]);
  const [businessForm, setBusinessForm] = useState<BusinessForm>({
    business_name: '',
    category: '',
    description: '',
    target_audience: '',
    competitors: '',
    brand_colors: '#0a1931, #00d4ff',
    tone: 'Profesional'
  });
  
  // NUEVO: Estado del perfil de empresa
  const [showProfileForm, setShowProfileForm] = useState(false);
  const [companyProfile, setCompanyProfile] = useState<CompanyProfileData>({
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
  });
  const [savingProfile, setSavingProfile] = useState(false);
  const [savedProfiles, setSavedProfiles] = useState<any[]>([]);

  const [planForm, setPlanForm] = useState<PlanForm>({
    name: 'Plan de publicación semanal',
    duration_weeks: 1,
    platforms: ['facebook', 'instagram'],
    posts_per_week: 3,
    business_name: '',
    category: '',
    description: '',
    target_audience: '',
    competitors: [],
    brand_colors: ['#0a1931', '#00d4ff'],
    tone: 'Profesional',
    analysis_id: '',
  });

  // Capa A1: fichas de competencia del análisis en curso.
  const [competitorProfiles, setCompetitorProfiles] = useState<CompetitorProfile[]>([]);
  // Botones de cada propuesta: índice copiado / índice con vista previa abierta.
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const [expandedIdx, setExpandedIdx] = useState<number | null>(null);

  // Nombres de competidores derivados de las fichas (o del campo de texto si
  // no hay fichas): es lo que se manda como `competitors` a la API.
  const competitorNames = (): string[] => {
    const fromProfiles = competitorProfiles
      .map((c) => c.name.trim())
      .filter(Boolean);
    if (fromProfiles.length > 0) return fromProfiles;
    return businessForm.competitors.split(',').map((c) => c.trim()).filter(Boolean);
  };

  const updateCompetitorProfiles = (next: CompetitorProfile[]) => {
    setCompetitorProfiles(next);
    setBusinessForm((prev) => ({
      ...prev,
      competitors: next.map((c) => c.name.trim()).filter(Boolean).join(', '),
    }));
  };

  // Al cambiar de ambiente, las propuestas/análisis del cliente anterior no
  // deben guardarse en el nuevo: se limpia el estado del diálogo.
  useEffect(() => {
    setSavedAnalysis(null);
    setGeneratedPlan(null);
    setPosts([]);
    setCompetitorProfiles([]);
    setCopiedIdx(null);
    setExpandedIdx(null);
  }, [activeClientId]);

  useEffect(() => {
    if (open) {
      loadLatestAnalysis();
      loadBusinessProfile();
    }
  }, [open, activeClientId]);

  useEffect(() => {
    if (savedAnalysis) {
      setPlanForm(prev => ({
        ...prev,
        business_name: savedAnalysis.business_name,
        category: savedAnalysis.category,
        description: savedAnalysis.description,
        target_audience: savedAnalysis.target_audience,
        competitors: savedAnalysis.competitors || [],
        brand_colors: savedAnalysis.brand_colors || ['#0a1931', '#00d4ff'],
        tone: savedAnalysis.tone,
        analysis_id: savedAnalysis.id,
      }));
    }
  }, [savedAnalysis]);

  const loadLatestAnalysis = async () => {
    try {
      const response = await fetch('/api/ai-agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'get_analyses', client_id: activeClientId }),
      });
      const data = await response.json();
      // Sin análisis del ambiente activo, no se conserva el de otro cliente.
      const latest = response.ok && data?.analyses?.length > 0 ? data.analyses[0] : null;
      setSavedAnalysis(latest);
      // Mini-fichas guardadas con el análisis (analysis_data.competitor_profiles):
      // al recargar vuelven completas, no solo el nombre. Sin fichas guardadas
      // se deja lo que precargue el perfil de empresa.
      const savedProfiles = latest?.analysis_data?.competitor_profiles;
      if (Array.isArray(savedProfiles) && savedProfiles.length > 0) {
        setCompetitorProfiles(savedProfiles.map((c: any) => ({
          name: String(c?.name || ''),
          handle: String(c?.handle || ''),
          platforms: Array.isArray(c?.platforms) ? c.platforms.join(', ') : String(c?.platforms || ''),
          notes: String(c?.notes || ''),
        })));
      }
    } catch (e) { console.error('Error cargando análisis:', e); }
  };

  // Precarga el formulario de análisis con el perfil guardado de la empresa
  // (Paso 1: business_profiles). Si no hay perfil guardado, se deja el
  // formulario como está; la API pedirá guardar el perfil si falta el nombre.
  const loadBusinessProfile = async () => {
    try {
      const response = await fetch('/api/ai-agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'get_business_profile', client_id: activeClientId }),
      });
      const data = await response.json();
      if (data?.profile || data?.business_name) {
        const p = data.profile || {};
        const savedNames: string[] = Array.isArray(p.competidores) ? p.competidores : [];
        setBusinessForm({
          business_name: data.business_name || '',
          category: p.sector || '',
          description: p.propuesta_de_valor || '',
          target_audience: p.publico_objetivo || '',
          competitors: savedNames.join(', '),
          brand_colors: '#0a1931, #00d4ff',
          tone: p.tono_marca || 'Profesional',
        });
        // Las fichas se precargan solo con el nombre guardado; el usuario
        // completa redes y "qué hace bien" antes de analizar. Si el último
        // análisis ya restauró fichas completas, no se pisan con nombre-solo.
        setCompetitorProfiles((prev: CompetitorProfile[]) =>
          prev.some((c) => c.handle.trim() || c.platforms.trim() || c.notes.trim())
            ? prev
            : savedNames.map((n: string) => ({ name: n, handle: '', platforms: '', notes: '' }))
        );
      }
    } catch (e) { /* sin perfil guardado, el análisis lo indicará */ }
  };

  const handleBusinessSubmit = async () => {
    if (!businessForm.business_name) return;
    setSaving(true);
    try {
      const response = await fetch('/api/ai-agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'analyze_business',
          client_id: activeClientId,
          ...businessForm,
          competitors: competitorNames(),
          competitor_profiles: competitorProfiles.filter((c) => c.name.trim() || c.handle.trim()),
          brand_colors: businessForm.brand_colors.split(',').map(c => c.trim()).filter(Boolean)
        })
      });
      const data = await response.json();
      if (response.ok && data.analysis) {
        setSavedAnalysis(data.analysis);
        // Las mini-fichas se conservan (quedan guardadas en el análisis y
        // sirven para re-analizar sin reescribirlas).
        setBusinessForm({ business_name: '', category: '', description: '', target_audience: '', competitors: competitorNames().join(', '), brand_colors: '#0a1931, #00d4ff', tone: 'Profesional' });
        setActiveTab('plans');
      } else {
        alert(data.error || 'El análisis no se guardó. Inténtalo de nuevo.');
      }
    } catch (e) { alert('Error de conexión'); }
    finally { setSaving(false); }
  };

  const handlePlanSubmit = async () => {
    if (!planForm.name) return;
    setSaving(true);
    try {
      // Primero generar el plan de contenido con IA
      const planResponse = await fetch('/api/ai-agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'generate_content_plan',
          client_id: activeClientId,
          name: planForm.name,
          duration_weeks: planForm.duration_weeks,
          platforms: planForm.platforms,
          posts_per_week: planForm.posts_per_week,
          business_name: planForm.business_name,
          category: planForm.category,
          description: planForm.description,
          target_audience: planForm.target_audience,
          competitors: planForm.competitors || [],
          brand_colors: planForm.brand_colors || ['#0a1931', '#00d4ff'],
          tone: planForm.tone || 'Profesional'
        })
      });
      
      const planData = await planResponse.json();
      
      if (!planResponse.ok) {
        alert(planData.error || 'Error al generar el plan');
        return;
      }

      const newPosts = schedulePosts(planData.plan);
      if (!planData.plan || newPosts.length === 0) {
        alert('El plan no se guardó o no trajo publicaciones. Inténtalo de nuevo.');
        return;
      }
      setGeneratedPlan(planData.plan);

      // Imágenes con los posts recién generados (no con el estado anterior).
      // La llave de OpenAI la lee el servidor; nunca viaja al navegador.
      await generateImages(newPosts);
      
      setActiveTab('images');
      alert('Plan de contenido generado. Ahora puedes generar imágenes.');
    } catch (e) { 
      alert('Error de conexión'); 
    }
    finally { setSaving(false); }
  };

  const generateImages = async (postsToProcess: any[] = posts) => {
    if (postsToProcess.length === 0) return;

    const imageResults: Array<{ post_titulo: string; image_url: string | null; prompt: string }> = [];

    for (const post of postsToProcess) {
      try {
        const imageResponse = await fetch('/api/images/generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: post.prompt || post.descripcion,
            client_id: activeClientId,
            platform: planForm.platforms[0]
          })
        });
        
        const imageData = await imageResponse.json();
        // Sin llave configurada (o error del servidor) no se reintenta
        // por cada post: las propuestas quedan sin imagen y ya.
        if (!imageResponse.ok) break;
        if (imageData.image_url) {
          imageResults.push({
            post_titulo: post.titulo,
            image_url: imageData.image_url,
            prompt: post.prompt || post.descripcion
          });
        }
      } catch (e) {
        console.error('Error generando imagen:', e);
      }
    }
    
    // Actualizar posts con URLs de imágenes
    setPosts(prev => prev.map(p => ({
      ...p,
      imagen_url: imageResults.find(i => i.post_titulo === p.titulo)?.image_url || null,
      prompt: imageResults.find(i => i.post_titulo === p.titulo)?.prompt || p.descripcion
    })));
  };

  const handleSaveToCalendar = async () => {
    if (!generatedPlan || posts.length === 0) {
      alert('No hay publicaciones para guardar en el calendario. Genera el plan de nuevo y verifica que las publicaciones aparezcan en la lista.');
      return;
    }
    // Capa C: solo las propuestas aprobadas van al calendario. Las demás se
    // quedan en el plan como borrador.
    const approvedEntries = posts
      .map((post, idx) => ({ post, idx }))
      .filter(({ post }) => post.approved && !post.saved_to_calendar);
    const approved = approvedEntries.map(({ post }) => post);
    if (approved.length === 0) {
      alert('No hay publicaciones aprobadas. Marca al menos una propuesta con "Aprobar" antes de guardar en el calendario.');
      return;
    }
    setSaving(true);
    try {
      const response = await fetch('/api/ai-agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'save_to_calendar',
          client_id: activeClientId,
          plan: {
            name: generatedPlan.name,
            duration_weeks: planForm.duration_weeks,
            platforms: planForm.platforms,
            posts_per_week: planForm.posts_per_week,
          },
          posts: approved
        })
      });

      const data = await response.json();

      if (response.ok) {
        const doneIndexes = new Set<number>([
          ...(Array.isArray(data.savedIndexes) ? data.savedIndexes : []),
          ...(Array.isArray(data.duplicateIndexes) ? data.duplicateIndexes : []),
        ]);
        if (doneIndexes.size > 0) {
          const doneOriginalIndexes = new Set(
            approvedEntries
              .filter((_, approvedIdx) => doneIndexes.has(approvedIdx))
              .map(({ idx }) => idx)
          );
          setPosts((prev) => prev.map((post, idx) =>
            doneOriginalIndexes.has(idx) ? { ...post, saved_to_calendar: true } : post
          ));
        }
        await generateImages();
        setActiveTab('images');
        // Las aprobadas llegan al calendario como BORRADORES: hay que
        // aprobarlas desde el calendario para que se programen.
        if (typeof data.saved === 'number' && data.saved < approved.length) {
          const detail = (data.errors || []).map((e: any) => `${e.titulo}: ${e.error}`).join(' | ');
          const duplicateNote = data.duplicates ? ` ${data.duplicates} ya estaban en el calendario y no se duplicaron.` : '';
          alert(`Se guardaron ${data.saved} de ${approved.length} publicaciones aprobadas como borradores en el calendario. Apruébalas desde el calendario para programarlas.${duplicateNote}${detail ? ' No se pudieron guardar: ' + detail : ''}`);
        } else {
          alert(`Publicaciones guardadas como borradores en el calendario (${data.saved ?? approved.length} de ${approved.length} aprobadas). Apruébalas desde el calendario para programarlas.`);
        }
      } else {
        alert(data.error || 'Error al guardar en el calendario');
      }
    } catch (e) { alert('Error de conexión'); }
    finally { setSaving(false); }
  };

  const schedulePosts = (plan: any) => {
    // La API devuelve la fila de content_plans: los posts viven en
    // plan.plan_data.plan.posts. plan.plan.posts se mantiene como respaldo
    // por si la API cambiara de formato. Antes se leía solo plan.plan.posts,
    // que es undefined en la fila, así que la lista quedaba vacía y el botón
    // "Guardar en calendario" nunca aparecía.
    const sourcePosts = plan?.plan_data?.plan?.posts || plan?.plan?.posts || [];
    // Capa C: las propuestas nacen SIN aprobar (approved:false). Solo las
    // aprobadas se guardan en el calendario, como borradores.
    const newPosts = sourcePosts.map((p: any, index: number) => ({
      ...p,
      platform: planForm.platforms[0] || 'instagram',
      approved: false,
    }));
    setPosts(newPosts);
    return newPosts;
  };

  // Capa C: helpers de aprobación (estado local del diálogo).
  const approvedPosts = posts.filter((p) => p.approved && !p.saved_to_calendar);
  const setPostApproved = (idx: number, value: boolean) =>
    setPosts((prev) => prev.map((p, i) => (i === idx ? { ...p, approved: value } : p)));
  const approveAll = (value: boolean) =>
    setPosts((prev) => prev.map((p) => ({ ...p, approved: value })));
  const updatePost = (idx: number, patch: Record<string, any>) =>
    setPosts((prev) => prev.map((p, i) => (i === idx ? { ...p, ...patch } : p)));

  // Análisis guardado, para revisarlo ANTES de generar el plan: vive en
  // savedAnalysis.analysis_data (key_messages, insights, differentiation,
  // competitor_analysis). Se lee con defensas porque análisis viejos
  // pueden no traer todas las claves.
  const analysisData: any = savedAnalysis?.analysis_data || {};
  const analysisList = (value: any): string[] =>
    Array.isArray(value)
      ? value.map((v: any) => String(v ?? '').trim()).filter(Boolean)
      : [];
  const competitorAnalysis: any[] = Array.isArray(analysisData.competitor_analysis)
    ? analysisData.competitor_analysis
    : [];
  const hasAnalysisReview =
    analysisList(analysisData.key_messages).length > 0 ||
    analysisList(analysisData.insights).length > 0 ||
    analysisList(analysisData.differentiation).length > 0 ||
    competitorAnalysis.length > 0;

  // Hashtag tal como se publicaría: cada etiqueta con su '#'.
  const formatHashtag = (post: any): string => {
    const raw = Array.isArray(post?.hashtag) ? post.hashtag.join(' ') : String(post?.hashtag || '');
    return raw.split(/\s+/).map((t: string) => t.trim()).filter(Boolean)
      .map((t: string) => (t.startsWith('#') ? t : `#${t}`)).join(' ');
  };
  // Texto listo para publicar: copy + hashtag (si no va ya dentro del copy).
  const postText = (post: any): string => {
    const copy = String(post?.descripcion || '').trim();
    const tags = formatHashtag(post);
    if (!tags || copy.includes(tags)) return copy;
    return copy ? `${copy}\n\n${tags}` : tags;
  };
  const copyPost = async (post: any, idx: number) => {
    const text = postText(post);
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Respaldo para contextos sin Clipboard API (http, permisos).
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedIdx(idx);
    window.setTimeout(() => setCopiedIdx((cur: number | null) => (cur === idx ? null : cur)), 2000);
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-4xl max-h-[90vh] flex flex-col bg-[#0a1931] rounded-2xl border border-white/10 shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-3">
            <Brain className="h-6 w-6 text-[#00d4ff]" />
            <h2 className="text-xl font-bold text-white">Asistente de Contenido IA</h2>
            {savedAnalysis && (
              <span className="text-xs bg-emerald-500/20 text-emerald-400 px-2 py-0.5 rounded-full">Analizado</span>
            )}
            {generatedPlan && (
              <span className="text-xs bg-cyan-500/20 text-cyan-300 px-2 py-0.5 rounded-full">Plan: {generatedPlan.name}</span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button onClick={() => { setActiveTab('profile'); setShowProfileForm(true); }} className="rounded-lg p-2 text-slate-400 hover:text-white hover:bg-white/10 transition">
              <User className="h-4 w-4" />
              Perfil Empresa
            </button>
          </div>
        </div>

        {/* Client Switcher para root */}
        {isRoot && clients.length > 0 && (
          <div className="px-5 py-3 border-b border-white/10 bg-slate-900/50">
            <ClientSwitcher clients={clients} activeClientId={activeClientId} />
          </div>
        )}

        {/* Tabs */}
        <div className="flex gap-2 px-5 py-3 border-b border-white/10 overflow-x-auto">
          <button onClick={() => setActiveTab('analyze')} className={`flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition ${activeTab === 'analyze' ? 'bg-[#00d4ff]/10 text-[#00d4ff] border border-[#00d4ff]/20' : 'text-slate-400 hover:text-white hover:bg-white/5'}`}>
            <BarChart3 className="h-4 w-4" />
            <span className="hidden sm:inline">Analizar Negocio</span>
            <span className="sm:inline">Analizar</span>
          </button>
          <button onClick={() => setActiveTab('plans')} disabled={!savedAnalysis} className={`flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition ${activeTab === 'plans' ? 'bg-[#00d4ff]/10 text-[#00d4ff] border border-[#00d4ff]/20' : 'text-slate-400 hover:text-white hover:bg-white/5'}`}>
            <Calendar className="h-4 w-4" />
            <span className="hidden sm:inline">Generar Plan</span>
            <span className="sm:inline">Plan</span>
          </button>
          <button onClick={() => setActiveTab('images')} disabled={!generatedPlan || posts.length === 0} className={`flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition ${activeTab === 'images' ? 'bg-[#00d4ff]/10 text-[#00d4ff] border border-[#00d4ff]/20' : 'text-slate-400 hover:text-white hover:bg-white/5'}`}>
            <ImageIcon className="h-4 w-4" />
            <span className="hidden sm:inline">Ver Publicaciones</span>
            <span className="sm:inline">Publicaciones ({posts.length})</span>
          </button>
          <button onClick={() => { setActiveTab('profile'); setShowProfileForm(true); }} className={`flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition ${activeTab === 'profile' ? 'bg-[#00d4ff]/10 text-[#00d4ff] border border-[#00d4ff]/20' : 'text-slate-400 hover:text-white hover:bg-white/5'}`}>
            <User className="h-4 w-4" />
            <span className="hidden sm:inline">Perfil Empresa</span>
            <span className="sm:inline">Perfil</span>
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-5">
          {activeTab === 'analyze' && (
            <div className="space-y-6">
              <h3 className="text-lg font-semibold text-white mb-2">1. Análisis del Negocio</h3>
              <p className="text-sm text-slate-400 mb-4">Los datos se cargan del perfil guardado de la empresa. Puedes editarlos antes de analizar.</p>
              <div className="grid gap-4">
                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-400 mb-1">Nombre del negocio *</label>
                  <input type="text" value={businessForm.business_name} onChange={(e) => setBusinessForm({...businessForm, business_name: e.target.value})} placeholder="Ej: Mi Empresa S.A." className="w-full rounded-xl border border-white/10 bg-[#0c1f3d] px-3 py-2 text-sm text-white placeholder:text-slate-500" disabled={saving} />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-400 mb-1">Categoría</label>
                  <select value={businessForm.category} onChange={(e) => setBusinessForm({...businessForm, category: e.target.value})} className="w-full rounded-xl border border-white/10 bg-[#0c1f3d] px-3 py-2 text-sm text-white" disabled={saving}>
                    <option value="">Selecciona</option>
                    <option value="retail">Retail / Comercio</option>
                    <option value="food">Alimentación / Restaurantes</option>
                    <option value="service">Servicios</option>
                    <option value="tech">Tecnología</option>
                    <option value="beauty">Belleza / Estética</option>
                    <option value="health">Salud / Bienestar</option>
                    <option value="education">Educación</option>
                    <option value="travel">Viajes / Alojamiento</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-400 mb-1">Descripción breve</label>
                  <textarea value={businessForm.description} onChange={(e) => setBusinessForm({...businessForm, description: e.target.value})} placeholder="Describe tu negocio en 2-3 frases clave..." rows={3} className="w-full rounded-xl border border-white/10 bg-[#0c1f3d] px-3 py-2 text-sm text-white placeholder:text-slate-500 resize-y" disabled={saving} />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-400 mb-1">Audiencia objetivo</label>
                  <input type="text" value={businessForm.target_audience} onChange={(e) => setBusinessForm({...businessForm, target_audience: e.target.value})} placeholder="Ej: Mujeres 25-40 años en CDMX" className="w-full rounded-xl border border-white/10 bg-[#0c1f3d] px-3 py-2 text-sm text-white placeholder:text-slate-500" disabled={saving} />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-400 mb-1">Competidores — mini-ficha por competidor</label>
                  <p className="text-xs text-slate-500 mb-2">Por cada competidor: nombre o @/URL, en qué redes está y una frase de qué hace bien. El análisis usará estos datos para proponerte cómo diferenciarte.</p>
                  {competitorProfiles.map((cp, i) => (
                    <div key={i} className="rounded-xl border border-white/10 bg-[#0c1f3d] p-3 mb-2 space-y-2">
                      <div className="flex gap-2">
                        <input type="text" value={cp.name} onChange={(e) => updateCompetitorProfiles(competitorProfiles.map((c, j) => j === i ? { ...c, name: e.target.value } : c))} placeholder="Nombre del competidor" className="flex-1 min-w-0 rounded-lg border border-white/10 bg-[#0a1931] px-2.5 py-1.5 text-sm text-white placeholder:text-slate-500" disabled={saving} />
                        <input type="text" value={cp.handle} onChange={(e) => updateCompetitorProfiles(competitorProfiles.map((c, j) => j === i ? { ...c, handle: e.target.value } : c))} placeholder="@usuario o URL" className="flex-1 min-w-0 rounded-lg border border-white/10 bg-[#0a1931] px-2.5 py-1.5 text-sm text-white placeholder:text-slate-500" disabled={saving} />
                        <button type="button" onClick={() => updateCompetitorProfiles(competitorProfiles.filter((_, j) => j !== i))} disabled={saving} className="rounded-lg px-2 text-slate-400 hover:text-rose-300 hover:bg-white/5" aria-label="Quitar competidor">
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                      <input type="text" value={cp.platforms} onChange={(e) => updateCompetitorProfiles(competitorProfiles.map((c, j) => j === i ? { ...c, platforms: e.target.value } : c))} placeholder="Redes: ej. instagram, tiktok" className="w-full rounded-lg border border-white/10 bg-[#0a1931] px-2.5 py-1.5 text-sm text-white placeholder:text-slate-500" disabled={saving} />
                      <input type="text" value={cp.notes} onChange={(e) => updateCompetitorProfiles(competitorProfiles.map((c, j) => j === i ? { ...c, notes: e.target.value } : c))} placeholder="Qué hace bien: ej. publica reels diarios con ofertas" className="w-full rounded-lg border border-white/10 bg-[#0a1931] px-2.5 py-1.5 text-sm text-white placeholder:text-slate-500" disabled={saving} />
                    </div>
                  ))}
                  <button type="button" onClick={() => updateCompetitorProfiles([...competitorProfiles, { name: '', handle: '', platforms: '', notes: '' }])} disabled={saving} className="rounded-lg border border-dashed border-white/20 px-3 py-1.5 text-xs font-medium text-cyan-300 hover:bg-white/5 disabled:opacity-60">
                    + Agregar competidor
                  </button>
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-400 mb-1">Colores de marca</label>
                  <input type="text" value={businessForm.brand_colors} onChange={(e) => setBusinessForm({...businessForm, brand_colors: e.target.value})} placeholder="#0a1931, #00d4ff" className="w-full rounded-xl border border-white/10 bg-[#0c1f3d] px-3 py-2 text-sm text-white placeholder:text-slate-500" disabled={saving} />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-400 mb-1">Tonos de comunicación</label>
                  <select value={businessForm.tone} onChange={(e) => setBusinessForm({...businessForm, tone: e.target.value})} className="w-full rounded-xl border border-white/10 bg-[#0c1f3d] px-3 py-2 text-sm text-white" disabled={saving}>
                    <option value="Profesional">Profesional</option>
                    <option value="Amigable">Amigable</option>
                    <option value="Creativo">Creativo</option>
                    <option value="Divertido">Divertido</option>
                    <option value="Serio">Serio</option>
                    <option value="Inspirador">Inspirador</option>
                  </select>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'plans' && savedAnalysis && (
            <div className="space-y-6">
              <h3 className="text-lg font-semibold text-white mb-2">2. Generar Plan de Contenido</h3>
              <p className="text-sm text-slate-400 mb-4">Basado en el análisis de: <strong>{savedAnalysis.business_name}</strong></p>
              {hasAnalysisReview && (
                <div className="rounded-xl border border-white/10 bg-[#0c1f3d] p-4 space-y-4">
                  <h4 className="text-sm font-semibold text-white">Revisa el análisis antes de generar el plan</h4>
                  {analysisList(analysisData.key_messages).length > 0 && (
                    <div>
                      <p className="text-xs font-semibold uppercase text-slate-400 mb-1">Mensajes clave</p>
                      <ul className="list-disc pl-5 space-y-1 text-sm text-slate-300">
                        {analysisList(analysisData.key_messages).map((item, i) => (
                          <li key={i}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {analysisList(analysisData.insights).length > 0 && (
                    <div>
                      <p className="text-xs font-semibold uppercase text-slate-400 mb-1">Recomendaciones</p>
                      <ul className="list-disc pl-5 space-y-1 text-sm text-slate-300">
                        {analysisList(analysisData.insights).map((item, i) => (
                          <li key={i}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {analysisList(analysisData.differentiation).length > 0 && (
                    <div>
                      <p className="text-xs font-semibold uppercase text-slate-400 mb-1">Cómo diferenciarte</p>
                      <ul className="list-disc pl-5 space-y-1 text-sm text-slate-300">
                        {analysisList(analysisData.differentiation).map((item, i) => (
                          <li key={i}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {competitorAnalysis.length > 0 && (
                    <div>
                      <p className="text-xs font-semibold uppercase text-slate-400 mb-1">Competencia</p>
                      <div className="space-y-3">
                        {competitorAnalysis.map((comp: any, i: number) => (
                          <div key={i} className="rounded-lg border border-white/10 bg-[#0a1931] p-3">
                            <p className="text-sm font-medium text-white">{String(comp?.name || comp?.handle || 'Competidor')}</p>
                            {analysisList(comp?.what_works).length > 0 && (
                              <p className="text-sm text-slate-300 mt-1">Qué le funciona: {analysisList(comp.what_works).join(' · ')}</p>
                            )}
                            {analysisList(comp?.opportunities).length > 0 && (
                              <p className="text-sm text-slate-300 mt-1">Oportunidades: {analysisList(comp.opportunities).join(' · ')}</p>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  <p className="text-xs text-slate-500">Si algo no te convence, vuelve a la pestaña Análisis, ajusta los datos o las mini-fichas y re-analiza antes de generar el plan.</p>
                </div>
              )}
              <div className="grid gap-4">
                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-400 mb-1">Nombre del plan</label>
                  <input type="text" value={planForm.name} onChange={(e) => setPlanForm({...planForm, name: e.target.value})} placeholder="Ej: Plan de verano 2024" className="w-full rounded-xl border border-white/10 bg-[#0c1f3d] px-3 py-2 text-sm text-white placeholder:text-slate-500" disabled={saving} />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-400 mb-1">Duración (semanas)</label>
                  <input type="number" value={planForm.duration_weeks} onChange={(e) => setPlanForm({...planForm, duration_weeks: parseInt(e.target.value) || 1})} min={1} max={4} className="w-full rounded-xl border border-white/10 bg-[#0c1f3d] px-3 py-2 text-sm text-white" disabled={saving} />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-400 mb-1">Plataformas</label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {SOCIAL_PROVIDERS.map((provider) => {
                      const meta = PROVIDERS[provider];
                      return (
                        <label key={provider} className="flex items-center gap-2 p-2 rounded-lg bg-slate-800/40 cursor-pointer">
                          <input type="checkbox" checked={planForm.platforms.includes(provider)} onChange={(e) => {
                            if (e.target.checked) setPlanForm({...planForm, platforms: [...planForm.platforms, provider]});
                            else setPlanForm({...planForm, platforms: planForm.platforms.filter(p => p !== provider)});
                          }} className="rounded border-slate-600" disabled={saving} />
                          <span className="text-xs text-slate-300">{meta.label}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase text-slate-400 mb-1">Posts por semana</label>
                  <input type="number" value={planForm.posts_per_week} onChange={(e) => setPlanForm({...planForm, posts_per_week: parseInt(e.target.value) || 3})} min={1} max={14} className="w-full rounded-xl border border-white/10 bg-[#0c1f3d] px-3 py-2 text-sm text-white" disabled={saving} />
                </div>
              </div>
              <div className="rounded-lg bg-cyan-500/10 border border-cyan-500/20 p-4">
                <p className="text-sm text-cyan-200"><strong className="text-cyan-300">Insight IA:</strong> Datos del negocio se sincronizan automáticamente.</p>
              </div>
            </div>
          )}

          {activeTab === 'images' && posts.length > 0 && (
            <div className="space-y-6">
              <h3 className="text-lg font-semibold text-white mb-2">Publicaciones Generadas</h3>
              <p className="text-sm text-slate-400 mb-4">{posts.length} propuestas — {approvedPosts.length} de {posts.length} aprobadas. Solo las aprobadas se guardan en el calendario, como borradores.</p>

              <div className="rounded-lg bg-cyan-500/10 border border-cyan-500/20 p-4 mb-4">
                <p className="text-sm text-cyan-200"><strong className="text-cyan-300">Insight IA:</strong> Al crear cada publicación en el calendario, el sistema te recomendará el tipo de medio adecuado según el platform y contenido. Puedes elegir: Imagen, Carrusel o Video.</p>
              </div>

              <div className="flex flex-wrap items-center gap-3 mb-4">
                <button onClick={handleSaveToCalendar} disabled={saving || approvedPosts.length === 0} className="inline-flex items-center gap-2 rounded-lg bg-cyan-500 px-4 py-2 text-sm font-medium text-white transition hover:bg-cyan-400 disabled:opacity-50">
                  {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Calendar className="h-4 w-4" />}
                  Guardar aprobadas en calendario ({approvedPosts.length})
                </button>
                <button type="button" onClick={() => approveAll(true)} disabled={saving} className="rounded-lg border border-emerald-500/40 px-3 py-2 text-xs font-medium text-emerald-300 hover:bg-emerald-500/10 disabled:opacity-50">
                  Aprobar todas
                </button>
                <button type="button" onClick={() => approveAll(false)} disabled={saving} className="rounded-lg border border-white/15 px-3 py-2 text-xs font-medium text-slate-300 hover:bg-white/5 disabled:opacity-50">
                  Rechazar todas
                </button>
              </div>

              <div className="space-y-4 max-h-96 overflow-y-auto">
                {posts.map((post, idx) => {
                  const platform = planForm.platforms[0] || 'instagram';
                  const recommendations = {
                    facebook: '📊 Imagen - Ideal para publicaciones con texto corto y link',
                    instagram: '🖼️ Carrusel - Perfecto para storytelling y múltiples imágenes',
                    tiktok: '🎥 Video - Prioriza videos cortos con música y efectos',
                    linkedin: '📝 Imagen con texto - Contenido profesional y valioso',
                    threads: '🖼️ Imagen - Rápido y visual para engagement',
                    x: '🖼️ Imagen con texto - Claro y conciso para Twitter'
                  };

                  return (
                    <div key={idx} className={`rounded-xl border p-4 ${post.approved ? 'border-emerald-500/50 bg-[#0c2b23]' : 'border-white/10 bg-[#0c1f3d]'}`}>
                      <div className="flex items-start gap-3">
                        <label className="flex items-center gap-2 pt-0.5 cursor-pointer shrink-0">
                          <input type="checkbox" checked={!!post.approved} onChange={(e) => setPostApproved(idx, e.target.checked)} disabled={saving} className="h-4 w-4 rounded border-slate-600 accent-emerald-500" />
                          <span className={`text-xs font-semibold ${post.approved ? 'text-emerald-300' : 'text-slate-400'}`}>Aprobar</span>
                        </label>
                        <div className="flex-1 min-w-0">
                          <h4 className="text-sm font-semibold text-white">{post.titulo}</h4>
                          <textarea value={post.descripcion || ''} onChange={(e) => updatePost(idx, { descripcion: e.target.value })} rows={3} placeholder="Copy de la publicación (editable antes de aprobar)" className="mt-1 w-full rounded-lg border border-white/10 bg-[#0a1931] px-2.5 py-1.5 text-xs text-slate-200 placeholder:text-slate-500 resize-y" disabled={saving} />
                          <input type="text" value={Array.isArray(post.hashtag) ? post.hashtag.join(' ') : post.hashtag || ''} onChange={(e: ChangeEvent<HTMLInputElement>) => updatePost(idx, { hashtag: e.target.value })} placeholder="Hashtags (ej. #oferta #negocio)" className="mt-1.5 w-full rounded-lg border border-white/10 bg-[#0a1931] px-2.5 py-1.5 text-xs text-cyan-200 placeholder:text-slate-500" disabled={saving} />
                          <div className="flex flex-wrap items-center gap-2 mt-2 text-xs text-slate-500">
                            <label className="flex items-center gap-1">
                              📅
                              <input type="date" value={post.fecha_posteo || post.date || ''} onChange={(e) => updatePost(idx, { fecha_posteo: e.target.value, date: e.target.value })} disabled={saving} className="rounded-md border border-white/10 bg-[#0a1931] px-1.5 py-1 text-xs text-slate-200" />
                            </label>
                            <label className="flex items-center gap-1">
                              ⏰
                              <input type="time" value={post.hora_sugerida || '10:00'} onChange={(e) => updatePost(idx, { hora_sugerida: e.target.value })} disabled={saving} className="rounded-md border border-white/10 bg-[#0a1931] px-1.5 py-1 text-xs text-slate-200" />
                            </label>
                          </div>
                          {(post.angle || post.competitor_ref) && (
                            <p className="mt-2 text-[11px] leading-relaxed text-amber-200/90">
                              Enfoque: {post.angle || '—'}{post.competitor_ref ? ` · Responde a: ${post.competitor_ref}` : ''}
                            </p>
                          )}
                          <div className="mt-2 p-2 bg-slate-800/40 rounded-lg">
                            <p className="text-xs text-cyan-300 font-medium">Recomendación para {platform}:</p>
                            <p className="text-xs text-slate-300 mt-1">{recommendations[platform as keyof typeof recommendations] || recommendations.instagram}</p>
                          </div>
                        </div>
                        <div className="flex flex-col gap-1">
                          <button type="button" onClick={() => setExpandedIdx(expandedIdx === idx ? null : idx)} className="flex items-center gap-1 px-2 py-0.5 text-xs rounded bg-slate-800/40 text-slate-300 hover:bg-slate-700/40">
                            <ExternalLink className="h-3 w-3" />
                            {expandedIdx === idx ? 'Ocultar' : 'Ver'}
                          </button>
                        </div>
                      </div>
                      {expandedIdx === idx && (
                        <div className="mt-3 rounded-lg border border-white/10 bg-[#0a1931] p-3">
                          <p className="text-[11px] uppercase tracking-wide text-slate-500">Vista previa — así quedaría publicada</p>
                          {post.imagen_url && (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={post.imagen_url} alt={post.titulo || 'Imagen de la publicación'} className="mt-2 max-h-48 w-auto rounded-lg" />
                          )}
                          <p className="mt-2 whitespace-pre-wrap text-sm text-slate-100">{postText(post) || '(sin copy)'}</p>
                          <p className="mt-2 text-xs text-slate-500">{post.fecha_posteo || post.date || ''} {post.hora_sugerida || ''} · {platform}{post.tipo ? ` · ${post.tipo}` : ''}</p>
                        </div>
                      )}
                      <div className="mt-3 pt-3 border-t border-white/5">
                        <button type="button" onClick={() => copyPost(post, idx)} className="flex items-center gap-1 text-xs text-slate-400 hover:text-cyan-400">
                          {copiedIdx === idx ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                          {copiedIdx === idx ? 'Copiado' : 'Copiar'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === 'profile' && showProfileForm && (
            <CompanyProfileForm
              open={showProfileForm}
              onClose={() => setShowProfileForm(false)}
              clientId={activeClientId}
              isRoot={isRoot}
            />
          )}

        {/* Footer */}
        <div className="flex justify-end gap-3 px-5 py-4 border-t border-white/10">
          <button onClick={onClose} className="rounded-lg px-4 py-2 text-sm font-medium text-slate-400 hover:text-white hover:bg-white/5 transition">Cerrar</button>
          {activeTab === 'analyze' && (
            <button onClick={handleBusinessSubmit} disabled={saving || !businessForm.business_name} className="inline-flex items-center gap-2 rounded-lg bg-[#00d4ff] px-4 py-2 text-sm font-medium text-[#06152b] transition hover:bg-cyan-300 disabled:opacity-60">
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Brain className="h-4 w-4" />}
              Analizar
            </button>
          )}
          {activeTab === 'plans' && (
            <button onClick={handlePlanSubmit} disabled={saving} className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-4 py-2 text-sm font-medium text-white transition hover:bg-emerald-400">
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Settings className="h-4 w-4" />}
              Generar Plan
            </button>
          )}
          {activeTab === 'images' && posts.length > 0 && (
            <button onClick={handleSaveToCalendar} disabled={saving || approvedPosts.length === 0} className="inline-flex items-center gap-2 rounded-lg bg-cyan-500 px-4 py-2 text-sm font-medium text-white transition hover:bg-cyan-400 disabled:opacity-50">
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Calendar className="h-4 w-4" />}
              Guardar aprobadas en calendario ({approvedPosts.length})
            </button>
          )}
        </div>
        </div>
      </div>
    </div>
  );
}
