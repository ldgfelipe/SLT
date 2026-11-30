import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { CreateClientDialog } from '@/components/clients/CreateClientDialog';
import { ClientsList } from '@/components/clients/ClientsList';
import { getCurrentUser } from '@/app/actions/auth';
import { canAccessModule } from '@/lib/growth/access';
import { redirect } from 'next/navigation';
import { ClientSwitcher } from '@/components/layout/ClientSwitcher';
import { Client } from '@/types/database';
import { cookies } from 'next/headers';
import { useContactsPolling, usePipelinePolling } from '@/lib/hooks/usePolling';

export const instant = false;

export default async function ClientsPage() {
  const currentUser = await getCurrentUser();
  if (!currentUser) redirect('/login');
  // Root siempre; otros usuarios solo si les concedieron el módulo 'clients'
  if (currentUser.role !== 'root' && !canAccessModule(currentUser, 'clients')) {
    redirect('/dashboard');
  }

  let clientsWithCounts: any[] = [];
  let activeClientId: string | undefined;
  let clients: Client[] = []; // Inicializar vacío

  try {
    const cookieStore = await cookies();
    activeClientId = cookieStore.get('slt_active_client_id')?.value;

    const supabase = getSupabaseAdmin();
    const { data: clientsData, error } = await supabase
      .from('clients')
      .select('id, name, slug, created_at')
      .order('created_at', { ascending: false });

    if (error) {
      console.error('[ClientsPage] fetch error:', error);
    } else if (clientsData && clientsData.length > 0) {
      // Obtener conteos de forma segura para cada cliente (no romper si faltan tablas)
      const countsPromises = clientsData.map(async (c: any) => {
        let contacts = 0;
        let deals = 0;
        try {
          const { count } = await supabase
            .from('contacts')
            .select('id', { count: 'exact', head: true })
            .eq('client_id', c.id);
          contacts = count || 0;
        } catch (e) {
          console.warn('[ClientsPage] contacts count error for', c.id, e);
        }
        try {
          const { count } = await supabase
            .from('deals')
            .select('id', { count: 'exact', head: true })
            .eq('client_id', c.id);
          deals = count || 0;
        } catch (e) {
          console.warn('[ClientsPage] deals count error for', c.id, e);
        }
        return {
          ...c,
          _counts: {
            contacts,
            deals,
          },
        };
      });

      clientsWithCounts = await Promise.all(countsPromises);

      if (!activeClientId || !clientsWithCounts.some((c) => c.id === activeClientId)) {
        activeClientId = clientsWithCounts[0].id;
      }

      // ✅ Iniciar polling reactivo de contactos y pipeline (15s interval)
// Usar activeClientId por defecto si está undefined
  const clientIdForPolling = activeClientId || '00000000-0000-0000-0000-000000000000';

  // ✅ Iniciar polling reactivo de contactos y pipeline (15s interval)
  useContactsPolling(clientIdForPolling, {
    onDataChange: (newData, oldData) => {
      // Could update state or trigger re-fetch of counts
      console.log('[Polling] Contactos actualizados:', newData.length);
    },
  });

  usePipelinePolling(clientIdForPolling, {
    onDataChange: (newData, oldData) => {
      // Could update pipeline state
      console.log('[Polling] Pipeline actualizado:', newData.length ? 'etapas encontradas' : 'sin etapas');
    },
  });
    }
  } catch (err: any) {
    console.warn('[ClientsPage] Error fetching clients:', err);
  }

  return (
    <div className="flex flex-col h-full p-6 space-y-6 overflow-y-auto">
      <div className="flex items-center justify-between space-y-2">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Gestión de Clientes</h1>
          <p className="text-sm text-slate-500">
            Crea, administra y elimina clientes que no tengan datos asociados para mantener limpio el entorno.
          </p>
        </div>

        {currentUser.role === 'root' && <CreateClientDialog />}
      </div>

      {/* Selector de ambiente debajo del título - visible en desktop, oculto en móvil pequeño */}
      {currentUser.role === 'root' && (
        <div className="mt-4 flex items-center gap-2">
          <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Ambiente activo:
          </label>
          <ClientSwitcher clients={clients} activeClientId={activeClientId} />
        </div>
      )}

      {/** Error handling moved up */}

      <ClientsList clients={clientsWithCounts} activeClientId={activeClientId} />
    </div>
  );
}