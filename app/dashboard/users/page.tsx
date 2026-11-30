import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { CreateUserDialog } from '@/components/users/CreateUserDialog';
import { UsersList } from '@/components/users/UsersList';
import { getCurrentUser } from '@/app/actions/auth';
import { canAccessModule } from '@/lib/growth/access';
import { AppUser } from '@/types/database';
import { redirect } from 'next/navigation';
import { ClientSwitcher } from '@/components/layout/ClientSwitcher';
import { Client } from '@/types/database';
import { cookies } from 'next/headers';
import { useContactsPolling, usePipelinePolling } from '@/lib/hooks/usePolling';

export const instant = false;

export default async function UsersPage() {
  const currentUser = await getCurrentUser();
  if (!currentUser) redirect('/login');

  // Root siempre puede gestionar usuarios; otros solo si tienen el módulo 'users'
  if (currentUser.role !== 'root' && !canAccessModule(currentUser, 'users')) {
    redirect('/dashboard');
  }

  let users: AppUser[] = [];
  let clients: Client[] = []; // Inicializar vacío
  let activeClientId: string | undefined;
  let fetchError: string | null = null;

  try {
    const cookieStore = await cookies();
    activeClientId = cookieStore.get('slt_active_client_id')?.value;

    const supabase = getSupabaseAdmin();

    const { data: usersData, error: usersError } = await supabase
      .from('users')
      .select('id, name, email, role, client_id, modules, created_at')
      .order('created_at', { ascending: false });

    const { data: clientsData, error: clientsError } = await supabase
      .from('clients')
      .select('*')
      .order('name');

    if (usersError || clientsError) {
      fetchError = usersError?.message || clientsError?.message || 'Error desconocido';
    } else {
      if (usersData) users = usersData as AppUser[];
      if (clientsData) clients = clientsData as Client[];
    }
  } catch (err) {
    console.error('Error fetching users or clients:', err);
    fetchError = 'Error de conexión';
  }

  // ✅ Iniciar polling reactivo de contactos y pipeline (15s interval)
// Usar activeClientId por defecto si está undefined
  const clientIdForPolling = activeClientId || '00000000-0000-0000-0000-000000000000';

  // ✅ Iniciar polling reactivo de contactos y pipeline (15s interval)
  useContactsPolling(clientIdForPolling, {
    onDataChange: (newData, oldData) => {
      console.log('[Polling Usuarios] Contactos actualizados:', newData.length);
    },
  });

  usePipelinePolling(clientIdForPolling, {
    onDataChange: (newData, oldData) => {
      console.log('[Polling Pipeline] Pipeline actualizado para cliente', activeClientId);
    },
  });

  return (
    <div className="flex flex-col h-full p-6 space-y-6 overflow-y-auto">
      <div className="flex items-center justify-between space-y-2">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Usuarios y Permisos</h1>
          <p className="text-sm text-slate-500">
            Crea colaboradores, asigna los ambientes donde trabajan y restringe los módulos del panel a los que pueden acceder.
          </p>
        </div>

        {currentUser.role === 'root' && <CreateUserDialog clients={clients} />}
      </div>

      {fetchError && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 dark:bg-rose-950/30 dark:border-rose-900 p-4">
          <p className="text-sm font-semibold text-rose-700 dark:text-rose-400">Error</p>
          <p className="text-xs text-rose-600 dark:text-rose-rose-600 dark:text-rose-600 mt-1 font-mono">{fetchError}</p>
        </div>
      )}

      {/* Selector de ambiente debajo del título */}
      {currentUser.role === 'root' && (
        <div className="mt-4 flex items-center gap-2">
          <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Ambiente activo:
          </label>
          <ClientSwitcher clients={clients} activeClientId={activeClientId} />
        </div>
      )}

      <UsersList users={users} clients={clients} currentUserId={currentUser.id} />
    </div>
  );
}