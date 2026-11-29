import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { CreateUserDialog } from '@/components/users/CreateUserDialog';
import { UsersList } from '@/components/users/UsersList';
import { getCurrentUser } from '@/app/actions/auth';
import { canAccessModule } from '@/lib/growth/access';
import { AppUser, Client } from '@/types/database';
import { redirect } from 'next/navigation';

export const instant = false;

export default async function UsersPage() {
  const currentUser = await getCurrentUser();
  if (!currentUser) redirect('/login');

  // Root siempre puede gestionar usuarios; otros solo si tienen el módulo 'users'
  if (currentUser.role !== 'root' && !canAccessModule(currentUser, 'users')) {
    redirect('/dashboard');
  }

  let users: AppUser[] = [];
  let clients: Client[] = [];

  try {
    const supabase = getSupabaseAdmin();

    const [usersRes, clientsRes, membershipsRes] = await Promise.all([
      supabase
        .from('users')
        .select('id, name, email, role, client_id, modules, created_at')
        .order('created_at', { ascending: false }),
      supabase.from('clients').select('*').order('name'),
      supabase.from('user_clients').select('user_id, client_id'),
    ]);

    if (clientsRes.data) clients = clientsRes.data as Client[];

    const baseUsers = (usersRes.data || []) as AppUser[];

    // Enrich cada usuario con sus ambientes habilitados (user_clients)
    users = baseUsers.map((u) => ({
      ...u,
      client_ids: (membershipsRes.data || [])
        .filter((m) => m.user_id === u.id)
        .map((m) => m.client_id),
    }));
  } catch (err) {
    console.error('Error fetching users or clients:', err);
  }

  return (
    <div className="flex flex-col h-full p-6 space-y-6 overflow-y-auto">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Usuarios y Permisos</h1>
          <p className="text-sm text-slate-500">
            Crea colaboradores, asigna los ambientes donde trabajan y restringe los
            módulos del panel a los que pueden acceder.
          </p>
        </div>

        {currentUser.role === 'root' && <CreateUserDialog clients={clients} />}
      </div>

      <UsersList users={users} clients={clients} currentUserId={currentUser.id} />
    </div>
  );
}
