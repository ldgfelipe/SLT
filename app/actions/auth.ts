'use server';

import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { hashPassword, verifyPassword } from '@/lib/auth';
import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { AppUser } from '@/types/database';

const AUTH_COOKIE = 'slt_session';

export async function getCurrentUser(): Promise<AppUser | null> {
  try {
    const cookieStore = await cookies();
    const sessionVal = cookieStore.get(AUTH_COOKIE)?.value;
    if (!sessionVal) return null;

    const sessionData = JSON.parse(sessionVal);
    if (!sessionData.id) return null;

    const supabase = getSupabaseAdmin();
    const { data: userDirect, error: userError } = await supabase
      .from('users')
      .select('id, email, name, role, client_id, modules, created_at')
      .eq('id', sessionData.id)
      .maybeSingle();

    let user: any = userDirect;

    // Si la columna "modules" aún no existe (migración pendiente), reintentar sin ella
    if (!user && userError) {
      const retry = await supabase
        .from('users')
        .select('id, email, name, role, client_id, created_at')
        .eq('id', sessionData.id)
        .maybeSingle();
      user = retry.data;
    }

    if (!user) return null;

    const appUser = user as AppUser;

    // Ambientes habilitados (colaboradores multi-ambiente).
    // Si la tabla aún no existe (migración pendiente) se ignora el error.
    try {
      const { data: memberships } = await supabase
        .from('user_clients')
        .select('client_id')
        .eq('user_id', sessionData.id);
      appUser.client_ids = (memberships || []).map((m) => m.client_id);
    } catch {
      appUser.client_ids = [];
    }

    return appUser;
  } catch (err) {
    // Con cacheComponents, durante el prerender/prefetch cookies() rechaza con
    // HANGING_PROMISE_REJECTION: es la señal de Next de que la ruta es dinámica,
    // no un error de sesión. Hay que relanzarla para que Next marque la ruta
    // como dinámica; atraparla aquí la convertía en ruido en los logs de
    // Vercel (cientos de errores por semana) y en un usuario nulo en el shell.
    if (
      err &&
      typeof err === 'object' &&
      'digest' in err &&
      (err as { digest?: string }).digest === 'HANGING_PROMISE_REJECTION'
    ) {
      throw err;
    }
    console.error('[getCurrentUser] error:', err);
    return null;
  }
}

export async function loginUser(email: string, password: string) {
  try {
    const supabase = getSupabaseAdmin();
    const cleanEmail = email.trim().toLowerCase();

    // 1. Buscar usuario
    const { data: user, error } = await supabase
      .from('users')
      .select('*')
      .eq('email', cleanEmail)
      .maybeSingle();

    if (error || !user) {
      return { success: false, error: 'Credenciales inválidas' };
    }

    // 2. Verificar contraseña
    const isValid = verifyPassword(password, user.password_hash);
    if (!isValid) {
      return { success: false, error: 'Credenciales inválidas' };
    }

    // 3. Crear sesión en cookie segura
    const cookieStore = await cookies();
    cookieStore.set(AUTH_COOKIE, JSON.stringify({ id: user.id, role: user.role }), {
      path: '/',
      maxAge: 60 * 60 * 24 * 7, // 7 días
      httpOnly: true,
      sameSite: 'lax',
    });

    // 4. Si el usuario está asignado a un cliente específico, fijar su cliente activo
    if (user.role === 'client_admin' && user.client_id) {
      cookieStore.set('slt_active_client_id', user.client_id, {
        path: '/',
        maxAge: 60 * 60 * 24 * 365,
        sameSite: 'lax',
      });
    } else if (user.role === 'collaborator') {
      // Colaborador: si solo tiene un ambiente habilitado, fijarlo como activo
      let enabled: string[] = [];
      try {
        const { data: memberships } = await supabase
          .from('user_clients')
          .select('client_id')
          .eq('user_id', user.id);
        enabled = (memberships || []).map((m) => m.client_id);
      } catch {
        enabled = [];
      }
      if (enabled.length === 1) {
        cookieStore.set('slt_active_client_id', enabled[0], {
          path: '/',
          maxAge: 60 * 60 * 24 * 365,
          sameSite: 'lax',
        });
      }
      // Con varios ambientes, el layout eligirá el primero habilitado (o el cookie existente)
    }

    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message || 'Error durante inicio de sesión' };
  }
}

export async function logoutUser() {
  const cookieStore = await cookies();
  cookieStore.delete(AUTH_COOKIE);
  redirect('/login');
}

