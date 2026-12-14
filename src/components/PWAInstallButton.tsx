import React, { useState } from 'react';
import { Download } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="h-9 px-3 rounded-lg bg-[#b58938] hover:bg-[#9f772f] text-neutral-950 text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>Instalar App</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowGuide(true)}
          className="h-9 px-3 rounded-lg border border-neutral-700 text-neutral-200 hover:bg-neutral-800 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span>Instalar App</span>
        </button>

        {showGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
            <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl border border-neutral-200 text-neutral-900">
              <h3 className="text-base font-bold">Instalar no iPhone / iPad</h3>
              <p className="mt-2 text-sm text-neutral-600 leading-relaxed">
                1. Toque no ícone de <strong>Compartilhar</strong> na barra do Safari.
                <br />
                2. Role e toque em <strong>Adicionar à Tela de Início</strong>.
              </p>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="mt-4 w-full h-11 rounded-xl bg-neutral-950 text-white text-sm font-semibold cursor-pointer"
              >
                Entendi
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  // Fallback for Android Chrome before prompt fires or desktop browsers
  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        className="h-9 px-3 rounded-lg border border-neutral-700 text-neutral-200 hover:bg-neutral-800 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>Instalar no Celular</span>
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl border border-neutral-200 text-neutral-900">
            <h3 className="text-base font-bold">Instalar Aplicativo no Celular</h3>
            <p className="mt-2 text-sm text-neutral-600 leading-relaxed">
              No Chrome do Android, toque nos <strong>3 pontinhos (⋮)</strong> no canto superior e selecione{' '}
              <strong>Instalar aplicativo</strong> ou <strong>Adicionar à tela inicial</strong>. Ele funcionará como um app nativo e também offline.
            </p>
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-4 w-full h-11 rounded-xl bg-neutral-950 text-white text-sm font-semibold cursor-pointer"
            >
              Fechar
            </button>
          </div>
        </div>
      )}
    </>
  );
};
