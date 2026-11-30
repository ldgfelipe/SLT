import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/app/actions/auth';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { canAccessClient } from '@/lib/growth/access';

/**
 * GET /api/pipeline?clientId=<uuid>
 * Devuelve el pipeline con stages y deals para polling reactivo.
 */
export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
  }

  const clientId = req.nextUrl.searchParams.get('clientId');
  if (!clientId) {
    return NextResponse.json({ error: 'clientId es requerido' }, { status: 400 });
  }

  if (!canAccessClient(user, clientId)) {
    return NextResponse.json({ error: 'Sin acceso a este cliente' }, { status: 403 });
  }

  const supabase = getSupabaseAdmin();

  // Obtener pipelines del cliente
  const { data: pipelines, error: pipesError } = await supabase
    .from('pipelines')
    .select('id, name')
    .eq('client_id', clientId)
    .order('created_at', { ascending: false });

  if (pipesError) {
    return NextResponse.json({ error: pipesError.message }, { status: 500 });
  }

  if (!pipelines || pipelines.length === 0) {
    return NextResponse.json([]);
  }

  // Usar el primer pipeline (o el activo si hay uno seleccionado en cookie)
  const pipelineId = pipelines[0].id;

  // Obtener stages con deals
  const { data: stages, error: stagesError } = await supabase
    .from('stages')
    .select(`
      id,
      name,
      "order",
      deals:deals (
        id,
        title,
        value,
        status,
        contact_id,
        created_at,
        contact:contacts ( id, first_name, last_name, email )
      )
    `)
    .eq('pipeline_id', pipelineId)
    .order('"order"', { ascending: true });

  if (stagesError) {
    return NextResponse.json({ error: stagesError.message }, { status: 500 });
  }

  return NextResponse.json(stages || []);
}