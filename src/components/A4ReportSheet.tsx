import React, { useMemo } from 'react';
import { Trash2 } from 'lucide-react';
import {
  PAYMENT_METHODS,
  PaymentMethod,
  RECEIPT_ORIGINS,
  ReceiptOrigin,
  RouteEntry,
  SETTLEMENT_STATUSES,
  SettlementStatus,
} from '../types';
import {
  DEFAULT_CONSULTORA_NAME,
  formatBRL,
  formatDateBR,
} from '../utils/storage';

interface A4ReportSheetProps {
  entries: RouteEntry[];
  selectedDate: string;
  selectedConsultora: string; // 'Todas' or specific name
  onDeleteEntry?: (id: string) => void;
  showDeleteControls?: boolean;
  isDayLocked?: boolean;
}

export const A4ReportSheet: React.FC<A4ReportSheetProps> = ({
  entries,
  selectedDate,
  selectedConsultora,
  onDeleteEntry,
  showDeleteControls = true,
  isDayLocked = false,
}) => {
  const canDelete = showDeleteControls && !isDayLocked;

  const consultoraDisplay = useMemo(() => {
    if (selectedConsultora !== 'Todas') {
      return selectedConsultora;
    }
    const uniqueNames = Array.from(
      new Set(entries.map((e) => e.consultora.trim()).filter(Boolean))
    );
    if (uniqueNames.length === 0) return DEFAULT_CONSULTORA_NAME;
    return uniqueNames.join(', ');
  }, [entries, selectedConsultora]);

  const signatureConsultoraName = useMemo(() => {
    if (selectedConsultora !== 'Todas') {
      return selectedConsultora;
    }
    const uniqueNames = Array.from(
      new Set(entries.map((e) => e.consultora.trim()).filter(Boolean))
    );
    if (uniqueNames.length === 1) {
      return uniqueNames[0];
    }
    if (uniqueNames.length === 0) {
      return DEFAULT_CONSULTORA_NAME;
    }
    return '';
  }, [entries, selectedConsultora]);

  const consolidated = useMemo(() => {
    const map: Record<PaymentMethod, { count: number; total: number }> = {
      Dinheiro: { count: 0, total: 0 },
      PIX: { count: 0, total: 0 },
      'Cartão de Débito': { count: 0, total: 0 },
      'Cartão de Crédito': { count: 0, total: 0 },
    };

    const originMap: Record<ReceiptOrigin, { count: number; total: number }> = {
      'Nota já Vendida': { count: 0, total: 0 },
      'Venda Feita no Dia': { count: 0, total: 0 },
    };

    const statusMap: Record<
      SettlementStatus,
      { count: number; total: number }
    > = {
      'Quitando Tudo': { count: 0, total: 0 },
      Haver: { count: 0, total: 0 },
    };

    for (const entry of entries) {
      const bucket = map[entry.formaPagamento];
      if (bucket) {
        bucket.count += 1;
        bucket.total += entry.valor;
      }

      const originBucket = originMap[entry.tipoRecebimento];
      if (originBucket) {
        originBucket.count += 1;
        originBucket.total += entry.valor;
      }

      const statusBucket = statusMap[entry.situacaoTitulo];
      if (statusBucket) {
        statusBucket.count += 1;
        statusBucket.total += entry.valor;
      }
    }

    const totalCount = entries.length;
    const totalAmount = Object.values(map).reduce((acc, b) => acc + b.total, 0);

    return {
      rows: PAYMENT_METHODS.map((method) => ({
        method,
        count: map[method].count,
        total: map[method].total,
      })),
      originRows: RECEIPT_ORIGINS.map((origin) => ({
        origin,
        count: originMap[origin].count,
        total: originMap[origin].total,
      })),
      statusRows: SETTLEMENT_STATUSES.map((status) => ({
        status,
        count: statusMap[status].count,
        total: statusMap[status].total,
      })),
      totalCount,
      totalAmount,
    };
  }, [entries]);

  const observations = useMemo(() => {
    return entries
      .filter(
        (e) =>
          (e.observacao && e.observacao.trim().length > 0) ||
          (e.pagoPorTerceiro && e.nomePagador.trim().length > 0)
      )
      .map((e) => ({
        id: e.id,
        cliente: e.nomeCliente,
        codigo: e.codigoCliente,
        terceiro: e.pagoPorTerceiro ? e.nomePagador.trim() : '',
        texto: e.observacao.trim(),
      }));
  }, [entries]);

  return (
    <article
      className="a4-sheet text-black"
      aria-label="Folha A4 de Prestação de Contas"
    >
      {/* Cabeçalho da Folha A4 */}
      <header className="border border-black px-4 py-2.5 mb-3 grid grid-cols-[1fr_auto_1fr] items-center gap-3">
        {/* Esquerda: IDNARI cosméticos */}
        <div className="text-left leading-none">
          <div className="font-brand-serif text-2xl font-bold tracking-wide text-black">
            IDNARI
          </div>
          <div className="text-[10px] font-semibold tracking-[0.24em] uppercase text-[#b58938] mt-0.5">
            cosméticos
          </div>
        </div>

        {/* Centro: Título Corporativo + Data + Consultora */}
        <div className="text-center px-3 border-x border-neutral-300">
          <h1 className="text-xs font-bold uppercase tracking-wide text-black">
            Idnari Cosméticos / JMF Cosméticos
          </h1>
          <div className="mt-1 text-[11px] text-neutral-800 font-medium">
            <span>Data da Rota: </span>
            <span className="font-mono-tabular font-bold text-black">
              {formatDateBR(selectedDate)}
            </span>
          </div>
          <div className="mt-0.5 text-[11px] text-neutral-800">
            <span>Consultor(a): </span>
            <span className="font-bold text-black uppercase">
              {consultoraDisplay}
            </span>
          </div>
          {isDayLocked && (
            <div className="mt-0.5 text-[9.5px] font-bold uppercase tracking-wider text-neutral-900">
              Relatório Diário Fechado / Encerrado
            </div>
          )}
        </div>

        {/* Direita: JMF COSMÉTICOS */}
        <div className="text-right leading-none">
          <div className="text-xl font-extrabold tracking-tight text-black">
            JMF
          </div>
          <div className="text-[10px] font-semibold tracking-[0.2em] uppercase text-neutral-600 mt-0.5">
            COSMÉTICOS
          </div>
        </div>
      </header>

      {/* Bloco 1: RELATÓRIO DE RECEBIMENTO DE CLIENTES */}
      <section className="mb-3">
        <div className="bg-[#e5e7eb] border border-b-0 border-black px-3 py-1">
          <h2 className="text-[11px] font-bold uppercase tracking-wider text-black text-center">
            RELATÓRIO DE RECEBIMENTO DE CLIENTES
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse border border-black text-[10.5px]">
            <thead>
              <tr className="bg-neutral-100 text-black font-bold uppercase text-[9.5px]">
                <th className="border border-black px-1.5 py-1.5 text-center w-[52px]">
                  CÓDIGO
                </th>
                <th className="border border-black px-1.5 py-1.5 text-center w-[58px]">
                  DUPLICATA
                </th>
                <th className="border border-black px-2 py-1.5 text-left">
                  CLIENTE (BAIXA DO TÍTULO)
                </th>
                <th className="border border-black px-1.5 py-1.5 text-left w-[118px]">
                  TIPO / SITUAÇÃO
                </th>
                <th className="border border-black px-1.5 py-1.5 text-right w-[78px]">
                  DINHEIRO
                </th>
                <th className="border border-black px-1.5 py-1.5 text-right w-[82px]">
                  PIX / BANCO
                </th>
                <th className="border border-black px-1.5 py-1.5 text-right w-[94px]">
                  CARTÃO
                </th>
                {canDelete && (
                  <th className="no-print border border-black px-1 py-1.5 text-center w-[38px]">
                    AÇÃO
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {entries.length === 0 ? (
                <tr>
                  <td
                    colSpan={canDelete ? 8 : 7}
                    className="border border-black px-3 py-5 text-center text-neutral-500 italic"
                  >
                    Nenhum lançamento encontrado para esta data e filtro.
                  </td>
                </tr>
              ) : (
                entries.map((entry) => {
                  const isDinheiro = entry.formaPagamento === 'Dinheiro';
                  const isPix = entry.formaPagamento === 'PIX';
                  const isDebito = entry.formaPagamento === 'Cartão de Débito';
                  const isCredito =
                    entry.formaPagamento === 'Cartão de Crédito';

                  return (
                    <tr key={entry.id} className="hover:bg-neutral-50/70">
                      <td className="border border-black px-1.5 py-1.5 text-center font-mono-tabular align-top">
                        {entry.codigoCliente || '—'}
                      </td>
                      <td className="border border-black px-1.5 py-1.5 text-center font-mono-tabular align-top">
                        {entry.duplicata || '—'}
                      </td>
                      <td className="border border-black px-2 py-1.5 text-left align-top">
                        <div className="font-semibold text-black leading-tight">
                          {entry.nomeCliente}
                        </div>
                        {entry.pagoPorTerceiro && entry.nomePagador && (
                          <div className="text-[9.5px] text-neutral-700 mt-0.5 leading-tight">
                            <span className="font-semibold">Pago por (3º):</span>{' '}
                            {entry.nomePagador}
                          </div>
                        )}
                      </td>
                      <td className="border border-black px-1.5 py-1.5 text-left align-top leading-tight">
                        <div className="text-[9.5px] text-neutral-800">
                          {entry.tipoRecebimento}
                        </div>
                        <div
                          className={`text-[9.5px] font-bold mt-0.5 ${
                            entry.situacaoTitulo === 'Haver'
                              ? 'text-amber-800'
                              : 'text-emerald-900'
                          }`}
                        >
                          {entry.situacaoTitulo === 'Haver'
                            ? 'HAVER (Parcial)'
                            : 'QUITANDO TUDO'}
                        </div>
                      </td>
                      <td className="border border-black px-1.5 py-1.5 text-right font-mono-tabular align-top">
                        {isDinheiro ? formatBRL(entry.valor) : ''}
                      </td>
                      <td className="border border-black px-1.5 py-1.5 text-right font-mono-tabular align-top">
                        {isPix ? formatBRL(entry.valor) : ''}
                      </td>
                      <td className="border border-black px-1.5 py-1.5 text-right font-mono-tabular align-top">
                        {isDebito
                          ? `${formatBRL(entry.valor)} (D)`
                          : isCredito
                            ? `${formatBRL(entry.valor)} (C)`
                            : ''}
                      </td>
                      {canDelete && (
                        <td className="no-print border border-black px-1 py-1 text-center align-top">
                          <button
                            type="button"
                            onClick={() => onDeleteEntry?.(entry.id)}
                            title="Excluir lançamento"
                            aria-label={`Excluir lançamento de ${entry.nomeCliente}`}
                            className="inline-flex items-center justify-center w-6 h-6 rounded text-neutral-500 hover:text-red-700 hover:bg-red-50 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Bloco 2: RELATÓRIO DIÁRIO – RECEBIMENTO CONSOLIDADO */}
      <section className="mb-3 space-y-2">
        <div>
          <div className="bg-[#1f4e78] text-white border border-b-0 border-black px-3 py-1">
            <h2 className="text-[11px] font-bold uppercase tracking-wider text-center">
              RELATÓRIO DIÁRIO – RECEBIMENTO CONSOLIDADO
            </h2>
          </div>

          <table className="w-full border-collapse border border-black text-[10.5px]">
            <thead>
              <tr className="bg-neutral-100 text-black font-bold uppercase text-[9.5px]">
                <th className="border border-black px-3 py-1 text-left">
                  FORMA DE PAGAMENTO
                </th>
                <th className="border border-black px-3 py-1 text-center w-[80px]">
                  QTD.
                </th>
                <th className="border border-black px-3 py-1 text-right w-[140px]">
                  VALOR (R$)
                </th>
              </tr>
            </thead>
            <tbody>
              {consolidated.rows.map((row) => (
                <tr key={row.method}>
                  <td className="border border-black px-3 py-1 font-medium text-black">
                    {row.method}
                  </td>
                  <td className="border border-black px-3 py-1 text-center font-mono-tabular">
                    {row.count}
                  </td>
                  <td className="border border-black px-3 py-1 text-right font-mono-tabular">
                    {formatBRL(row.total)}
                  </td>
                </tr>
              ))}
              <tr className="bg-[#f3f4f6] font-bold text-black">
                <td className="border border-black px-3 py-1.5 uppercase tracking-wide">
                  TOTAL GERAL
                </td>
                <td className="border border-black px-3 py-1.5 text-center font-mono-tabular">
                  {consolidated.totalCount}
                </td>
                <td className="border border-black px-3 py-1.5 text-right font-mono-tabular text-[11.5px]">
                  {formatBRL(consolidated.totalAmount)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Quebra por Tipo de Recebimento & Situação do Título */}
        <div className="grid grid-cols-2 gap-2.5">
          <table className="w-full border-collapse border border-black text-[10px]">
            <thead>
              <tr className="bg-neutral-100 font-bold uppercase text-[9px]">
                <th className="border border-black px-2 py-1 text-left">
                  POR ORIGEM DO RECEBIMENTO
                </th>
                <th className="border border-black px-2 py-1 text-center w-[42px]">
                  QTD
                </th>
                <th className="border border-black px-2 py-1 text-right w-[88px]">
                  VALOR
                </th>
              </tr>
            </thead>
            <tbody>
              {consolidated.originRows.map((row) => (
                <tr key={row.origin}>
                  <td className="border border-black px-2 py-1 font-medium">
                    {row.origin}
                  </td>
                  <td className="border border-black px-2 py-1 text-center font-mono-tabular">
                    {row.count}
                  </td>
                  <td className="border border-black px-2 py-1 text-right font-mono-tabular">
                    {formatBRL(row.total)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <table className="w-full border-collapse border border-black text-[10px]">
            <thead>
              <tr className="bg-neutral-100 font-bold uppercase text-[9px]">
                <th className="border border-black px-2 py-1 text-left">
                  POR SITUAÇÃO DO TÍTULO
                </th>
                <th className="border border-black px-2 py-1 text-center w-[42px]">
                  QTD
                </th>
                <th className="border border-black px-2 py-1 text-right w-[88px]">
                  VALOR
                </th>
              </tr>
            </thead>
            <tbody>
              {consolidated.statusRows.map((row) => (
                <tr key={row.status}>
                  <td className="border border-black px-2 py-1 font-medium">
                    {row.status === 'Haver'
                      ? 'Haver (Parcial)'
                      : 'Quitando Tudo'}
                  </td>
                  <td className="border border-black px-2 py-1 text-center font-mono-tabular">
                    {row.count}
                  </td>
                  <td className="border border-black px-2 py-1 text-right font-mono-tabular">
                    {formatBRL(row.total)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Bloco 3: Rodapé de Fechamento e Assinaturas (lado a lado) */}
      <section className="grid grid-cols-2 gap-3 items-stretch">
        {/* Caixa Esquerda: Observações */}
        <div className="border border-black p-2.5 flex flex-col justify-between min-h-[96px]">
          <div>
            <h3 className="text-[10.5px] font-bold uppercase tracking-wide text-black border-b border-neutral-300 pb-1 mb-1.5">
              Observações / Baixas de Terceiros:
            </h3>
            {observations.length === 0 ? (
              <p className="text-[10px] text-neutral-500 italic">
                Nenhuma observação registrada nos lançamentos deste dia.
              </p>
            ) : (
              <ul className="space-y-1 text-[10px] leading-snug text-black">
                {observations.map((obs) => (
                  <li key={obs.id}>
                    <span className="font-semibold">
                      {obs.codigo ? `[${obs.codigo}] ` : ''}
                      {obs.cliente}:
                    </span>{' '}
                    {obs.terceiro && (
                      <span className="font-medium">
                        (Pago por {obs.terceiro}){obs.texto ? ' — ' : ''}
                      </span>
                    )}
                    {obs.texto && <span>{obs.texto}</span>}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {/* Caixa Direita: Assinaturas */}
        <div className="border border-black p-2.5 flex flex-col justify-between min-h-[96px]">
          <h3 className="text-[10.5px] font-bold uppercase tracking-wide text-black border-b border-neutral-300 pb-1 mb-2">
            Assinaturas:
          </h3>
          <div className="space-y-3.5 text-[10.5px] text-black pt-1">
            <div>
              <div className="flex items-end gap-1.5">
                <span className="font-semibold shrink-0">Consultor(a):</span>
                <span className="flex-1 border-b border-black inline-block min-h-[14px]" />
              </div>
              {signatureConsultoraName && (
                <div className="text-[9.5px] text-neutral-800 pl-[70px] mt-0.5 font-semibold uppercase">
                  {signatureConsultoraName}
                </div>
              )}
            </div>

            <div className="flex items-end gap-1.5 pt-0.5">
              <span className="font-semibold shrink-0">
                Resp. pelo Fechamento:
              </span>
              <span className="flex-1 border-b border-black inline-block min-h-[14px]" />
            </div>
          </div>
        </div>
      </section>
    </article>
  );
};
