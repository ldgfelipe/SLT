'use client';

import React, { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { deleteUserAccount } from '@/app/actions/auth';
import { AppUser, Client } from '@/types/database';
import { ShieldCheck, User, Trash2, Mail, Shield, UserCog } from 'lucide-react';
import { UserPermissionsDialog, summarizePermissions } from '@/components/users/UserPermissionsDialog';

interface UsersListProps {
  users: AppUser[];
  clients: Client[];
  currentUserId: string;
}

export function UsersList({ users, clients, currentUserId }: UsersListProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [editingUser, setEditingUser] = useState<AppUser | null>(null);

  const handleDelete = (userId: string, userName: string) => {
    if (!confirm(`¿Eliminar al usuario "${userName}"?`)) return;
    startTransition(async () => {
      const res = await deleteUserAccount(userId);
      if (!res.success) {
        alert(res.error || 'No se pudo eliminar el usuario');
      } else {
        router.refresh();
      }
    });
  };

  const roleBadge = (user: AppUser) => {
    if (user.role === 'root') {
      return (
        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-purple-50 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300 border border-purple-200 dark:border-purple-800">
          SuperAdmin Root
        </span>
      );
    }
    if (user.role === 'collaborator') {
      return (
        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
          Colaborador
        </span>
      );
    }
    return (
      <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
        Admin Cliente
      </span>
    );
  };

  const roleIcon = (user: AppUser) => {
    if (user.role === 'root') {
      return (
        <div className="h-8 w-8 rounded-full bg-purple-100 text-purple-700 dark:bg-purple-950 dark:text-purple-300 flex items-center justify-center shrink-0">
          <ShieldCheck className="w-4 h-4" />
        </div>
      );
    }
    if (user.role === 'collaborator') {
      return (
        <div className="h-8 w-8 rounded-full bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400 flex items-center justify-center shrink-0">
          <UserCog className="w-4 h-4" />
        </div>
      );
    }
    return (
      <div className="h-8 w-8 rounded-full bg-indigo-50 text-indigo-600 dark:bg-indigo-950 dark:text-indigo-400 flex items-center justify-center shrink-0">
        <User className="w-4 h-4" />
      </div>
    );
  };

  return (
    <>
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-sm">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 dark:bg-slate-800/50 text-slate-500 text-xs font-semibold uppercase tracking-wider border-b border-slate-200 dark:border-slate-800">
            <tr>
              <th className="px-5 py-3.5">Usuario</th>
              <th className="px-5 py-3.5">Rol</th>
              <th className="px-5 py-3.5">Ambientes y Módulos</th>
              <th className="px-5 py-3.5 text-right">Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {users.map((user) => {
              const isSelf = user.id === currentUserId;
              const userKey = user.id || 'unknown';
              return (
                <tr key={userKey} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition">
                  <td className="px-5 py-4">
                    <div className="flex items-center gap-2.5">
                      {roleIcon(user)}
                      <div className="min-w-0">
                        <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                          {user.name}
                        </div>
                        <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400 text-xs">
                          <Mail className="w-3.5 h-3.5 text-slate-400" />
                          <span className="truncate">{user.email}</span>
                          {isSelf && (
                            <span className="text-[10px] text-indigo-600 font-semibold">(Tú)</span>
                          )}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="px-5 py-4">{roleBadge(user)}</td>
                  <td className="px-5 py-4 text-slate-600 dark:text-slate-400 text-xs max-w-xs">
                    <span className="block truncate" title={summarizePermissions(user, clients)}>
                      {summarizePermissions(user, clients)}
                    </span>
                  </td>
                  <td className="px-5 py-4">
                    <div className="flex items-center justify-end gap-1">
                      {!isSelf && user.role !== 'root' && (
                        <button
                          onClick={() => setEditingUser(user)}
                          className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 rounded-lg transition"
                          title="Editar permisos"
                        >
                          <Shield className="w-4 h-4" />
                        </button>
                      )}
                      {!isSelf && (
                        <button
                          onClick={() => handleDelete(user.id, user.name)}
                          disabled={isPending}
                          className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg transition"
                          title="Eliminar usuario"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {editingUser && (
        <UserPermissionsDialog
          user={editingUser}
          clients={clients}
          onClose={() => setEditingUser(null)}
        />
      )}
    </>
  );
}