export async function createUserAccount(userData: {
  name: string;
  email: string;
  password: string;
  role: 'root' | 'client_admin' | 'collaborator';
  client_id?: string | null;
  client_ids?: string[];
  /** null = sin restricción de módulos; string[] = solo esos módulos */
  modules?: string[] | null;
}) {
  try {
    const currentUser = await getCurrentUser();
    if (!currentUser || currentUser.role !== 'root') {
      return { success: false, error: 'Solo el administrador Root puede crear usuarios.' };
    }

    const supabase = getSupabaseAdmin();
    const cleanEmail = userData.email.trim().toLowerCase();
    const passwordHash = hashPassword(userData.password);

    // client_admin usa la columna legacy client_id; collaborator usa user_clients
    const client_id = userData.role === 'client_admin' ? userData.client_id || null : null;

    const { data, error } = await supabase
      .from('users')
      .insert({
        name: userData.name,
        email: cleanEmail,
        password_hash: passwordHash,
        role: userData.role,
        client_id,
        modules: userData.role === 'root' ? null : userData.modules ?? null,
      })
      .select('id, name, email, role, client_id, created_at')
      .single();

    if (error || !data) {
      return { success: false, error: error?.message || 'No se pudo crear el usuario' };
    }

    // Ambientes habilitados (user_clients). client_admin: su cliente; collaborator: los marcados.
    const enabledClients: string[] =
      userData.role === 'client_admin'
        ? client_id
          ? [client_id]
          : []
        : userData.role === 'collaborator'
          ? (userData.client_ids || [])
          : [];

    if (enabledClients.length > 0) {
      try {
        const { error: mcError } = await supabase
          .from('user_clients')
          .insert(enabledClients.map((cid) => ({ user_id: data.id, client_id: cid })));
        if (mcError) {
          console.error('[createUser] user_clients insert error:', mcError);
        }
      } catch {
        // Tabla aún no existe si la migración no se aplicó; el acceso legacy sigue funcionando
      }
    }

    revalidatePath('/dashboard/users');
    return { success: true, user: data };
  } catch (err: any) {
    return { success: false, error: err.message || 'Error al crear usuario' };
  }
}

export async function deleteUserAccount(userId: string) {
  try {
    const currentUser = await getCurrentUser();
    if (!currentUser || currentUser.role !== 'root') {
      return { success: false, error: 'Solo el administrador Root puede eliminar usuarios.' };
    }

    if (currentUser.id === userId) {
      return { success: false, error: 'No puedes eliminar tu propia cuenta.' };
    }

    const supabase = getSupabaseAdmin();
    const { error } = await supabase.from('users').delete().eq('id', userId);

    if (error) {
      return { success: false, error: error.message };
    }

    revalidatePath('/dashboard/users');
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message || 'Error al eliminar usuario' };
  }
}

/**
 * Actualiza los permisos de un usuario: ambientes habilitados y módulos.
 * Solo el Root puede modificar permisos de otros usuarios.
 *
 * @param userId ID del usuario a modificar
 * @param perms.client_ids Ambientes (clientes) habilitados. client_admin: el primero se usa como su ambiente.
 * @param perms.modules null = acceso a todos los módulos; string[] = solo esos módulos.
 */
export async function updateUserPermissions(
  userId: string,
  perms: {
    client_ids: string[];
    modules: string[] | null;
  }
) {
  try {
    const currentUser = await getCurrentUser();
    if (!currentUser || currentUser.role !== 'root') {
      return { success: false, error: 'Solo el administrador Root puede modificar permisos.' };
    }

    if (currentUser.id === userId) {
      return { success: false, error: 'No puedes modificar tus propios permisos.' };
    }

    const supabase = getSupabaseAdmin();

    // Verificar que el usuario existe y obtener su rol
    const { data: target, error: userError } = await supabase
      .from('users')
      .select('id, role, client_id')
      .eq('id', userId)
      .single();

    if (userError || !target) {
      return { success: false, error: 'Usuario no encontrado.' };
    }

    // Root nunca se restringe
    if (target.role === 'root') {
      return { success: false, error: 'No se pueden restringir permisos a un usuario Root.' };
    }

    // 1. Módulos y ambiente legacy en la tabla users
    //    - client_admin: su ambiente es users.client_id (el primero de client_ids)
    //    - collaborator: usa exclusivamente user_clients (client_id = null)
    const { error: updateError } = await supabase
      .from('users')
      .update({
        modules: perms.modules ?? null,
        client_id: target.role === 'client_admin' ? perms.client_ids[0] || null : null,
      })
      .eq('id', userId);
    if (updateError) {
      return { success: false, error: updateError.message };
    }

    // 2. Ambientes habilitados en user_clients
    const { error: delError } = await supabase
      .from('user_clients')
      .delete()
      .eq('user_id', userId);
    if (delError) {
      return { success: false, error: delError.message };
    }

    if (perms.client_ids.length > 0) {
      const { error: insError } = await supabase
        .from('user_clients')
        .insert(perms.client_ids.map((cid) => ({ user_id: userId, client_id: cid })));
      if (insError) {
        return { success: false, error: insError.message };
      }
    }

    revalidatePath('/dashboard/users');
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message || 'Error al actualizar permisos' };
  }
}
