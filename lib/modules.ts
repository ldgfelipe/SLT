/**
 * Módulos del dashboard SLT para permisos por usuario.
 *
 * Semántica en `users.modules`:
 *   - null / ausente = el usuario accede a TODOS los módulos
 *   - []             = el usuario no accede a ningún módulo
 *   - ["contacts"]  = solo los módulos listados
 */
export const DASHBOARD_MODULES = [
  { key: 'pipeline', label: 'Pipeline (Dashboard)' },
  { key: 'contacts', label: 'Contactos' },
  { key: 'forms', label: 'Formularios' },
  { key: 'tracking', label: 'Tracking' },
  { key: 'social', label: 'Cuentas Sociales' },
  { key: 'calendar', label: 'Calendario' },
  { key: 'ai', label: 'IA de Contenido' },
  { key: 'ads', label: 'Ads / Campañas' },
  { key: 'mail', label: 'Mail Center' },
  { key: 'clients', label: 'Clientes' },
  { key: 'users', label: 'Usuarios y Permisos' },
  { key: 'settings', label: 'Ajustes' },
] as const;

export type ModuleKey = (typeof DASHBOARD_MODULES)[number]['key'];

export const MODULE_KEYS: string[] = DASHBOARD_MODULES.map((m) => m.key);

export function moduleLabel(key: string): string {
  return DASHBOARD_MODULES.find((m) => m.key === key)?.label || key;
}

/** Mapea rutas del dashboard a su módulo. El orden importa (más específico primero). */
const MODULE_BY_PATH: Array<{ prefix: string; module: string; exact?: boolean }> = [
  { prefix: '/dashboard/mail-center', module: 'mail' },
  { prefix: '/dashboard/users', module: 'users', exact: true },
  { prefix: '/dashboard/settings', module: 'settings', exact: true },
  { prefix: '/dashboard/clients', module: 'clients', exact: true },
  { prefix: '/dashboard/contacts', module: 'contacts', exact: true },
  { prefix: '/dashboard/prospecting', module: 'contacts', exact: true },
  { prefix: '/dashboard/forms', module: 'forms', exact: true },
  { prefix: '/dashboard/tracking', module: 'tracking', exact: true },
  { prefix: '/dashboard/social-accounts', module: 'social', exact: true },
  { prefix: '/dashboard/calendar', module: 'calendar', exact: true },
  { prefix: '/dashboard/ai-agent', module: 'ai', exact: true },
  { prefix: '/dashboard/campaigns', module: 'ads', exact: true },
  { prefix: '/dashboard', module: 'pipeline', exact: true },
];

export function moduleForPath(pathname: string): string {
  if (!pathname.startsWith('/dashboard')) return 'pipeline';
  for (const { prefix, module, exact } of MODULE_BY_PATH) {
    if (exact ? pathname === prefix : pathname.startsWith(prefix)) {
      return module;
    }
  }
  return 'pipeline';
}
