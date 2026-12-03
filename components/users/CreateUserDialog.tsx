'use client';

import React, { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { createUserAccount } from '@/app/actions/auth';
import { Client, UserRole } from '@/types/database';
import { DASHBOARD_MODULES, ModuleKey } from '@/lib/modules';
import { Plus, Loader2 } from 'lucide-react';

interface CreateUserDialogProps {
  clients: Client[];
}

type RoleValue = UserRole | '';

export function CreateUserDialog({ clients }: CreateUserDialogProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<RoleValue>('collaborator');
  const [clientId, setClientId] = useState<string>(clients[0]?.id || '');
  const [clientIds, setClientIds] = useState<string[]>([]);
  const [allModules, setAllModules] = useState(true);
  const [selectedModules, setSelectedModules] = useState<Set<ModuleKey>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const toggleClient = (id: string) => {
    setClientIds((prev) =>
      prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id]
    );
  };

  const toggleModule = (key: ModuleKey) => {
    setSelectedModules((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name || !email || !password) return;

    const effectiveRole = role || 'collaborator';

    if (effectiveRole === 'client_admin' && !clientId) {
      setError('Selecciona el cliente / ambiente para este usuario');
      return;
    }
    if (effectiveRole === 'collaborator' && clientIds.length === 0) {
      setError('Selecciona al menos un ambiente para habilitar');
      return;
    }

    setError(null);
    startTransition(async () => {
      const res = await createUserAccount({
        name,
        email,
        password,
        role: effectiveRole,
        client_id: effectiveRole === 'client_admin' ? clientId : null,
        client_ids: effectiveRole === 'collaborator' ? clientIds : undefined,
        // null = sin restricción; si no, la lista de módulos seleccionados
        modules:
          effectiveRole === 'root' || allModules
            ? null
            : Array.from(selectedModules),
      });

      if (!res.success) {
        setError(res.error || 'Error al crear usuario');
      } else {
        setName('');
        setEmail('');
        setPassword('');
        setClientIds([]);
        setAllModules(true);
        setSelectedModules(new Set());
        setRole('collaborator');
        setOpen(false);
        router.refresh();
      }
    });
  };

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="flex items-center gap-2 px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium transition shadow-sm"
      >
        <Plus className="w-4 h-4" />
        Nuevo Usuario
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-md w-full shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="p-6">
              <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100 mb-1">
                Crear Usuario del Sistema
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
                Crea colaboradores para ambientes específicos con los módulos que necesiten.
              </p>

              {error && (
                <div className="p-3 mb-4 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                  {error}
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Nombre Completo *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Juan Pérez"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-transparent focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Email de Acceso *
                  </label>
                  <input
                    type="email"
                    required
                    placeholder="juan@empresa.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-transparent focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Contraseña *
                  </label>
                  <input
                    type="password"
                    required
                    placeholder="Mínimo 6 caracteres"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-transparent focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Rol del Usuario *
                  </label>
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value as RoleValue)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                  >
                    <option value="collaborator">Colaborador (Unos o varios ambientes + módulos)</option>
                    <option value="client_admin">Admin de Cliente (Un solo ambiente, todos los módulos)</option>
                    <option value="root">SuperAdmin Root (Acceso global a todo)</option>
                  </select>
                </div>

                {role === 'client_admin' && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Ambiente Asignado *
                    </label>
                    <select
                      value={clientId}
                      onChange={(e) => setClientId(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-800 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                    >
                      {clients.map((c, idx) => (
                        <option key={c.id || `client-${idx}`} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {role === 'collaborator' && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Ambientes Habilitados *
                    </label>
                    <div className="space-y-1.5 max-h-32 overflow-y-auto border border-slate-200 dark:border-slate-700 rounded-lg p-2.5">
                      {clients.map((c, idx) => (
                        <label key={c.id || `client-${idx}`} className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
                          <input
                            type="checkbox"
                            checked={clientIds.includes(c.id)}
                            onChange={() => toggleClient(c.id)}
                            className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                          />
                          {c.name}
                        </label>
                      ))}
                      {clients.length === 0 && (
                        <p className="text-xs text-slate-400">No hay clientes creados aún</p>
                      )}
                    </div>
                  </div>
                )}

                {role !== 'root' && (
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                        Módulos de Acceso
                      </label>
                      {role === 'collaborator' && (
                        <label className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                          <input
                            type="checkbox"
                            checked={allModules}
                            onChange={(e) => setAllModules(e.target.checked)}
                            className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                          />
                          Todos los módulos
                        </label>
                      )}
                    </div>

                    {role === 'collaborator' && !allModules ? (
                      <div className="grid grid-cols-2 gap-1.5 border border-slate-200 dark:border-slate-700 rounded-lg p-2.5 max-h-40 overflow-y-auto">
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
                        {role === 'client_admin'
                          ? 'El Admin de Cliente accede a todos los módulos de su ambiente.'
                          : 'El usuario accede a todos los módulos de los ambientes habilitados.'}
                      </p>
                    )}
                  </div>
                )}

                <div className="flex justify-end gap-2.5 pt-3">
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    disabled={isPending}
                    className="px-3.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={isPending}
                    className="flex items-center gap-2 px-4 py-2 text-xs font-medium bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg transition disabled:opacity-50"
                  >
                    {isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    Crear Usuario
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
