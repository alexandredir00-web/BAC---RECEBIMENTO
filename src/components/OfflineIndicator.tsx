import React from 'react';
import { WifiOff, RefreshCw } from 'lucide-react';
import { useOnlineStatus } from '../hooks/usePWAInstall';

interface OfflineIndicatorProps {
  pendingCount: number;
}

export const OfflineIndicator: React.FC<OfflineIndicatorProps> = ({
  pendingCount,
}) => {
  const isOnline = useOnlineStatus();

  if (isOnline && pendingCount === 0) return null;

  return (
    <div
      role="status"
      className={`no-print px-3 py-2 text-xs font-semibold flex items-center justify-center gap-2 border-b ${
        !isOnline
          ? 'bg-amber-100 border-amber-300 text-amber-950'
          : 'bg-blue-50 border-blue-200 text-blue-900'
      }`}
    >
      {!isOnline ? (
        <>
          <WifiOff className="w-3.5 h-3.5 shrink-0" />
          <span>
            Modo Offline — Os lançamentos estão sendo salvos no aparelho e serão sincronizados automaticamente ao voltar a internet.
          </span>
        </>
      ) : (
        <>
          <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
          <span>
            Sincronizando {pendingCount}{' '}
            {pendingCount === 1 ? 'lançamento pendente' : 'lançamentos pendentes'} com a planilha...
          </span>
        </>
      )}
    </div>
  );
};
