'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  Building2,
  Users,
  FileText,
  Activity,
  ShieldAlert,
  Share2,
  CalendarDays,
  Megaphone,
  Settings,
  Mail,
  ListChecks,
  Upload,
  BadgeCheck,
  Plug,
  Brain,
  MapPin,
  Menu,
  X,
  ChevronDown,
} from 'lucide-react';
import { ClientSwitcher } from '@/components/layout/ClientSwitcher';
import { logoutUser } from '@/app/actions/auth';
import { Client, AppUser } from '@/types/database';
import { canAccessModule } from '@/lib/growth/access';

interface DashboardSidebarProps {
  clients: Client[];
  activeClientId?: string;
  currentUser: AppUser | null;
}

export function DashboardSidebar({
  clients,
  activeClientId,
  currentUser,
}: DashboardSidebarProps) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = React.useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);

  const isRoot = currentUser?.role === 'root';

  const navItems = [
    { label: 'Pipelines', href: '/dashboard', icon: LayoutDashboard, exact: true, module: 'pipeline' },
    { label: 'Clientes', href: '/dashboard/clients', icon: Building2, module: 'clients' },
    { label: 'Contactos', href: '/dashboard/contacts', icon: Users, module: 'contacts' },
    { label: 'Prospección', href: '/dashboard/prospecting', icon: MapPin, module: 'contacts' },
    { label: 'Formularios', href: '/dashboard/forms', icon: FileText, module: 'forms' },
    { label: 'Tracking', href: '/dashboard/tracking', icon: Activity, module: 'tracking' },
    { label: 'Social', href: '/dashboard/social-accounts', icon: Share2, module: 'social' },
    { label: 'Calendario', href: '/dashboard/calendar', icon: CalendarDays, module: 'calendar' },
    { label: 'IA Contenido', href: '/dashboard/ai-agent', icon: Brain, module: 'ai' },
    { label: 'Ads', href: '/dashboard/campaigns', icon: Megaphone, module: 'ads' },
    { label: 'Mail', href: '/dashboard/mail-center/campanas', icon: Mail, module: 'mail' },
    { label: 'Listas', href: '/dashboard/mail-center/listas', icon: ListChecks, module: 'mail' },
    { label: 'Importar', href: '/dashboard/mail-center/importar', icon: Upload, module: 'mail' },
    { label: 'Validar', href: '/dashboard/mail-center/validacion', icon: BadgeCheck, module: 'mail' },
    { label: 'Integraciones', href: '/dashboard/mail-center/integraciones', icon: Plug, module: 'mail' },
    { label: 'Usuarios', href: '/dashboard/users', icon: ShieldAlert, module: 'users' },
    { label: 'Ajustes', href: '/dashboard/settings', icon: Settings, module: 'settings' },
  ];

  const visibleItems = navItems.filter(
    (item) => !currentUser || canAccessModule(currentUser, item.module)
  );
  const isActive = (href: string) => pathname === href || pathname.startsWith(href);

  // Cerrar menú móvil al navegar
  React.useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  // Bloquear el scroll del fondo mientras el menú lateral está abierto
  // y permitir cerrarlo con Escape
  React.useEffect(() => {
    if (!mobileMenuOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [mobileMenuOpen]);

  return (
    <>
      {/* Botón móvil - Header con menú desplegable */}
      <button
        onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
        className="fixed top-4 left-4 z-[101] lg:hidden p-2 rounded-xl text-slate-200 hover:text-cyan-400 hover:bg-slate-800/50 transition bg-slate-900/70"
        aria-label="Abrir menú"
      >
        {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
      </button>

      {/* Menú móvil lateral desplegable */}
      {mobileMenuOpen && (
        <>
          {/* Fondo oscuro: tocar fuera cierra el menú */}
          <div
            className="fixed inset-0 z-[100] bg-black/60 lg:hidden"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <div className="fixed inset-y-0 left-0 z-[101] flex w-72 max-w-[85vw] flex-col overflow-y-auto bg-slate-900 border-r border-slate-800/50 shadow-2xl lg:hidden">
            <MobileMenuContent
              clients={clients}
              activeClientId={activeClientId}
              currentUser={currentUser}
              isRoot={isRoot}
              pathname={pathname}
              isActive={isActive}
              visibleItems={visibleItems}
              onClose={() => setMobileMenuOpen(false)}
            />
          </div>
        </>
      )}

      {/* Sidebar desktop - permanente */}
      <aside className="hidden lg:flex bg-slate-900/95 border-r border-slate-800/50 h-screen transition-all duration-300 w-64">
        <SidebarContent
          clients={clients}
          activeClientId={activeClientId}
          currentUser={currentUser}
          collapsed={collapsed}
          setCollapsed={setCollapsed}
          isRoot={isRoot}
          pathname={pathname}
          isActive={isActive}
          visibleItems={visibleItems}
          mobile={false}
        />
      </aside>

      {/* Spacer para desktop cuando la sidebar se colapsa */}
      {collapsed && (
        <div className="hidden lg:block w-16 bg-slate-900/95 border-l border-slate-800/50" />
      )}
    </>
  );
}

interface MobileMenuContentProps {
  clients: Client[];
  activeClientId?: string;
  currentUser: AppUser | null;
  isRoot: boolean;
  pathname: string;
  isActive: (href: string) => boolean;
  visibleItems: Array<{ label: string; href: string; icon: any; exact?: boolean; module?: string }>;
  onClose: () => void;
}

function MobileMenuContent({
  clients,
  activeClientId,
  currentUser,
  isRoot,
  pathname,
  isActive,
  visibleItems,
  onClose,
}: MobileMenuContentProps) {
  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="p-2.5 border-b border-slate-800/50 flex items-center justify-between">
        <Link href="/dashboard" className="flex items-center gap-2" onClick={onClose}>
          <div className="h-7 w-7 rounded-lg bg-cyan-500 text-white flex items-center justify-center font-bold text-sm shadow-md">
            S
          </div>
          <span className="font-bold text-base text-white">SLT</span>
        </Link>
        <button
          onClick={onClose}
          className="rounded-lg p-1.5 text-slate-300 hover:text-white hover:bg-slate-800/60 transition"
          aria-label="Cerrar menú"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Cambio de cliente / ambiente */}
      {clients.length > 0 && (
        <div className="p-2.5 border-b border-slate-800/50">
          <ClientSwitcher clients={clients} activeClientId={activeClientId} />
        </div>
      )}

      {/* Nav */}
      <nav className="flex-1 p-2 space-y-1 overflow-y-auto">
        {visibleItems.map((item) => {
          const Icon = item.icon;

          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={onClose}
              className={`flex items-center gap-3 px-2.5 py-1.5 text-sm rounded-lg transition-all duration-200 ${
                isActive(item.href)
                  ? 'bg-cyan-500/15 text-cyan-300 font-semibold'
                  : 'text-slate-300 hover:text-white hover:bg-slate-800/40'
              }`}
            >
              <Icon className={`w-4 h-4 shrink-0 ${isActive(item.href) ? 'text-cyan-400' : 'text-slate-400'}`} />
              <span className="truncate flex-1 text-sm">{item.label}</span>
            </Link>
          );
        })}
      </nav>

      {/* User Info & Logout */}
      <div className="p-2.5 border-t border-slate-800/50">
        <div className="flex items-center gap-2.5 p-2 rounded-lg bg-slate-800/40 mb-2">
          <div className="h-6 w-6 rounded-full bg-cyan-500 text-white flex items-center justify-center font-bold text-[11px] flex-shrink-0">
            {currentUser?.name ? currentUser.name[0].toUpperCase() : 'U'}
          </div>
          <div className="flex-1 min-w-0">
            <span className="text-sm font-medium text-slate-100 block truncate">
              {currentUser?.name || 'Admin'}
            </span>
            <span className="text-[11px] text-slate-300 block">
              {isRoot ? 'SuperAdmin' : currentUser?.role === 'collaborator' ? 'Colaborador' : 'Cliente'}
            </span>
          </div>
        </div>

        <div className="flex flex-col gap-1 text-[11px] text-slate-500">
          <a href="/app/docs/privacy-policy" target="_blank" rel="noopener noreferrer" className="hover:text-cyan-400 transition truncate">
            Política de privacidad
          </a>
          <a href="/app/docs/data-deletion" target="_blank" rel="noopener noreferrer" className="hover:text-cyan-400 transition">
            Eliminar mis datos
          </a>
        </div>
      </div>
    </div>
  );
}

