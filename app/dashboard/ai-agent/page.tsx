import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { cookies } from 'next/headers';
import { getCurrentUser } from '@/app/actions/auth';
import { redirect } from 'next/navigation';
import { Client } from '@/types/database';
import { AIAgentPageClient } from '@/components/ai/AIAgentPageClient';

export default async function AIAgentPage() {
  const currentUser = await getCurrentUser();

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
    // (misma fuente que el layout del dashboard)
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
      } else {
        if (!activeClientId || !clients.some((c) => c.id === activeClientId)) {
          activeClientId = clients[0].id;
        }
      }
    }
  } catch (err) {
    console.error('Error fetching clients in ai-agent page:', err);
  }

  return (
    <AIAgentPageClient
      clients={clients}
      activeClientId={activeClientId}
      isRoot={currentUser.role === 'root'}
    />
  );
}
