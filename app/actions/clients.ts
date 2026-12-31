'use server';

import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { getCurrentUser } from '@/app/actions/auth';
import {
  saveClientProfileFields,
  saveClientWhatsAppMessage,
} from '@/lib/clients/profile';

export async function setActiveClient(clientId: string) {
  // Validar que el usuario tiene acceso al ambiente que intenta activar
  const currentUser = await getCurrentUser();
  if (!currentUser) {
    return { success: false, error: 'No autenticado' };
  }
  if (currentUser.role !== 'root') {
    const allowed =
      currentUser.client_ids && currentUser.client_ids.length > 0
        ? currentUser.client_ids
        : currentUser.client_id
          ? [currentUser.client_id]
          : [];
    if (!allowed.includes(clientId)) {
      return { success: false, error: 'No tienes acceso a ese ambiente' };
    }
  }

  const cookieStore = await cookies();
  cookieStore.set('slt_active_client_id', clientId, {
    path: '/',
    maxAge: 60 * 60 * 24 * 365,
    sameSite: 'lax',
  });
  revalidatePath('/dashboard', 'layout');
  revalidatePath('/dashboard');
  revalidatePath('/dashboard/clients');
  revalidatePath('/dashboard/contacts');
  revalidatePath('/dashboard/forms');
  revalidatePath('/dashboard/tracking');
  revalidatePath('/dashboard/social-accounts');
  revalidatePath('/dashboard/calendar');
  revalidatePath('/dashboard/campaigns');
  return { success: true };
}

export async function createClientAccount(
  name: string,
  slug?: string,
  ficha?: { sector?: string; whatsappMessage?: string }
) {
  try {
    const currentUser = await getCurrentUser();
    if (!currentUser || currentUser.role !== 'root') {
      return { success: false, error: 'Solo el administrador Root puede crear clientes.' };
    }

    const supabase = getSupabaseAdmin();
    const cleanSlug = (slug || name.toLowerCase().replace(/[^a-z0-9]/g, '-')).trim();

    // 1. Crear el cliente
    const { data: newClient, error: clientError } = await supabase
      .from('clients')
      .insert({
        name,
        slug: cleanSlug,
      })
      .select()
      .single();

    if (clientError) {
      return { success: false, error: clientError.message };
    }

    // 2. Crear Pipeline por defecto para este cliente
    const { data: pipeline, error: pipelineError } = await supabase
      .from('pipelines')
      .insert({
        client_id: newClient.id,
        name: 'Pipeline General',
      })
      .select()
      .single();

    if (!pipelineError && pipeline) {
      // 3. Crear etapas por defecto
      await supabase.from('stages').insert([
        { pipeline_id: pipeline.id, name: 'Lead Entrante', order: 1 },
        { pipeline_id: pipeline.id, name: 'Contacto', order: 2 },
        { pipeline_id: pipeline.id, name: 'Propuesta', order: 3 },
        { pipeline_id: pipeline.id, name: 'Cerrado Ganado', order: 4 },
      ]);
    }

    // Ficha inicial opcional: nicho y mensaje de WhatsApp del cliente.
    // Si falla, el cliente ya existe y la ficha se puede completar después
    // desde Clientes → Ficha; se reporta sin falso éxito total.
    let fichaWarning: string | undefined;
    try {
      if (ficha?.sector?.trim()) {
        await saveClientProfileFields(newClient.id, { sector: ficha.sector });
      }
      if (ficha?.whatsappMessage?.trim()) {
        await saveClientWhatsAppMessage(newClient.id, ficha.whatsappMessage);
      }
    } catch (fichaErr: any) {
      fichaWarning = `Cliente creado, pero la ficha no se guardó: ${fichaErr?.message || fichaErr}. Complétala en Clientes → Ficha.`;
    }

    // Activar el cliente recién creado
    await setActiveClient(newClient.id);

    revalidatePath('/dashboard', 'layout');
    revalidatePath('/dashboard');
    revalidatePath('/dashboard/clients');
    return { success: true, client: newClient, warning: fichaWarning };
  } catch (err: any) {
    return { success: false, error: err.message || 'Error al crear cliente' };
  }
}

export async function deleteClientAccount(clientId: string) {
  try {
    const currentUser = await getCurrentUser();
    if (!currentUser || currentUser.role !== 'root') {
      return { success: false, error: 'Solo el administrador Root puede eliminar clientes.' };
    }

    const supabase = getSupabaseAdmin();

    // 1. Verificar si el cliente tiene datos reales
    const [contactsRes, dealsRes, sitesRes] = await Promise.all([
      supabase.from('contacts').select('id', { count: 'exact', head: true }).eq('client_id', clientId),
      supabase.from('deals').select('id', { count: 'exact', head: true }).eq('client_id', clientId),
      supabase.from('tracking_sites').select('id', { count: 'exact', head: true }).eq('client_id', clientId),
    ]);

    const totalContacts = contactsRes.count || 0;
    const totalDeals = dealsRes.count || 0;
    const totalSites = sitesRes.count || 0;

    if (totalContacts > 0 || totalDeals > 0 || totalSites > 0) {
      return {
        success: false,
        error: `No se puede eliminar el cliente porque tiene datos asociados (${totalContacts} contactos, ${totalDeals} oportunidades, ${totalSites} sitios de tracking).`,
      };
    }

    // 2. Eliminar en orden seguro para evitar violaciones de FK
    // forms -> stages -> pipelines -> clients
    const formsResult = await supabase.from('forms').delete().eq('client_id', clientId);
    if (formsResult.error) console.error('[deleteClient] forms delete error:', formsResult.error);

    const trackingResult = await supabase.from('tracking_sites').delete().eq('client_id', clientId);
    if (trackingResult.error) console.error('[deleteClient] tracking_sites delete error:', trackingResult.error);

    const pipelinesResult = await supabase.from('pipelines').delete().eq('client_id', clientId);
    if (pipelinesResult.error) console.error('[deleteClient] pipelines delete error:', pipelinesResult.error);

    // 3. Eliminar el registro del cliente
    const { error: deleteError } = await supabase.from('clients').delete().eq('id', clientId);

    if (deleteError) {
      return { success: false, error: deleteError.message };
    }

    const cookieStore = await cookies();
    const activeClientId = cookieStore.get('slt_active_client_id')?.value;
    if (activeClientId === clientId) {
      cookieStore.delete('slt_active_client_id');
    }

    revalidatePath('/dashboard', 'layout');
    revalidatePath('/dashboard');
    revalidatePath('/dashboard/clients');
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message || 'Error al eliminar cliente' };
  }
}
