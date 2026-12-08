'use server';

import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { getCurrentUser } from '@/app/actions/auth';
import { canAccessClient } from '@/lib/growth/access';
import { revalidatePath } from 'next/cache';
import {
  getConversionRulesForSite,
  saveConversionRulesForSite,
  sanitizeConversionRules,
  type ConversionRule,
} from '@/lib/tracking/conversion-rules';

async function authorizeSite(
  siteId: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: 'No autenticado.' };

  const supabase = getSupabaseAdmin();
  const { data: site } = await supabase
    .from('tracking_sites')
    .select('id, client_id')
    .eq('id', siteId)
    .maybeSingle();

  if (!site) return { ok: false, error: 'Sitio no encontrado.' };
  if (!canAccessClient(user, site.client_id)) {
    return { ok: false, error: 'Sin acceso a este cliente.' };
  }
  return { ok: true };
}

export async function listConversionRules(
  siteId: string
): Promise<
  | { success: true; rules: ConversionRule[] }
  | { success: false; error: string }
> {
  try {
    const auth = await authorizeSite(siteId);
    if (!auth.ok) return { success: false, error: auth.error };
    const rules = await getConversionRulesForSite(siteId);
    return { success: true, rules };
  } catch (error: any) {
    return {
      success: false,
      error: error?.message || 'Error al cargar las reglas de conversión.',
    };
  }
}

export async function saveConversionRules(input: {
  siteId: string;
  rules: ConversionRule[];
}): Promise<
  | { success: true; rules: ConversionRule[] }
  | { success: false; error: string }
> {
  try {
    const auth = await authorizeSite(input.siteId);
    if (!auth.ok) return { success: false, error: auth.error };

    const rules = sanitizeConversionRules(input.rules);
    await saveConversionRulesForSite(input.siteId, rules);
    revalidatePath('/dashboard/tracking');
    return { success: true, rules };
  } catch (error: any) {
    return {
      success: false,
      error: error?.message || 'Error al guardar las reglas de conversión.',
    };
  }
}
