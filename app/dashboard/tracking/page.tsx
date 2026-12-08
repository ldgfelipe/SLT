import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { CreateTrackingSiteDialog } from '@/components/tracking/CreateTrackingSiteDialog';
import { TrackingSitesList } from '@/components/tracking/TrackingSitesList';
import { TrackingEventsList, TrackingEventRow } from '@/components/tracking/TrackingEventsList';
import { TrackingIpExclusions } from '@/components/tracking/TrackingIpExclusions';
import { TrackingMaintenance } from '@/components/tracking/TrackingMaintenance';
import { ConversionRules } from '@/components/tracking/ConversionRules';
import {
  getConversionRulesForSite,
  type ConversionRule,
} from '@/lib/tracking/conversion-rules';
import { getTrackingStats, type TrackingStats } from '@/app/actions/tracking-maintenance';
import { getCurrentUser } from '@/app/actions/auth';
import { TrackingSite, Client, TrackingIpExclusion } from '@/types/database';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

export const instant = false;

export default async function TrackingPage() {
  const currentUser = await getCurrentUser();
  if (!currentUser) redirect('/login');

  let sites: TrackingSite[] = [];
  let events: TrackingEventRow[] = [];
  let currentClient: Client | null = null;
  let activeClientId: string | undefined;
  let totalVisits = 0;
  let uniqueVisitors = 0;
  let totalConversions = 0;
  let totalFormSubmits = 0;
  let totalClicks = 0;
  let totalConversionValue = 0;
  let rulesBySite: Record<string, ConversionRule[]> = {};
  let ipExclusions: TrackingIpExclusion[] = [];
  let trackingStats: TrackingStats = {
    total: 0,
    maxEvents: 10000,
    percent: 0,
    alert: 'ok',
    oldest: null,
    newest: null,
  };

  try {
    const cookieStore = await cookies();
    activeClientId = cookieStore.get('slt_active_client_id')?.value;

    const supabase = getSupabaseAdmin();
    
    let clientQuery = supabase.from('clients').select('*').order('name');
    if (currentUser.role === 'client_admin' && currentUser.client_id) {
      clientQuery = clientQuery.eq('id', currentUser.client_id);
    }
    const { data: clients } = await clientQuery;

    if (clients && clients.length > 0) {
      if (currentUser.role === 'client_admin' && currentUser.client_id) {
        activeClientId = currentUser.client_id;
      } else if (!activeClientId || !clients.some((c) => c.id === activeClientId)) {
        activeClientId = clients[0].id;
      }
      currentClient = clients.find((c) => c.id === activeClientId) || clients[0];
    }

    if (activeClientId) {
      const { data: sitesData } = await supabase
        .from('tracking_sites')
        .select('*')
        .eq('client_id', activeClientId)
        .order('created_at', { ascending: false });

      if (sitesData) sites = sitesData;

      try {
        const { data: exclusionsData, error: exclusionsError } = await supabase
          .from('tracking_ip_exclusions')
          .select('*')
          .eq('client_id', activeClientId)
          .order('created_at', { ascending: false });

        if (exclusionsError) {
          console.warn(
            '[tracking] tracking_ip_exclusions pendiente. Ejecuta supabase/migrations/20261106_lead_notes_ip_exclusions.sql'
          );
        } else {
          ipExclusions = (exclusionsData || []) as TrackingIpExclusion[];
        }
      } catch (exclusionsFetchError) {
        console.warn('[tracking] exclusions fetch:', exclusionsFetchError);
      }

      try {
        const statsResult = await getTrackingStats(activeClientId);
        if (statsResult.success) {
          trackingStats = statsResult.stats;
        }
      } catch (statsError) {
        console.warn('[tracking] stats fetch:', statsError);
      }

      // Reglas de la etiqueta de conversión por sitio
      if (sites.length > 0) {
        const entries = await Promise.all(
          sites.map(async (site) => [
            site.id,
            await getConversionRulesForSite(site.id),
          ] as const)
        );
        rulesBySite = Object.fromEntries(entries);
      }

      // Tráfico capturado (solo usuarios reales filtrados por honey pot en el API)
      if (sites.length > 0) {
        const siteIds = sites.map((s) => s.id);
        const { data: eventsData } = await supabase
          .from('tracking_events')
          .select('id, tracking_site_id, visitor_id, contact_id, event_type, url, created_at, metadata, tracking_sites(domain)')
          .in('tracking_site_id', siteIds)
          .order('created_at', { ascending: false })
          .limit(200);

        if (eventsData) {
          events = eventsData as unknown as TrackingEventRow[];
          const kindOf = (e: TrackingEventRow) =>
            typeof e.metadata?.event_kind === 'string'
              ? e.metadata.event_kind
              : e.event_type;
          totalVisits = events.filter(
            (e) => e.event_type === 'pageview' && kindOf(e) === 'pageview'
          ).length;
          totalConversions = events.filter((e) => e.event_type === 'conversion').length;
          totalFormSubmits = events.filter((e) => kindOf(e) === 'form_submit').length;
          totalClicks = events.filter((e) => kindOf(e) === 'click').length;
          totalConversionValue = events
            .filter((e) => e.event_type === 'conversion')
            .reduce((sum, e) => {
              const value = Number(e.metadata?.conversion_value);
              return sum + (Number.isFinite(value) ? value : 0);
            }, 0);
          uniqueVisitors = new Set(events.map((e) => e.visitor_id)).size;
        }
      }
    }
  } catch (err) {
    console.warn('Error fetching tracking data:', err);
  }

  return (
    <div className="flex flex-col h-full p-6 space-y-6 overflow-y-auto">
      <div className="flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight">Pixel &amp; Tracking</h1>
            {currentClient && (
              <span className="text-xs px-2.5 py-1 rounded-full bg-indigo-50 border border-indigo-200 text-indigo-700 dark:bg-indigo-950/60 dark:border-indigo-800 dark:text-indigo-300 font-medium">
                Cliente: {currentClient.name}
              </span>
            )}
          </div>
          <p className="text-sm text-slate-500">
            Genera tags JavaScript del Pixel para incrustar en sitios de clientes y registrar visitas de leads.
          </p>
        </div>

        {activeClientId && <CreateTrackingSiteDialog clientId={activeClientId} />}
      </div>

      <TrackingSitesList sites={sites} />

      {sites.length > 0 && (
        <ConversionRules
          sites={sites.map((site) => ({ id: site.id, domain: site.domain }))}
          initialRulesBySite={rulesBySite}
        />
      )}

      {activeClientId && (
        <TrackingIpExclusions
          clientId={activeClientId}
          initialRules={ipExclusions}
        />
      )}

      {activeClientId && (
        <TrackingMaintenance
          clientId={activeClientId}
          siteOptions={sites.map((site) => ({ id: site.id, domain: site.domain }))}
          initialStats={trackingStats}
        />
      )}

      {/* Métricas de tráfico (usuarios reales) */}
      {sites.length > 0 && (
        <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
          <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Visitas</p>
            <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1">{totalVisits}</p>
          </div>
          <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Visitantes únicos</p>
            <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1">{uniqueVisitors}</p>
          </div>
          <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Formularios</p>
            <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1">{totalFormSubmits}</p>
          </div>
          <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Clics</p>
            <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1">{totalClicks}</p>
          </div>
          <div className="p-5 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/50 dark:bg-emerald-950/30">
            <p className="text-xs font-semibold text-emerald-600 uppercase tracking-wider">Conversiones</p>
            <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1">{totalConversions}</p>
            {totalConversionValue > 0 && (
              <p className="text-xs text-slate-500 mt-0.5">Valor: {totalConversionValue}</p>
            )}
          </div>
        </div>
      )}

      {/* Eventos capturados */}
      {sites.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-lg font-bold tracking-tight">Tráfico capturado (usuarios reales)</h2>
          <TrackingEventsList events={events} sites={sites} />
        </div>
      )}
    </div>
  );
}
