import React, { useState } from 'react';
import {
  FileSpreadsheet,
  Copy,
  Check,
  ExternalLink,
  Link2,
  AlertCircle,
  Loader2,
} from 'lucide-react';
import codeGsSource from '../../google-apps-script/Code.gs?raw';
import { isValidAppsScriptUrl, pingAppsScript } from '../services/sheetsApi';

interface SheetsSetupCardProps {
  initialUrl?: string;
  onConnectUrl: (url: string, pinClaimed: boolean) => void;
  onUseLocalMode?: () => void;
  onCancel?: () => void;
}

export const SheetsSetupCard: React.FC<SheetsSetupCardProps> = ({
  initialUrl = '',
  onConnectUrl,
  onUseLocalMode,
  onCancel,
}) => {
  const [urlInput, setUrlInput] = useState(initialUrl);
  const [copiedScript, setCopiedScript] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [error, setError] = useState('');

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(codeGsSource);
      setCopiedScript(true);
      window.setTimeout(() => setCopiedScript(false), 2500);
    } catch {
      setError(
        'Não foi possível copiar automaticamente. Abra o arquivo google-apps-script/Code.gs no repositório.'
      );
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const trimmed = urlInput.trim();
    if (!isValidAppsScriptUrl(trimmed)) {
      setError(
        'Cole a URL completa do App da Web do Google Apps Script (começa com https://script.google.com/macros/s/ e termina com /exec).'
      );
      return;
    }

    setIsTesting(true);
    try {
      const res = await pingAppsScript(trimmed);
      onConnectUrl(trimmed, Boolean(res.pinClaimed));
    } catch (err) {
      setError(
        err instanceof Error
          ? `${err.message} Verifique se implantou como "App da Web" e marcou "Quem pode acessar: Qualquer pessoa".`
          : 'Não foi possível conectar ao Apps Script.'
      );
    } finally {
      setIsTesting(false);
    }
  };

  return (
    <div className="min-h-screen bg-stone-100 flex items-center justify-center p-4">
      <div className="max-w-xl w-full bg-white rounded-2xl border border-neutral-200 shadow-sm overflow-hidden">
        <div className="bg-neutral-950 text-white px-6 py-5 border-b-2 border-[#b58938]">
          <div className="flex items-center justify-between gap-3">
            <div>
              <span className="text-xs font-semibold uppercase tracking-widest text-[#b58938]">
                Idnari &amp; JMF Cosméticos
              </span>
              <h1 className="text-base sm:text-lg font-bold mt-0.5">
                Conectar Google Planilhas (100% Gratuito)
              </h1>
            </div>
            <FileSpreadsheet className="w-7 h-7 text-[#b58938] shrink-0" />
          </div>
          <p className="text-xs text-neutral-300 mt-1.5">
            Sem Firebase e sem custos. Os lançamentos vão direto para sua Planilha Google com Dashboard e gráficos automáticos.
          </p>
        </div>

        <div className="p-6 space-y-5 text-sm text-neutral-700">
          <ol className="space-y-3 text-xs sm:text-sm">
            <li className="flex items-start gap-2.5">
              <span className="w-6 h-6 rounded-full bg-neutral-950 text-[#b58938] text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                1
              </span>
              <div className="space-y-1">
                <p className="font-semibold text-neutral-900">
                  Abra uma Planilha Google nova
                </p>
                <a
                  href="https://sheets.new"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1f4e78] underline"
                >
                  <span>Criar Planilha Google agora (sheets.new)</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </li>

            <li className="flex items-start gap-2.5">
              <span className="w-6 h-6 rounded-full bg-neutral-950 text-[#b58938] text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                2
              </span>
              <div className="space-y-2 flex-1">
                <p className="font-semibold text-neutral-900">
                  Cole o script da planilha e crie as abas + Dashboards
                </p>
                <p className="text-xs text-neutral-600">
                  Na planilha, vá em <strong>Extensões → Apps Script</strong>, apague tudo, cole o código abaixo, salve e clique em{' '}
                  <strong>Executar (setupPlanilha)</strong>.
                </p>
                <button
                  type="button"
                  onClick={() => void handleCopyCode()}
                  className="h-9 px-3.5 rounded-lg border border-neutral-300 bg-stone-50 hover:bg-stone-100 text-neutral-900 text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
                >
                  {copiedScript ? (
                    <>
                      <Check className="w-4 h-4 text-emerald-700" />
                      <span>Código Code.gs copiado!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4 text-[#b58938]" />
                      <span>Copiar Código Completo (Code.gs)</span>
                    </>
                  )}
                </button>
              </div>
            </li>

            <li className="flex items-start gap-2.5">
              <span className="w-6 h-6 rounded-full bg-neutral-950 text-[#b58938] text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                3
              </span>
              <div>
                <p className="font-semibold text-neutral-900">
                  Implantar como App da Web
                </p>
                <p className="text-xs text-neutral-600 mt-0.5">
                  No Apps Script, clique em <strong>Implantar → Nova implantação → App da Web</strong>. Em <em>Executar como</em> deixe <strong>Eu</strong>, e em <em>Quem pode acessar</em> marque{' '}
                  <strong>Qualquer pessoa</strong>.
                </p>
              </div>
            </li>
          </ol>

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3 pt-2 border-t border-neutral-200">
            <div>
              <label
                htmlFor="apps-script-url-input"
                className="flex items-center gap-1.5 text-xs font-bold text-neutral-800 mb-1.5"
              >
                <Link2 className="w-3.5 h-3.5 text-[#1f4e78]" />
                <span>4. Cole aqui a URL gerada do App da Web (/exec)</span>
              </label>
              <input
                id="apps-script-url-input"
                type="url"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="https://script.google.com/macros/s/.../exec"
                required
                className="w-full min-h-[46px] px-3.5 rounded-xl border border-neutral-300 bg-white text-xs sm:text-sm font-mono-tabular text-neutral-900 focus:outline-none focus:ring-2 focus:ring-[#1f4e78]"
              />
            </div>

            {error && (
              <div className="flex items-start gap-2 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-900 font-medium">
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <div className="flex flex-wrap gap-2.5">
              {onCancel && (
                <button
                  type="button"
                  onClick={onCancel}
                  className="h-11 px-4 rounded-xl border border-neutral-300 text-neutral-700 text-xs font-semibold cursor-pointer"
                >
                  Voltar
                </button>
              )}
              <button
                type="submit"
                disabled={isTesting}
                className="flex-1 h-11 px-4 rounded-xl bg-neutral-950 hover:bg-neutral-800 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {isTesting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-[#b58938]" />
                    <span>Testando conexão com a planilha...</span>
                  </>
                ) : (
                  <span>Testar e Conectar Planilha</span>
                )}
              </button>
            </div>
          </form>

          {onUseLocalMode && (
            <div className="pt-2 border-t border-neutral-100 text-center">
              <button
                type="button"
                onClick={onUseLocalMode}
                className="text-xs text-neutral-500 hover:text-neutral-900 underline cursor-pointer"
              >
                Usar modo de teste local neste aparelho antes de conectar a planilha
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
