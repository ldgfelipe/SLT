'use client';

import React, { useState, useEffect, useRef, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Bell, Building2, Loader2 } from 'lucide-react';
import { setActiveClient } from '@/app/actions/clients';

interface LeadNotification {
  id: string;
  name: string;
  email: string;
  created_at: string;
}

interface NotificationBellProps {
  activeClientId: string | undefined;
}

export function NotificationBell({ activeClientId }: NotificationBellProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [newLeadsCount, setNewLeadsCount] = useState(0);
  const [showDropdown, setShowDropdown] = useState(false);
  const [recentLeads, setRecentLeads] = useState<LeadNotification[]>([]);
  const [clientName, setClientName] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const bellRef = useRef<HTMLDivElement>(null);

  // Cargar leads nuevos (últimas 24h) del cliente activo, cada 60s
  useEffect(() => {
    if (!activeClientId) return;

    let cancelled = false;

    const loadNewLeads = async () => {
      setLoading(true);
      try {
        const response = await fetch(
          `/api/notifications/leads?clientId=${encodeURIComponent(activeClientId)}`,
          { cache: 'no-store' }
        );
        if (!response.ok) throw new Error('Error al cargar notificaciones');
        const data = await response.json();
        if (cancelled) return;
        setNewLeadsCount(data.count ?? 0);
        setRecentLeads(data.leads ?? []);
        setClientName(data.clientName ?? null);
      } catch (error) {
        console.error('Error cargando notificaciones:', error);
        if (!cancelled) {
          setNewLeadsCount(0);
          setRecentLeads([]);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    loadNewLeads();
    const interval = setInterval(loadNewLeads, 60 * 1000);

    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [activeClientId]);

  // Cerrar dropdown al hacer clic fuera
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (bellRef.current && !bellRef.current.contains(event.target as Node)) {
        setShowDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Navegar al pipeline del cliente del lead (mismo patrón que ClientSwitcher)
  const goToPipeline = (clientId: string) => {
    setShowDropdown(false);
    startTransition(async () => {
      await setActiveClient(clientId);
      router.push('/dashboard');
      router.refresh();
    });
  };

  return (
    <div ref={bellRef} className="fixed top-4 right-4 z-50">
      <button
        onClick={() => setShowDropdown((prev) => !prev)}
        className="relative p-2 rounded-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-sm hover:bg-slate-50 dark:hover:bg-slate-700 transition"
        aria-label="Notificaciones de leads"
      >
        {loading ? (
          <Loader2 className="h-5 w-5 text-slate-500 animate-spin" aria-hidden="true" />
        ) : (
          <Bell className="h-5 w-5 text-slate-500" aria-hidden="true" />
        )}
        {newLeadsCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[1.25rem] h-5 px-1 rounded-full bg-indigo-600 text-white text-[10px] font-semibold flex items-center justify-center">
            {newLeadsCount > 99 ? '99+' : newLeadsCount}
          </span>
        )}
      </button>

      {showDropdown && (
        <div
          className="absolute right-0 top-full mt-2 w-72 bg-white dark:bg-slate-800 rounded-lg shadow-xl border border-slate-200 dark:border-slate-700 z-50"
          role="menu"
          aria-label="Leads recientes"
        >
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-700 px-4 py-3">
            <div className="flex items-center gap-2 min-w-0">
              <Building2 className="h-4 w-4 text-indigo-600 dark:text-indigo-400 shrink-0" aria-hidden="true" />
              <span className="text-sm font-medium text-slate-700 dark:text-slate-100 truncate">
                {clientName || 'Leads Recientes'}
              </span>
            </div>
            {newLeadsCount > 0 && (
              <span className="text-xs px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 shrink-0 ml-2">
                {newLeadsCount} nuevo{newLeadsCount !== 1 ? 's' : ''} (24h)
              </span>
            )}
          </div>

          <div className="max-h-64 overflow-y-auto">
            {recentLeads.length === 0 ? (
              <p className="text-xs text-slate-400 dark:text-slate-500 py-6 text-center px-4">
                No hay leads nuevos en las últimas 24 horas
              </p>
            ) : (
              recentLeads.map((lead) => (
                <button
                  key={lead.id}
                  onClick={() => goToPipeline(activeClientId!)}
                  className="w-full text-left px-4 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-700/60 transition"
                >
                  <div className="flex items-start gap-3">
                    <div className="w-2 h-2 rounded-full bg-indigo-500 shrink-0 mt-1.5" />
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium text-slate-800 dark:text-slate-100 truncate">
                        {lead.name}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {lead.email}
                      </div>
                      <div className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">
                        {new Date(lead.created_at).toLocaleString('es-MX', {
                          day: '2-digit',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </div>
                    </div>
                  </div>
                </button>
              ))
            )}
          </div>

          {recentLeads.length > 0 && (
            <div className="border-t border-slate-200 dark:border-slate-700 p-2">
              <button
                onClick={() => goToPipeline(activeClientId!)}
                disabled={isPending}
                className="w-full text-center text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 rounded py-2 transition disabled:opacity-60"
              >
                {isPending ? 'Abriendo pipeline…' : 'Ir al pipeline del cliente →'}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
