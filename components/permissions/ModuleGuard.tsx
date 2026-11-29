'use client';

import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { AppUser } from '@/types/database';
import { canAccessModule } from '@/lib/growth/access';
import { moduleForPath } from '@/lib/modules';

/**
 * Si un usuario no tiene el módulo de la ruta actual, lo redirige al pipeline
 * (si el pipeline está permitido). Evita que se pueda llegar a un módulo
 * restringido escribiendo la URL a mano.
 */
export function ModuleGuard({ currentUser }: { currentUser: AppUser | null }) {
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (!currentUser || currentUser.role === 'root') return;
    if (!pathname.startsWith('/dashboard')) return;

    const module = moduleForPath(pathname);
    if (canAccessModule(currentUser, module)) return;

    // Solo redirige si el pipeline está permitido; si no tiene ni pipeline,
    // se queda donde está (la página renderiza pero sin acceso a módulos útiles)
    if (module !== 'pipeline' && canAccessModule(currentUser, 'pipeline')) {
      router.replace('/dashboard');
    }
  }, [pathname, currentUser, router]);

  return null;
}
