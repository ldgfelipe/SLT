'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Plus } from 'lucide-react';
import { CampaignGeneratorDialog } from '@/components/growth/CampaignGeneratorDialog';

interface CampaignGeneratorLauncherProps {
  clientId: string;
  clientName: string;
  existingAnalyses?: Array<{
    id: string;
    business_name: string;
    category: string;
    target_audience: string;
    competitors: string[];
    key_messages: string[];
    insights: string[];
    created_at: string;
  }>;
}

export function CampaignGeneratorLauncher({
  clientId,
  clientName,
  existingAnalyses = [],
}: CampaignGeneratorLauncherProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  const handleClose = () => {
    setOpen(false);
    // Al cerrar tras generar, la campaña nueva debe verse en la tabla.
    router.refresh();
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-2 rounded-lg bg-[#00d4ff] px-4 py-2 text-sm font-semibold text-[#06152b] transition hover:bg-cyan-300"
      >
        <Plus className="h-4 w-4" />
        Generar campaña
      </button>
      <CampaignGeneratorDialog
        open={open}
        onClose={handleClose}
        clientId={clientId}
        clientName={clientName}
        existingAnalyses={existingAnalyses}
      />
    </>
  );
}
