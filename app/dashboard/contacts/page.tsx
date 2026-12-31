import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { CreateContactDialog } from '@/components/contacts/CreateContactDialog';
import { ContactsList } from '@/components/contacts/ContactsList';
import { getCurrentUser } from '@/app/actions/auth';
import { getActiveClientContext } from '@/lib/app/active-client';
import { Contact } from '@/types/database';
import { redirect } from 'next/navigation';
import { resolveWhatsAppTemplate } from '@/lib/messaging/whatsapp-message';
import { getActiveBusinessProfile } from '@/lib/clients/profile';

export const instant = false;

const PAGE_SIZE = 25;

export default async function ContactsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const currentUser = await getCurrentUser();
  if (!currentUser) redirect('/login');

  const params = await searchParams;
  const requestedPage = Number.parseInt(params.page || '1', 10);
  let page = Number.isFinite(requestedPage) && requestedPage > 0 ? requestedPage : 1;

  // Ambientes habilitados según rol (root todos; client_admin/collaborator
  // solo los suyos), igual que Campañas/Calendario/Prospección.
  const { clientId: activeClientId, clients, currentClient } =
    await getActiveClientContext(currentUser);

  let contacts: Contact[] = [];
  let total = 0;

  if (activeClientId) {
    try {
      const supabase = getSupabaseAdmin();

      const { count } = await supabase
        .from('contacts')
        .select('id', { count: 'exact', head: true })
        .eq('client_id', activeClientId);
      total = count || 0;

      const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
      if (page > totalPages) page = totalPages;

      const from = (page - 1) * PAGE_SIZE;
      const { data: contactsData } = await supabase
        .from('contacts')
        .select('*')
        .eq('client_id', activeClientId)
        // Más recientes primero: los recién agregados (p. ej. desde
        // Prospección) quedan arriba en la primera página.
        .order('created_at', { ascending: false })
        .range(from, from + PAGE_SIZE - 1);

      contacts = (contactsData || []) as Contact[];
    } catch (err) {
      console.warn('Error fetching contacts:', err);
    }
  }

  let whatsappTemplate = '';
  let nicho = '';
  if (activeClientId) {
    try {
      whatsappTemplate = await resolveWhatsAppTemplate(activeClientId);
      const profile = await getActiveBusinessProfile(activeClientId);
      nicho = profile?.sector || '';
    } catch (err) {
      console.warn('Error resolving WhatsApp message in contacts:', err);
    }
  }

  return (
    // flex-1 + min-h-0: sin min-h-0 este contenedor, hijo flex del layout
    // (main con overflow-hidden), crecía con la tabla, quedaba recortado y
    // su propio overflow-y-auto nunca se activaba: no había scroll.
    <div className="flex min-h-0 flex-1 flex-col space-y-6 overflow-y-auto p-4 sm:p-6">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight">Directorio de Contactos</h1>
            {currentClient && (
              <span className="text-xs px-2.5 py-1 rounded-full bg-indigo-50 border border-indigo-200 text-indigo-700 dark:bg-indigo-950/60 dark:border-indigo-800 dark:text-indigo-300 font-medium">
                Cliente: {currentClient.name}
              </span>
            )}
          </div>
          <p className="text-sm text-slate-500">
            Lista de contactos y prospectos sincronizados con este ambiente, los más
            recientes primero.
          </p>
        </div>

        {activeClientId && <CreateContactDialog clientId={activeClientId} />}
      </div>

      <ContactsList
        contacts={contacts}
        clients={clients || []}
        activeClientId={activeClientId}
        page={page}
        pageSize={PAGE_SIZE}
        total={total}
        whatsappTemplate={whatsappTemplate}
        clientName={currentClient?.name || ''}
        nicho={nicho}
      />
    </div>
  );
}
