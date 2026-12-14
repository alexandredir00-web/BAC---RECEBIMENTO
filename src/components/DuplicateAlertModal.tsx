import React from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { NewRouteEntryPayload, SimilarEntryMatch } from '../types';
import { formatBRL, formatDateBR } from '../utils/storage';

interface DuplicateAlertModalProps {
  candidate: NewRouteEntryPayload;
  matches: SimilarEntryMatch[];
  isSubmitting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export const DuplicateAlertModal: React.FC<DuplicateAlertModalProps> = ({
  candidate,
  matches,
  isSubmitting,
  onCancel,
  onConfirm,
}) => {
  if (matches.length === 0) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="duplicate-modal-title"
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4"
    >
      <div className="w-full max-w-md bg-white rounded-2xl border border-amber-300 shadow-2xl overflow-hidden">
        <div className="bg-amber-600 text-white px-5 py-4 flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-6 h-6 shrink-0 mt-0.5" />
            <div>
              <h2 id="duplicate-modal-title" className="text-base font-bold">
                Possível Lançamento Duplicado
              </h2>
              <p className="text-xs text-amber-100 mt-0.5">
                Encontramos um registro semelhante no dia{' '}
                {formatDateBR(candidate.dataRota)}. Confira antes de salvar.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Fechar alerta"
            className="text-white/80 hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[65vh] overflow-y-auto">
          <div className="space-y-2.5">
            <p className="text-xs font-bold uppercase tracking-wider text-neutral-500">
              Já lançado hoje:
            </p>
            {matches.map(({ entry, reason }) => (
              <div
                key={entry.id}
                className="p-3 rounded-xl border border-amber-200 bg-amber-50/70 text-xs space-y-1"
              >
                <p className="font-bold text-amber-950">{reason}</p>
                <p className="font-semibold text-neutral-900">
                  [{entry.codigoCliente || '—'}] {entry.nomeCliente}
                </p>
                <p className="text-neutral-700 font-mono-tabular">
                  {formatBRL(entry.valor)} · {entry.formaPagamento} ·{' '}
                  {entry.situacaoTitulo}
                  {entry.duplicata ? ` · Dup. ${entry.duplicata}` : ''}
                </p>
                {entry.pagoPorTerceiro && entry.nomePagador && (
                  <p className="text-amber-900">
                    Pago por (3º): {entry.nomePagador}
                  </p>
                )}
              </div>
            ))}
          </div>

          <div className="p-3 rounded-xl border border-neutral-200 bg-stone-50 text-xs space-y-1">
            <p className="font-bold uppercase tracking-wider text-neutral-500 text-[10px]">
              Novo lançamento que você está enviando:
            </p>
            <p className="font-semibold text-neutral-900">
              [{candidate.codigoCliente || '—'}] {candidate.nomeCliente}
            </p>
            <p className="text-neutral-700 font-mono-tabular">
              {formatBRL(candidate.valor)} · {candidate.formaPagamento} ·{' '}
              {candidate.situacaoTitulo}
              {candidate.duplicata ? ` · Dup. ${candidate.duplicata}` : ''}
            </p>
          </div>

          <p className="text-xs font-semibold text-neutral-800 text-center">
            Tem certeza que deseja registrar este novo lançamento mesmo assim?
          </p>
        </div>

        <div className="px-5 py-4 bg-stone-50 border-t border-neutral-200 flex flex-col sm:flex-row gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            disabled={isSubmitting}
            className="flex-1 min-h-[46px] px-4 rounded-xl border border-neutral-300 bg-white hover:bg-neutral-100 text-neutral-900 text-xs font-bold cursor-pointer"
          >
            Cancelar (Não Lançar)
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isSubmitting}
            className="flex-1 min-h-[46px] px-4 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
          >
            {isSubmitting ? 'Salvando...' : 'Sim, Confirmar Lançamento'}
          </button>
        </div>
      </div>
    </div>
  );
};
