'use client';

import React, { useEffect } from 'react';
import { useContactsPolling, usePipelinePolling } from '@/lib/hooks/usePolling';
import { Client } from '@/types/database';

interface UserRealtimeProps {
  clients: Client[];
  currentUserId: string;
}

export function UserRealtime({ clients, currentUserId }: UserRealtimeProps) {
  // ✅ Iniciar polling reactivo de contactos y pipeline (15s interval)
  const clientIdForPolling = currentUserId ? 
    (clients.find(c => c.id === currentUserId)?.id || '00000000-0000-0000-0000-000000000000') 
    : '00000000-0000-0000-0000-000000000000';

  useContactsPolling(clientIdForPolling, {
    onDataChange: (newData, oldData) => {
      console.log('[Polling Usuarios] Contactos actualizados:', newData.length);
    },
  });

  usePipelinePolling(clientIdForPolling, {
    onDataChange: (newData, oldData) => {
      console.log('[Polling Pipeline] Pipeline actualizado para cliente', currentUserId);
    },
  });

  // No renderizar nada visible, solo ejecutar los efectos de polling
  return null;
}