interface SidebarContentProps {
  clients: Client[];
  activeClientId?: string;
  currentUser: AppUser | null;
  collapsed: boolean;
  setCollapsed: (val: boolean) => void;
  isRoot: boolean;
  pathname: string;
  isActive: (href: string) => boolean;
  visibleItems: Array<{ label: string; href: string; icon: any; exact?: boolean; module?: string }>;
  mobile?: boolean;
}

function SidebarContent({
  clients,
  activeClientId,
  currentUser,
  collapsed,
  setCollapsed,
  isRoot,
  pathname,
  isActive,
  visibleItems,
  mobile = false,
}: SidebarContentProps) {
  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className={`p-1.5 border-b border-slate-800/50 flex items-center gap-1.5 ${collapsed ? 'justify-center px-1.5' : 'justify-between px-2.5'}`}>
        <Link href="/dashboard" className="flex items-center gap-1.5">
          <div className="h-7 w-7 rounded-lg bg-cyan-500 text-white flex items-center justify-center font-bold text-sm shadow-md">
            S
          </div>
          {!collapsed && (
            <span className="font-bold text-base text-white">SLT</span>
          )}
        </Link>

        {/* Client Switcher - solo en desktop; visible si hay más de un ambiente accesible */}
        {!mobile && clients.length > 1 && (
          <ClientSwitcher clients={clients} activeClientId={activeClientId} />
        )}

        {/* Botón colapsar */}
        {!mobile && (
          <button
            onClick={() => setCollapsed(!collapsed)}
            className="rounded-lg p-1 text-slate-300 hover:text-cyan-400 hover:bg-slate-800/40 transition"
            aria-label={collapsed ? 'Expandir menú' : 'Colapsar menú'}
          >
            <Settings className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Nav */}
      <nav className="flex-1 p-1 space-y-0.5 overflow-y-auto">
        {visibleItems.map((item) => {
          const Icon = item.icon;

          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex items-center gap-2 px-2 py-0.75 text-xs rounded-lg transition-all duration-200 ${
                isActive(item.href)
                  ? 'bg-cyan-500/15 text-cyan-300 font-semibold'
                  : 'text-slate-300 hover:text-white hover:bg-slate-800/40'
              }`}
            >
              <Icon className={`w-3 h-3 shrink-0 ${isActive(item.href) ? 'text-cyan-400' : 'text-slate-400'}`} />
              {!collapsed && <span className="truncate flex-1 text-xs">{item.label}</span>}
            </Link>
          );
        })}
      </nav>

      {/* User Info & Logout */}
      <div className="p-1.5 border-t border-slate-800/50">
        <div className="flex flex-col gap-0.5 mb-1.5">
          <div className={`flex items-center gap-1.5 p-1.5 rounded-lg bg-slate-800/40 ${
            collapsed ? 'justify-center' : 'justify-between'
          }`}>
            <div className="h-5 w-5 rounded-full bg-cyan-500 text-white flex items-center justify-center font-bold text-[9px] flex-shrink-0">
              {currentUser?.name ? currentUser.name[0].toUpperCase() : 'U'}
            </div>
            {!collapsed && (
              <span className="text-[9px] font-medium text-slate-100 truncate flex-1">
                {currentUser?.name || 'Admin'}
              </span>
            )}
          </div>
          
          <div className={`flex items-center gap-1.5 ${
            collapsed ? 'justify-center' : 'justify-between'
          }`}>
            {!collapsed && (
              <span className="text-[9px] text-slate-300">
                {isRoot ? 'SuperAdmin' : 'Cliente'}
              </span>
            )}
            <form action={logoutUser}>
              <button
                type="submit"
                title="Cerrar Sesión"
                className="rounded-lg p-1 text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition text-[10px]"
              >
                Cerrar
              </button>
            </form>
          </div>
        </div>

        <div className="flex flex-col gap-0.5 text-[9px] text-slate-500">
          <a href="/app/docs/privacy-policy" target="_blank" rel="noopener noreferrer" className="hover:text-cyan-400 transition truncate">
            Política de privacidad
          </a>
          <a href="/app/docs/data-deletion" target="_blank" rel="noopener noreferrer" className="hover:text-cyan-400 transition">
            Eliminar mis datos
          </a>
        </div>
      </div>
    </div>
  );
}