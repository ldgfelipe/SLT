import { cookies } from 'next/headers';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import type { AppUser, Client } from '@/types/database';
import { allowedClientIds } from '@/lib/growth/access';

/**
 * Resuelve el cliente activo para páginas del dashboard (mismo patrón que
 * tracking/contacts, con fallback seguro).
 */
export async function getActiveClientContext(
  currentUser: AppUser
): Promise<{ clientId?: string; clients: Client[]; currentClient: Client | null }> {
  let clients: Client[] = [];
  let activeClientId: string | undefined;

  try {
    const cookieStore = await cookies();
    activeClientId = cookieStore.get('slt_active_client_id')?.value;

    const supabase = getSupabaseAdmin();
    let query = supabase.from('clients').select('*').order('name');
    // Root ve todos; client_admin y collaborator solo sus ambientes
    // habilitados. Antes solo se restringía a client_admin y un
    // colaborador podía caer en cualquier ambiente (cookie o primero).
    if (currentUser.role !== 'root') {
      const allowed = allowedClientIds(currentUser);
      query = query.in(
        'id',
        allowed.length > 0 ? allowed : ['00000000-0000-0000-0000-000000000000']
      );
    }

    const { data } = await query;
    clients = (data || []) as Client[];

    if (clients.length > 0) {
      if (
        !activeClientId ||
        !clients.some((client) => client.id === activeClientId)
      ) {
        activeClientId = clients[0].id;
      }
    } else {
      // Sin ambientes habilitados no hay cliente activo: la cookie no
      // puede apuntar a un ambiente que el usuario no tiene.
      activeClientId = undefined;
    }
  } catch (error) {
    console.warn('[active-client] error:', error);
  }

  const currentClient =
    clients.find((client) => client.id === activeClientId) || null;

  return { clientId: activeClientId, clients, currentClient };
}
