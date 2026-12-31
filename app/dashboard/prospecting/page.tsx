import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { ProspectingSearch } from '@/components/prospecting/ProspectingSearch';
import { getCurrentUser } from '@/app/actions/auth';
import { allowedClientIds } from '@/lib/growth/access';
import { Client } from '@/types/database';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { resolveWhatsAppTemplate } from '@/lib/messaging/whatsapp-message';
import { getActiveBusinessProfile } from '@/lib/clients/profile';

export const instant = false;

export default async function ProspectingPage() {
  const currentUser = await getCurrentUser();
  if (!currentUser) redirect('/login');

  let currentClient: Client | null = null;
  let activeClientId: string | undefined;

  try {
    const cookieStore = await cookies();
    activeClientId = cookieStore.get('slt_active_client_id')?.value;

    const supabase = getSupabaseAdmin();
    let clientQuery = supabase.from('clients').select('*').order('name');
    if (currentUser.role !== 'root') {
      const allowed = allowedClientIds(currentUser);
      clientQuery = clientQuery.in(
        'id',
        allowed.length > 0 ? allowed : ['00000000-0000-0000-0000-000000000000']
      );
    }
    const { data: clients } = await clientQuery;

    if (clients && clients.length > 0) {
      if (currentUser.role === 'client_admin' && currentUser.client_id) {
        activeClientId = currentUser.client_id;
      } else if (!activeClientId || !clients.some((c: Client) => c.id === activeClientId)) {
        activeClientId = clients[0].id;
      }
      currentClient = clients.find((c: Client) => c.id === activeClientId) || clients[0];
      if (currentClient) activeClientId = currentClient.id;
    }
  } catch (err) {
    console.warn('Error resolving active client in prospecting:', err);
  }

  let whatsappTemplate = '';
  let nicho = '';
  if (activeClientId) {
    try {
      whatsappTemplate = await resolveWhatsAppTemplate(activeClientId);
      const profile = await getActiveBusinessProfile(activeClientId);
      nicho = profile?.sector || '';
    } catch (err) {
      console.warn('Error resolving WhatsApp message in prospecting:', err);
    }
  }

  return (
    <div className="flex flex-col h-full p-6 space-y-6 overflow-y-auto">
      <div>
        <div className="flex items-center gap-2">
          <h1 className="text-2xl font-bold tracking-tight">Prospección</h1>
          {currentClient && (
            <span className="text-xs px-2.5 py-1 rounded-full bg-indigo-50 border border-indigo-200 text-indigo-700 dark:bg-indigo-950/60 dark:border-indigo-800 dark:text-indigo-300 font-medium">
              Cliente: {currentClient.name}
            </span>
          )}
        </div>
        <p className="text-sm text-slate-500">
          Busca negocios por giro y localidad con OpenStreetMap (gratis, sin clave)
          y guarda los elegidos como prospectos en Contactos de este ambiente.
        </p>
      </div>

      {activeClientId ? (
        <ProspectingSearch
          clientId={activeClientId}
          clientName={currentClient?.name || ''}
          nicho={nicho}
          initialWhatsAppMessage={whatsappTemplate}
        />
      ) : (
        <p className="text-sm text-slate-500">
          No hay un ambiente activo seleccionado. Elige un cliente en el menú para
          prospectar en su ambiente.
        </p>
      )}
    </div>
  );
}
