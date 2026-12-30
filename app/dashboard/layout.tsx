import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { cookies } from 'next/headers';
import { DashboardSidebar } from '@/components/layout/DashboardSidebar';
import { NotificationBell } from '@/components/ui/NotificationBell';
import { ModuleGuard } from '@/components/permissions/ModuleGuard';
import { getCurrentUser } from '@/app/actions/auth';
import { redirect } from 'next/navigation';
import { Client } from '@/types/database';

// Script de tracking SLT (pixel + SPA navigation + button clicks)
// Se carga solo en el dashboard para no afectar otros dominios
export const instant = false;

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const currentUser = await getCurrentUser();

  // Si no hay sesión iniciada, redirigir al login
  if (!currentUser) {
    redirect('/login');
  }

  let clients: Client[] = [];
  let activeClientId: string | undefined;

  try {
    const cookieStore = await cookies();
    activeClientId = cookieStore.get('slt_active_client_id')?.value;

    const supabase = getSupabaseAdmin();

    // Root ve todos los clientes; client_admin/collaborator solo sus ambientes habilitados
    let query = supabase.from('clients').select('*').order('name');
    if (currentUser.role === 'client_admin' && currentUser.client_id) {
      query = query.eq('id', currentUser.client_id);
    } else if (currentUser.role === 'collaborator') {
      const allowed =
        currentUser.client_ids && currentUser.client_ids.length > 0
          ? currentUser.client_ids
          : currentUser.client_id
            ? [currentUser.client_id]
            : [];
      // Sin ambientes habilitados, no puede ver ningún cliente
      if (allowed.length > 0) {
        query = query.in('id', allowed);
      } else {
        query = query.in('id', ['00000000-0000-0000-0000-000000000000']);
      }
    }

    const { data: clientsData } = await query;

    if (clientsData && clientsData.length > 0) {
      clients = clientsData;

      // client_admin: su ambiente SIEMPRE es su client_id
      if (currentUser.role === 'client_admin' && currentUser.client_id) {
        activeClientId = currentUser.client_id;
      }
      // colaborador/root: el cookie debe apuntar a un ambiente que realmente tenga
      // acceso; si no, se fija al primero de su lista (esto cierra el agujero de
      // manipular el cookie slt_active_client_id hacia otros clientes)
      else {
        if (!activeClientId || !clients.some((c) => c.id === activeClientId)) {
          activeClientId = clients[0].id;
        }
      }
    }
  } catch (err) {
    console.error('Error fetching clients in layout:', err);
  }

  return (
    <div className="flex h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <DashboardSidebar
        clients={clients}
        activeClientId={activeClientId}
        currentUser={currentUser}
      />

      <main className="flex min-w-0 flex-1 flex-col overflow-hidden relative">
        {/* Notification Bell */}
        <NotificationBell activeClientId={activeClientId} />

        {/* SLT Tracking Script - SPA navigation + button click tracking */}
        <script
          src="/slt-tracker.js"
          data-site-id={process.env.NEXT_PUBLIC_SITE_ID || ''}
          data-host={process.env.NEXT_PUBLIC_API_HOST || ''}
        />

        {/* Redirige si la ruta actual es un módulo que el usuario no tiene permitido */}
        <ModuleGuard currentUser={currentUser} />

        {children}
      </main>
    </div>
  );
}
