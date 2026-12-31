import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { CreateClientDialog } from '@/components/clients/CreateClientDialog';
import { ClientsList } from '@/components/clients/ClientsList';
import { getCurrentUser } from '@/app/actions/auth';
import { allowedClientIds, canAccessModule } from '@/lib/growth/access';
import { redirect } from 'next/navigation';
import { ClientSwitcher } from '@/components/layout/ClientSwitcher';
import { Client } from '@/types/database';
import { cookies } from 'next/headers';

export const instant = false;

export default async function ClientsPage() {
  const currentUser = await getCurrentUser();
  if (!currentUser) redirect('/login');
  // Root siempre; otros usuarios solo si tienen el módulo 'clients'
  if (currentUser.role !== 'root' && !canAccessModule(currentUser, 'clients')) {
    redirect('/dashboard');
  }

  let clientsWithCounts: any[] = [];
  let activeClientId: string | undefined;
  let clients: Client[] = [];  // Inicializar vacío
  let fetchError: string | null = null;

  try {
    const cookieStore = await cookies();
    activeClientId = cookieStore.get('slt_active_client_id')?.value;

    const supabase = getSupabaseAdmin();
    let clientsQuery = supabase
      .from('clients')
      .select('*')
      .order('created_at', { ascending: false });
    // Un colaborador/client_admin solo ve sus ambientes habilitados.
    if (currentUser.role !== 'root') {
      const allowed = allowedClientIds(currentUser);
      clientsQuery = clientsQuery.in(
        'id',
        allowed.length > 0 ? allowed : ['00000000-0000-0000-0000-000000000000']
      );
    }
    const { data: clientsData, error } = await clientsQuery;

    if (error) {
      fetchError = error.message;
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
        let nicho = '';
        try {
          const { data: profile } = await supabase
            .from('business_profiles')
            .select('sector')
            .eq('client_id', c.id)
            .eq('activo', true)
            .order('creado_at', { ascending: false })
            .limit(1)
            .maybeSingle();
          nicho =
            profile?.sector ||
            (c.nicho_grupo
              ? c.nicho_texto
                ? `${c.nicho_grupo} (${c.nicho_texto})`
                : c.nicho_grupo
              : '');
        } catch (e) {
          console.warn('[ClientsPage] profile fetch error for', c.id, e);
        }
        return {
          ...c,
          _nicho: nicho,
          _counts: {
            contacts,
            deals,
          },
        };
      });

      clientsWithCounts = await Promise.all(countsPromises);
      clients = clientsWithCounts as Client[];

      if (!activeClientId || !clientsWithCounts.some((c) => c.id === activeClientId)) {
        activeClientId = clientsWithCounts[0].id;
      }
    }
  } catch (err: any) {
    fetchError = err.message || 'Error desconocido';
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

      {/* Error handling moved up */}

      <ClientsList clients={clientsWithCounts} activeClientId={activeClientId} isRoot={currentUser.role === 'root'} />
    </div>
  );
}
