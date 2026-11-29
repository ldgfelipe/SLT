import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/app/actions/auth';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { canAccessClient } from '@/lib/growth/access';

/**
 * GET /api/notifications/leads?clientId=<uuid>
 * Devuelve los leads (contacts) nuevos de las últimas 24h del cliente indicado,
 * junto con su nombre para mostrar en la campana de notificaciones.
 * Aislamiento: un client_admin solo puede consultar su propio cliente.
 */
export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
  }

  const clientId = request.nextUrl.searchParams.get('clientId');
  if (!clientId) {
    return NextResponse.json({ error: 'clientId es requerido' }, { status: 400 });
  }

  if (!canAccessClient(user, clientId)) {
    return NextResponse.json({ error: 'Sin acceso a este cliente' }, { status: 403 });
  }

  const supabase = getSupabaseAdmin();

  const { data: client, error: clientError } = await supabase
    .from('clients')
    .select('id, name')
    .eq('id', clientId)
    .maybeSingle();

  if (clientError) {
    return NextResponse.json({ error: clientError.message }, { status: 500 });
  }
  if (!client) {
    return NextResponse.json({ error: 'Cliente no encontrado' }, { status: 404 });
  }

  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

  const { data: leads, count, error } = await supabase
    .from('contacts')
    .select('id, first_name, last_name, email, created_at', { count: 'exact' })
    .eq('client_id', clientId)
    .gt('created_at', since)
    .order('created_at', { ascending: false })
    .limit(10);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({
    count: count ?? 0,
    clientName: client.name,
    leads: (leads ?? []).map((lead) => ({
      id: lead.id,
      name: [lead.first_name, lead.last_name].filter(Boolean).join(' ') || lead.email,
      email: lead.email,
      created_at: lead.created_at,
    })),
  });
}
