import { getCurrentUser } from '@/app/actions/auth';
import type { AppUser } from '@/types/database';
import { ModuleKey } from '@/lib/modules';

/**
 * IDs de clientes a los que el usuario tiene acceso.
 * - root: sin restricción (devuelve [] = "todos")
 * - colaborador: sus ambientes habilitados (user_clients), o su cliente legacy
 * - client_admin: solo su cliente
 */
export function allowedClientIds(user: AppUser): string[] {
  if (user.role === 'root') return [];
  if (user.client_ids && user.client_ids.length > 0) return user.client_ids;
  return user.client_id ? [user.client_id] : [];
}

export function canAccessClient(user: AppUser, clientId: string): boolean {
  if (user.role === 'root') return true;
  return allowedClientIds(user).includes(clientId);
}

/**
 * ¿Puede el usuario acceder a un módulo del dashboard?
 * - root: siempre
 * - user.modules null/ausente: sin restricción
 * - user.modules array: solo los módulos listados (vacío = sin acceso)
 */
export function canAccessModule(user: AppUser, module: ModuleKey | string): boolean {
  if (user.role === 'root') return true;
  if (user.modules === null || user.modules === undefined) return true;
  return user.modules.includes(module);
}

export async function requireUser(): Promise<AppUser | null> {
  return getCurrentUser();
}

export function isProvider(value: string): boolean {
  return [
    'facebook',
    'instagram',
    'tiktok',
    'linkedin',
    'x',
    'threads',
    'youtube',
  ].includes(value);
}
