'use client';

import React, { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { updateUserPermissions } from '@/app/actions/auth';
import { AppUser, Client } from '@/types/database';
import { DASHBOARD_MODULES, ModuleKey, moduleLabel } from '@/lib/modules';
import { Loader2, Shield, X } from 'lucide-react';

interface UserPermissionsDialogProps {
  user: AppUser;
  clients: Client[];
  onClose: () => void;
}

/**
 * Diálogo para editar los permisos de un usuario existente:
 * ambientes habilitados + módulos de acceso.
 */
export function UserPermissionsDialog({ user, clients, onClose }: UserPermissionsDialogProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const [clientIds, setClientIds] = useState<string[]>(
    user.client_ids && user.client_ids.length > 0
      ? user.client_ids
      : user.client_id
        ? [user.client_id]
        : []
  );
  const [allModules, setAllModules] = useState(user.modules === null || user.modules === undefined);
  const [selectedModules, setSelectedModules] = useState<Set<ModuleKey>>(
    new Set<ModuleKey>((user.modules || []) as ModuleKey[])
  );

  const isClientAdmin = user.role === 'client_admin';
  // client_admin: solo un ambiente (el primero seleccionado)
  const effectiveClientIds = isClientAdmin ? clientIds.slice(0, 1) : clientIds;

  const toggleClient = (id: string) => {
    setClientIds((prev) => {
      if (isClientAdmin) return [id]; // solo uno
      return prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id];
    });
  };

  const toggleModule = (key: ModuleKey) => {
    setSelectedModules((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleSave = () => {
    setError(null);

    if (effectiveClientIds.length === 0) {
      setError('Selecciona al menos un ambiente habilitado para este usuario');
      return;
    }

    startTransition(async () => {
      const res = await updateUserPermissions(user.id, {
        client_ids: effectiveClientIds,
        modules: allModules ? null : Array.from(selectedModules),
      });

      if (!res.success) {
        setError(res.error || 'Error al guardar permisos');
      } else {
        setSuccess(true);
        setTimeout(() => {
          router.refresh();
          onClose();
        }, 700);
      }
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-md w-full shadow-2xl max-h-[90vh] overflow-y-auto">
        <div className="p-6">
          <div className="flex items-start justify-between mb-1">
            <div>
              <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Shield className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                Permisos: {user.name}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {user.email} ·{' '}
                {user.role === 'root' ? 'SuperAdmin Root' : user.role === 'client_admin' ? 'Admin de Cliente' : 'Colaborador'}
              </p>
            </div>
            <button
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg transition"
              aria-label="Cerrar"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {user.role === 'root' && (
            <div className="p-3 mb-4 rounded-lg bg-amber-50 border border-amber-200 text-amber-700 text-xs">
              El usuario Root tiene acceso global. No se pueden restringir sus ambientes ni módulos.
            </div>
          )}

          {user.role !== 'root' && (
            <>
              <div className="mb-4">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  {isClientAdmin ? 'Ambiente Asignado' : 'Ambientes Habilitados'}
                </label>
                <div className="space-y-1.5 max-h-32 overflow-y-auto border border-slate-200 dark:border-slate-700 rounded-lg p-2.5">
                  {clients.map((c, idx) => (
                    <label key={c.id || `client-${idx}`} className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
                      <input
                        type="checkbox"
                        checked={clientIds.includes(c.id)}
                        onChange={() => toggleClient(c.id)}
                        disabled={isClientAdmin}
                        className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 disabled:opacity-40"
                      />
                      {c.name}
                    </label>
                  ))}
                  {clients.length === 0 && (
                    <p className="text-xs text-slate-400">No hay clientes creados aún</p>
                  )}
                </div>
                {isClientAdmin && (
                  <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1">
                    El Admin de Cliente se asocia a un único ambiente (el primero marcado).
                  </p>
                )}
              </div>

              <div className="mb-5">
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Módulos de Acceso
                  </label>
                  <label className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                    <input
                      type="checkbox"
                      checked={allModules}
                      onChange={(e) => setAllModules(e.target.checked)}
                      className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    Todos los módulos
                  </label>
                </div>

                {!allModules ? (
                  <div className="grid grid-cols-2 gap-1.5 border border-slate-200 dark:border-slate-700 rounded-lg p-2.5 max-h-44 overflow-y-auto">
                    {DASHBOARD_MODULES.map((m) => (
                      <label key={m.key} className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                        <input
                          type="checkbox"
                          checked={selectedModules.has(m.key)}
                          onChange={() => toggleModule(m.key)}
                          className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                        />
                        {m.label}
                      </label>
                    ))}
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-400 dark:text-slate-500">
                    El usuario tiene acceso a todos los módulos de sus ambientes.
                  </p>
                )}
              </div>
            </>
          )}

          {error && (
            <div className="p-3 mb-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs">
              {error}
            </div>
          )}
          {success && (
            <div className="p-3 mb-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs">
              Permisos actualizados correctamente.
            </div>
          )}

          <div className="flex justify-end gap-2.5">
            <button
              onClick={onClose}
              disabled={isPending}
              className="px-3.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition"
            >
              Cancelar
            </button>
            {user.role !== 'root' && (
              <button
                onClick={handleSave}
                disabled={isPending}
                className="flex items-center gap-2 px-4 py-2 text-xs font-medium bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg transition disabled:opacity-50"
              >
                {isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Shield className="w-3.5 h-3.5" />}
                Guardar Permisos
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Resumen legible de los permisos de un usuario para mostrar en la tabla. */
export function summarizePermissions(user: AppUser, clients: Client[]): string {
  const envNames =
    user.role === 'root'
      ? 'Global (todos)'
      : user.client_ids && user.client_ids.length > 0
        ? user.client_ids
            .map((id) => clients.find((c) => c.id === id)?.name || '—')
            .join(', ')
        : user.client_id
          ? clients.find((c) => c.id === user.client_id)?.name || 'Asignado'
          : 'Sin ambiente';

  if (user.role === 'root') return envNames;
  if (user.modules === null || user.modules === undefined) {
    return `${envNames} · Todos los módulos`;
  }
  if (user.modules.length === 0) return `${envNames} · Sin módulos`;
  const top = user.modules.slice(0, 3).map(moduleLabel).join(', ');
  const extra = user.modules.length > 3 ? ` +${user.modules.length - 3}` : '';
  return `${envNames} · ${top}${extra}`;
}
