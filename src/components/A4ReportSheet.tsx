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
  reportDates?: string[];
  selectedConsultora: string; // 'Todas' or specific name
  onDeleteEntry?: (id: string) => void;
  showDeleteControls?: boolean;
  isDayLocked?: boolean;
}

function formatShortDayMonth(isoDate: string): string {
  if (!isoDate) return '--/--';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}`;
}

export const A4ReportSheet: React.FC<A4ReportSheetProps> = ({
  entries,
  selectedDate,
  reportDates,
  selectedConsultora,
  onDeleteEntry,
  showDeleteControls = true,
  isDayLocked = false,
}) => {
  const canDelete = showDeleteControls && !isDayLocked;
  const activeDates = useMemo(() => {
    const base =
      reportDates && reportDates.length > 0 ? reportDates : [selectedDate];
    return Array.from(new Set(base.filter(Boolean))).sort();
  }, [reportDates, selectedDate]);

  const isTwoDayReport = activeDates.length > 1;

  // Adaptive density so 2-day reports always fit cleanly on 1 single A4 page
  const density: 'normal' | 'compact' | 'ultra' =
    entries.length > 26 ? 'ultra' : entries.length > 15 ? 'compact' : 'normal';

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

    const dayMap = new Map<string, { count: number; total: number }>();
    for (const d of activeDates) {
      dayMap.set(d, { count: 0, total: 0 });
    }

    let avariaCount = 0;
    let avariaTotal = 0;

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

      const dayBucket = dayMap.get(entry.dataRota);
      if (dayBucket) {
        dayBucket.count += 1;
        dayBucket.total += entry.valor;
      }

      if (entry.avaria) {
        avariaCount += 1;
        avariaTotal += entry.valor;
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
      dayRows: activeDates.map((d) => ({
        date: d,
        count: dayMap.get(d)?.count || 0,
        total: dayMap.get(d)?.total || 0,
      })),
      avariaCount,
      avariaTotal,
      totalCount,
      totalAmount,
    };
  }, [entries, activeDates]);

  const observations = useMemo(() => {
    return entries
      .filter(
        (e) =>
          Boolean(e.avaria) ||
          (e.observacao && e.observacao.trim().length > 0) ||
          (e.pagoPorTerceiro && e.nomePagador.trim().length > 0)
      )
      .map((e) => ({
        id: e.id,
        cliente: e.nomeCliente,
        codigo: e.codigoCliente,
        avaria: Boolean(e.avaria),
        terceiro: e.pagoPorTerceiro ? e.nomePagador.trim() : '',
        texto: e.observacao.trim(),
      }));
  }, [entries]);

  const cellPad =
    density === 'ultra'
      ? 'px-1 py-[2px]'
      : density === 'compact'
        ? 'px-1.5 py-[3px]'
        : 'px-1.5 py-1';
  const tableText =
    density === 'ultra'
      ? 'text-[8.8px] leading-tight'
      : density === 'compact'
        ? 'text-[9.5px] leading-tight'
        : 'text-[10px] leading-snug';
  const blockGap = density === 'normal' ? 'mb-2.5' : 'mb-1.5';

  return (
    <article
      className="a4-sheet a4-single-page text-black"
      aria-label="Folha A4 de Prestação de Contas"
    >
      {/* Cabeçalho da Folha A4 */}
      <header
        className={`border-2 border-black px-3.5 ${
          density === 'normal' ? 'py-2' : 'py-1.5'
        } ${blockGap} grid grid-cols-[1fr_auto_1fr] items-center gap-3`}
      >
        <div className="text-left leading-none">
          <div className="font-brand-serif text-xl font-bold tracking-wide text-black">
            IDNARI
          </div>
          <div className="text-[9.5px] font-bold tracking-[0.22em] uppercase text-[#b58938] mt-0.5">
            cosméticos
          </div>
        </div>

        <div className="text-center px-3 border-x border-neutral-400">
          <h1 className="text-xs font-extrabold uppercase tracking-wide text-black">
            Idnari Cosméticos / JMF Cosméticos
          </h1>
          <div className="mt-0.5 text-[10.5px] text-neutral-900 font-semibold">
            <span>{isTwoDayReport ? 'Período (2 Dias): ' : 'Data da Rota: '}</span>
            <span className="font-mono-tabular font-extrabold text-black">
              {activeDates.map(formatDateBR).join(' e ')}
            </span>
          </div>
          <div className="mt-0.5 text-[10.5px] text-neutral-900">
            <span className="font-semibold">Consultor(a): </span>
            <span className="font-extrabold text-black uppercase">
              {consultoraDisplay}
            </span>
          </div>
          {isDayLocked && (
            <div className="mt-0.5 text-[9px] font-extrabold uppercase tracking-wider text-neutral-900">
              Relatório Fechado / Encerrado
            </div>
          )}
        </div>

        <div className="text-right leading-none">
          <div className="text-lg font-extrabold tracking-tight text-black">
            JMF
          </div>
          <div className="text-[9.5px] font-bold tracking-[0.18em] uppercase text-neutral-700 mt-0.5">
            COSMÉTICOS
          </div>
        </div>
      </header>

      {/* Bloco 1: RELATÓRIO DE RECEBIMENTO DE CLIENTES */}
      <section className={blockGap}>
        <div className="bg-neutral-900 text-white border-2 border-b-0 border-black px-3 py-1">
          <h2 className="text-[11px] font-extrabold uppercase tracking-wider text-center">
            RELATÓRIO DE RECEBIMENTO DE CLIENTES
            {isTwoDayReport ? ' — FECHAMENTO DE 2 DIAS' : ''}
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table
            className={`w-full border-collapse border-2 border-black ${tableText}`}
          >
            <thead>
              <tr className="bg-neutral-200 text-black font-extrabold uppercase text-[9px]">
                {isTwoDayReport && (
                  <th className="border border-black px-1 py-1 text-center w-[42px]">
                    DATA
                  </th>
                )}
                <th className="border border-black px-1 py-1 text-center w-[46px]">
                  CÓD.
                </th>
                <th className="border border-black px-1 py-1 text-center w-[52px]">
                  DUP.
                </th>
                <th className="border border-black px-1.5 py-1 text-left">
                  CLIENTE (BAIXA DO TÍTULO)
                </th>
                <th className="border border-black px-1.5 py-1 text-left w-[124px]">
                  TIPO / SITUAÇÃO
                </th>
                <th className="border border-black px-1.5 py-1 text-right w-[72px]">
                  DINHEIRO
                </th>
                <th className="border border-black px-1.5 py-1 text-right w-[74px]">
                  PIX / BANCO
                </th>
                <th className="border border-black px-1.5 py-1 text-right w-[82px]">
                  CARTÃO
                </th>
                {canDelete && (
                  <th className="no-print border border-black px-1 py-1 text-center w-[34px]">
                    AÇÃO
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {entries.length === 0 ? (
                <tr>
                  <td
                    colSpan={
                      (isTwoDayReport ? 8 : 7) + (canDelete ? 1 : 0)
                    }
                    className="border border-black px-3 py-4 text-center text-neutral-500 italic"
                  >
                    Nenhum lançamento encontrado para este período e filtro.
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
                      {isTwoDayReport && (
                        <td
                          className={`border border-black ${cellPad} text-center font-mono-tabular font-semibold align-top`}
                        >
                          {formatShortDayMonth(entry.dataRota)}
                        </td>
                      )}
                      <td
                        className={`border border-black ${cellPad} text-center font-mono-tabular align-top`}
                      >
                        {entry.codigoCliente || '—'}
                      </td>
                      <td
                        className={`border border-black ${cellPad} text-center font-mono-tabular align-top`}
                      >
                        {entry.duplicata || '—'}
                      </td>
                      <td
                        className={`border border-black ${cellPad} text-left align-top`}
                      >
                        <div className="font-bold text-black leading-tight">
                          {entry.nomeCliente}
                        </div>
                        {entry.pagoPorTerceiro && entry.nomePagador && (
                          <div className="text-[8.8px] text-neutral-700 leading-tight">
                            <span className="font-bold">Pago por (3º):</span>{' '}
                            {entry.nomePagador}
                          </div>
                        )}
                      </td>
                      <td
                        className={`border border-black ${cellPad} text-left align-top leading-tight`}
                      >
                        <div className="text-[8.8px] text-neutral-900 font-medium">
                          {entry.tipoRecebimento === 'Nota já Vendida'
                            ? 'Nota Vendida (Fat.)'
                            : 'Venda do Dia'}
                        </div>
                        <div
                          className={`text-[8.8px] font-extrabold ${
                            entry.situacaoTitulo === 'Haver'
                              ? 'text-amber-900'
                              : 'text-emerald-900'
                          }`}
                        >
                          {entry.situacaoTitulo === 'Haver'
                            ? 'HAVER (Parcial)'
                            : 'QUITANDO TUDO'}
                        </div>
                        {entry.avaria && (
                          <div className="text-[8.5px] font-extrabold uppercase text-rose-800">
                            AVARIA (NÃO FAT.)
                          </div>
                        )}
                      </td>
                      <td
                        className={`border border-black ${cellPad} text-right font-mono-tabular align-top`}
                      >
                        {isDinheiro ? formatBRL(entry.valor) : ''}
                      </td>
                      <td
                        className={`border border-black ${cellPad} text-right font-mono-tabular align-top`}
                      >
                        {isPix ? formatBRL(entry.valor) : ''}
                      </td>
                      <td
                        className={`border border-black ${cellPad} text-right font-mono-tabular align-top`}
                      >
                        {isDebito
                          ? `${formatBRL(entry.valor)} (D)`
                          : isCredito
                            ? `${formatBRL(entry.valor)} (C)`
                            : ''}
                      </td>
                      {canDelete && (
                        <td className="no-print border border-black px-1 py-0.5 text-center align-top">
                          <button
                            type="button"
                            onClick={() => onDeleteEntry?.(entry.id)}
                            title="Excluir lançamento"
                            aria-label={`Excluir lançamento de ${entry.nomeCliente}`}
                            className="inline-flex items-center justify-center w-5 h-5 rounded text-neutral-500 hover:text-red-700 hover:bg-red-50 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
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

      {/* Bloco 2: RELATÓRIO CONSOLIDADO */}
      <section className={`${blockGap} space-y-1.5`}>
        <div>
          <div className="bg-[#1f4e78] text-white border-2 border-b-0 border-black px-3 py-1">
            <h2 className="text-[11px] font-extrabold uppercase tracking-wider text-center">
              {isTwoDayReport
                ? 'RESUMO CONSOLIDADO DOS 2 DIAS'
                : 'RELATÓRIO DIÁRIO – RECEBIMENTO CONSOLIDADO'}
            </h2>
          </div>

          <table className="w-full border-collapse border-2 border-black text-[9.5px]">
            <thead>
              <tr className="bg-neutral-200 text-black font-extrabold uppercase text-[9px]">
                <th className="border border-black px-2.5 py-0.5 text-left">
                  FORMA DE PAGAMENTO
                </th>
                <th className="border border-black px-2.5 py-0.5 text-center w-[70px]">
                  QTD.
                </th>
                <th className="border border-black px-2.5 py-0.5 text-right w-[130px]">
                  VALOR (R$)
                </th>
              </tr>
            </thead>
            <tbody>
              {consolidated.rows.map((row) => (
                <tr key={row.method}>
                  <td className="border border-black px-2.5 py-0.5 font-semibold text-black">
                    {row.method}
                  </td>
                  <td className="border border-black px-2.5 py-0.5 text-center font-mono-tabular">
                    {row.count}
                  </td>
                  <td className="border border-black px-2.5 py-0.5 text-right font-mono-tabular">
                    {formatBRL(row.total)}
                  </td>
                </tr>
              ))}
              <tr className="bg-neutral-200 font-extrabold text-black">
                <td className="border border-black px-2.5 py-1 uppercase tracking-wide">
                  TOTAL GERAL
                </td>
                <td className="border border-black px-2.5 py-1 text-center font-mono-tabular">
                  {consolidated.totalCount}
                </td>
                <td className="border border-black px-2.5 py-1 text-right font-mono-tabular text-[10.5px]">
                  {formatBRL(consolidated.totalAmount)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Quebra por Origem, Situação e Resumo por Dia / Avarias */}
        <div
          className={`grid gap-2 ${
            isTwoDayReport ? 'grid-cols-3' : 'grid-cols-2'
          }`}
        >
          <table className="w-full border-collapse border border-black text-[9px]">
            <thead>
              <tr className="bg-neutral-200 font-extrabold uppercase text-[8.5px]">
                <th className="border border-black px-1.5 py-0.5 text-left">
                  POR ORIGEM
                </th>
                <th className="border border-black px-1.5 py-0.5 text-center w-[32px]">
                  QTD
                </th>
                <th className="border border-black px-1.5 py-0.5 text-right w-[74px]">
                  VALOR
                </th>
              </tr>
            </thead>
            <tbody>
              {consolidated.originRows.map((row) => (
                <tr key={row.origin}>
                  <td className="border border-black px-1.5 py-0.5 font-semibold">
                    {row.origin === 'Nota já Vendida'
                      ? 'Nota Vendida (Fat.)'
                      : 'Venda no Dia'}
                  </td>
                  <td className="border border-black px-1.5 py-0.5 text-center font-mono-tabular">
                    {row.count}
                  </td>
                  <td className="border border-black px-1.5 py-0.5 text-right font-mono-tabular">
                    {formatBRL(row.total)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <table className="w-full border-collapse border border-black text-[9px]">
            <thead>
              <tr className="bg-neutral-200 font-extrabold uppercase text-[8.5px]">
                <th className="border border-black px-1.5 py-0.5 text-left">
                  SITUAÇÃO / AVARIA
                </th>
                <th className="border border-black px-1.5 py-0.5 text-center w-[32px]">
                  QTD
                </th>
                <th className="border border-black px-1.5 py-0.5 text-right w-[74px]">
                  VALOR
                </th>
              </tr>
            </thead>
            <tbody>
              {consolidated.statusRows.map((row) => (
                <tr key={row.status}>
                  <td className="border border-black px-1.5 py-0.5 font-semibold">
                    {row.status === 'Haver' ? 'Haver (Parcial)' : 'Quitando Tudo'}
                  </td>
                  <td className="border border-black px-1.5 py-0.5 text-center font-mono-tabular">
                    {row.count}
                  </td>
                  <td className="border border-black px-1.5 py-0.5 text-right font-mono-tabular">
                    {formatBRL(row.total)}
                  </td>
                </tr>
              ))}
              {consolidated.avariaCount > 0 && (
                <tr className="bg-rose-50 font-bold text-rose-900">
                  <td className="border border-black px-1.5 py-0.5">
                    Avaria (Não fat.)
                  </td>
                  <td className="border border-black px-1.5 py-0.5 text-center font-mono-tabular">
                    {consolidated.avariaCount}
                  </td>
                  <td className="border border-black px-1.5 py-0.5 text-right font-mono-tabular">
                    {formatBRL(consolidated.avariaTotal)}
                  </td>
                </tr>
              )}
            </tbody>
          </table>

          {isTwoDayReport && (
            <table className="w-full border-collapse border border-black text-[9px]">
              <thead>
                <tr className="bg-neutral-200 font-extrabold uppercase text-[8.5px]">
                  <th className="border border-black px-1.5 py-0.5 text-left">
                    POR DIA DA ROTA
                  </th>
                  <th className="border border-black px-1.5 py-0.5 text-center w-[32px]">
                    QTD
                  </th>
                  <th className="border border-black px-1.5 py-0.5 text-right w-[74px]">
                    VALOR
                  </th>
                </tr>
              </thead>
              <tbody>
                {consolidated.dayRows.map((row) => (
                  <tr key={row.date}>
                    <td className="border border-black px-1.5 py-0.5 font-mono-tabular font-semibold">
                      {formatDateBR(row.date)}
                    </td>
                    <td className="border border-black px-1.5 py-0.5 text-center font-mono-tabular">
                      {row.count}
                    </td>
                    <td className="border border-black px-1.5 py-0.5 text-right font-mono-tabular">
                      {formatBRL(row.total)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>

      {/* Bloco 3: Rodapé de Fechamento e Assinaturas (lado a lado) */}
      <section className="grid grid-cols-2 gap-2.5 items-stretch">
        <div
          className={`border-2 border-black p-2 flex flex-col justify-between ${
            density === 'normal' ? 'min-h-[78px]' : 'min-h-[62px]'
          }`}
        >
          <div>
            <h3 className="text-[10px] font-extrabold uppercase tracking-wide text-black border-b-2 border-neutral-400 pb-0.5 mb-1">
              OBSERVAÇÕES / AVARIAS / TERCEIROS:
            </h3>
            {observations.length === 0 ? (
              <p className="text-[9px] text-neutral-500 italic">
                Nenhuma observação ou avaria registrada neste período.
              </p>
            ) : (
              <ul className="space-y-0.5 text-[9px] leading-tight text-black">
                {observations.slice(0, density === 'ultra' ? 6 : 10).map((obs) => (
                  <li key={obs.id}>
                    <span className="font-bold">
                      {obs.codigo ? `[${obs.codigo}] ` : ''}
                      {obs.cliente}:
                    </span>{' '}
                    {obs.avaria && (
                      <span className="font-extrabold text-rose-900">
                        [AVARIA - NÃO FATURAR]{' '}
                      </span>
                    )}
                    {obs.terceiro && (
                      <span className="font-semibold">
                        (Pago por {obs.terceiro}){obs.texto ? ' — ' : ''}
                      </span>
                    )}
                    {obs.texto && <span>{obs.texto}</span>}
                  </li>
                ))}
                {observations.length > (density === 'ultra' ? 6 : 10) && (
                  <li className="italic text-neutral-600">
                    + {observations.length - (density === 'ultra' ? 6 : 10)} observações adicionais
                  </li>
                )}
              </ul>
            )}
          </div>
        </div>

        <div
          className={`border-2 border-black p-2 flex flex-col justify-between ${
            density === 'normal' ? 'min-h-[78px]' : 'min-h-[62px]'
          }`}
        >
          <h3 className="text-[10px] font-extrabold uppercase tracking-wide text-black border-b-2 border-neutral-400 pb-0.5 mb-1.5">
            ASSINATURAS E CONFERÊNCIA:
          </h3>
          <div className="space-y-2.5 text-[9.5px] text-black pt-0.5">
            <div>
              <div className="flex items-end gap-1.5">
                <span className="font-bold shrink-0">Consultor(a):</span>
                <span className="flex-1 border-b border-black inline-block min-h-[12px]" />
              </div>
              {signatureConsultoraName && (
                <div className="text-[8.5px] text-neutral-800 pl-[62px] mt-0.5 font-bold uppercase">
                  {signatureConsultoraName}
                </div>
              )}
            </div>

            <div className="flex items-end gap-1.5">
              <span className="font-bold shrink-0">
                Resp. pelo Fechamento:
              </span>
              <span className="flex-1 border-b border-black inline-block min-h-[12px]" />
            </div>
          </div>
        </div>
      </section>
    </article>
  );
};
