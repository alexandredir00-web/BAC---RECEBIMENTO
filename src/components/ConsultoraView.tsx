import React, { useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  AlertCircle,
  Banknote,
  CreditCard,
  Trash2,
  UserCheck,
  Lock,
  CloudOff,
  Check,
  AlertTriangle,
} from 'lucide-react';
import {
  ClosedDayInfo,
  NewRouteEntryPayload,
  PAYMENT_METHODS,
  PaymentMethod,
  RECEIPT_ORIGINS,
  ReceiptOrigin,
  RouteClientItem,
  RouteEntry,
  SETTLEMENT_STATUSES,
  SettlementStatus,
  SimilarEntryMatch,
} from '../types';
import {
  findSimilarEntries,
  formatBRL,
  formatDateBR,
  getDateLockStatus,
  getTodayISO,
  normalizeName,
  resolveClientCodeFromName,
} from '../utils/storage';
import { DuplicateAlertModal } from './DuplicateAlertModal';
import { ClientAutocompleteInput } from './ClientAutocompleteInput';

interface ConsultoraViewProps {
  entries: RouteEntry[];
  routeClients: RouteClientItem[];
  closedDays: ClosedDayInfo[];
  savedConsultora: string;
  currentUserUid?: string;
  isAdmin?: boolean;
  onSaveConsultora: (name: string) => void;
  onAddEntry: (entry: NewRouteEntryPayload) => Promise<void>;
  onDeleteEntry: (id: string) => Promise<void>;
}

function parseBrazilianCurrency(raw: string): number {
  const cleaned = raw.trim().replace(/\s+/g, '').replace(/^R\$\s*/i, '');
  if (!cleaned) return NaN;

  if (cleaned.includes(',') && cleaned.includes('.')) {
    const normalized = cleaned.replace(/\./g, '').replace(',', '.');
    return Number(normalized);
  }
  if (cleaned.includes(',')) {
    return Number(cleaned.replace(',', '.'));
  }
  return Number(cleaned);
}

export const ConsultoraView: React.FC<ConsultoraViewProps> = ({
  entries,
  routeClients,
  closedDays,
  savedConsultora,
  currentUserUid,
  isAdmin = false,
  onSaveConsultora,
  onAddEntry,
  onDeleteEntry,
}) => {
  const [dataRota, setDataRota] = useState<string>(getTodayISO());
  const [consultora, setConsultora] = useState<string>(savedConsultora);
  const [nomeCliente, setNomeCliente] = useState<string>('');
  const [codigoCliente, setCodigoCliente] = useState<string>('');
  const [codeManuallyEdited, setCodeManuallyEdited] = useState<boolean>(false);
  const [codeSource, setCodeSource] = useState<
    'matched' | 'generated' | 'manual' | null
  >(null);
  const [duplicata, setDuplicata] = useState<string>('');
  const [tipoRecebimento, setTipoRecebimento] = useState<ReceiptOrigin | ''>(
    ''
  );
  const [situacaoTitulo, setSituacaoTitulo] = useState<SettlementStatus | ''>(
    ''
  );
  const [avaria, setAvaria] = useState<boolean>(false);
  const [pagoPorTerceiro, setPagoPorTerceiro] = useState<boolean | null>(null);
  const [nomePagador, setNomePagador] = useState<string>('');
  const [formaPagamento, setFormaPagamento] = useState<PaymentMethod | ''>('');
  const [valorInput, setValorInput] = useState<string>('');
  const [observacao, setObservacao] = useState<string>('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const lastSubmitRef = useRef<number>(0);

  const [pendingDuplicate, setPendingDuplicate] = useState<{
    payload: NewRouteEntryPayload;
    matches: SimilarEntryMatch[];
  } | null>(null);

  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const dateLock = useMemo(
    () => getDateLockStatus(dataRota, entries, closedDays),
    [dataRota, entries, closedDays]
  );

  const handleConsultoraChange = (value: string) => {
    setConsultora(value);
    onSaveConsultora(value);
  };

  const handleNomeClienteChange = (value: string) => {
    setNomeCliente(value);

    if (!value.trim()) {
      if (!codeManuallyEdited) {
        setCodigoCliente('');
        setCodeSource(null);
      }
      return;
    }

    if (!codeManuallyEdited) {
      const resolved = resolveClientCodeFromName(value, routeClients, entries);
      setCodigoCliente(resolved.code);
      setCodeSource(resolved.isExisting ? 'matched' : 'generated');
    }
  };

  const handleCodigoChange = (value: string) => {
    setCodigoCliente(value);
    if (value.trim()) {
      setCodeManuallyEdited(true);
      setCodeSource('manual');
    } else {
      setCodeManuallyEdited(false);
      if (nomeCliente.trim()) {
        const resolved = resolveClientCodeFromName(
          nomeCliente,
          routeClients,
          entries
        );
        setCodigoCliente(resolved.code);
        setCodeSource(resolved.isExisting ? 'matched' : 'generated');
      } else {
        setCodeSource(null);
      }
    }
  };

  const availableRouteClients = useMemo(() => {
    const normalizedConsultora = normalizeName(consultora);
    return routeClients.filter((c) => {
      if (c.dataRota !== dataRota) return false;
      if (!normalizedConsultora) return true;
      return (
        !c.consultora.trim() ||
        normalizeName(c.consultora) === normalizedConsultora
      );
    });
  }, [routeClients, dataRota, consultora]);

  const handleSelectAutocompleteClient = (selected: {
    codigoCliente: string;
    nomeCliente: string;
  }) => {
    setNomeCliente(selected.nomeCliente);
    setCodeManuallyEdited(false);
    if (selected.codigoCliente.trim()) {
      setCodigoCliente(selected.codigoCliente.trim());
      setCodeSource('matched');
    } else {
      const resolved = resolveClientCodeFromName(
        selected.nomeCliente,
        routeClients,
        entries
      );
      setCodigoCliente(resolved.code);
      setCodeSource(resolved.isExisting ? 'matched' : 'generated');
    }
  };

  const commitEntry = async (payload: NewRouteEntryPayload) => {
    const now = Date.now();
    if (isSubmitting || now - lastSubmitRef.current < 1200) {
      return;
    }

    lastSubmitRef.current = now;
    setIsSubmitting(true);

    try {
      onSaveConsultora(payload.consultora);
      await onAddEntry(payload);

      setCodigoCliente('');
      setCodeManuallyEdited(false);
      setCodeSource(null);
      setDuplicata('');
      setNomeCliente('');
      setTipoRecebimento('');
      setSituacaoTitulo('');
      setAvaria(false);
      setPagoPorTerceiro(null);
      setNomePagador('');
      setFormaPagamento('');
      setValorInput('');
      setObservacao('');
      setPendingDuplicate(null);

      const offlineNotice =
        typeof navigator !== 'undefined' && !navigator.onLine
          ? ' (salvo offline — sincroniza ao voltar internet)'
          : '';

      setFeedback({
        type: 'success',
        message: `Recebimento de ${formatBRL(payload.valor)} (${payload.codigoCliente} · ${payload.nomeCliente}) registrado${offlineNotice}!`,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setFeedback(null);

    if (dateLock.locked) {
      setFeedback({ type: 'error', message: dateLock.message });
      return;
    }

    const consultoraTrimmed = consultora.trim();
    const clienteTrimmed = nomeCliente.trim();
    const pagadorTrimmed = nomePagador.trim();
    const parsedValor = parseBrazilianCurrency(valorInput);

    if (!dataRota) {
      setFeedback({ type: 'error', message: 'Informe a Data da Rota.' });
      return;
    }
    if (!consultoraTrimmed) {
      setFeedback({ type: 'error', message: 'Informe o Nome da Consultora.' });
      return;
    }
    if (!tipoRecebimento) {
      setFeedback({
        type: 'error',
        message:
          'Selecione o Tipo de Recebimento: Nota já Vendida (Já Faturada) ou Venda Feita no Dia.',
      });
      return;
    }
    if (tipoRecebimento === 'Nota já Vendida' && !avaria && !duplicata.trim()) {
      setFeedback({
        type: 'error',
        message:
          'Informe o número da Duplicata (obrigatório para Nota já Vendida / Já Faturada).',
      });
      return;
    }
    if (!situacaoTitulo) {
      setFeedback({
        type: 'error',
        message:
          'Selecione a Situação: Quitando Tudo ou Haver (pagamento parcial).',
      });
      return;
    }
    if (!clienteTrimmed) {
      setFeedback({
        type: 'error',
        message:
          'Informe o Nome do Cliente Titular (quem deve receber baixa no título).',
      });
      return;
    }
    if (pagoPorTerceiro === null) {
      setFeedback({
        type: 'error',
        message:
          'Responda obrigatoriamente se o pagamento foi feito em nome de outra pessoa.',
      });
      return;
    }
    if (pagoPorTerceiro && !pagadorTrimmed) {
      setFeedback({
        type: 'error',
        message:
          'Informe o Nome de quem pagou (titular do PIX/Cartão) para vincular à baixa do cliente.',
      });
      return;
    }
    if (!formaPagamento) {
      setFeedback({
        type: 'error',
        message: 'Selecione a Forma de Pagamento.',
      });
      return;
    }
    if (!Number.isFinite(parsedValor) || parsedValor <= 0) {
      setFeedback({
        type: 'error',
        message: 'Informe um Valor (R$) válido maior que zero.',
      });
      return;
    }

    const finalCode =
      codigoCliente.trim() ||
      resolveClientCodeFromName(clienteTrimmed, routeClients, entries).code;

    const payload: NewRouteEntryPayload = {
      dataRota,
      consultora: consultoraTrimmed.slice(0, 80),
      codigoCliente: finalCode.slice(0, 24),
      duplicata: duplicata.trim().slice(0, 32),
      nomeCliente: clienteTrimmed.slice(0, 120),
      pagoPorTerceiro,
      nomePagador: pagoPorTerceiro ? pagadorTrimmed.slice(0, 120) : '',
      tipoRecebimento,
      situacaoTitulo,
      avaria,
      formaPagamento,
      valor: Math.round(parsedValor * 100) / 100,
      observacao: observacao.trim().slice(0, 300),
    };

    const similarMatches = findSimilarEntries(payload, entries);
    if (similarMatches.length > 0) {
      setPendingDuplicate({ payload, matches: similarMatches });
      return;
    }

    await commitEntry(payload);
  };

  const dailySummary = useMemo(() => {
    const normalizedConsultora = normalizeName(consultora);
    const matching = entries.filter((entry) => {
      if (entry.dataRota !== dataRota) return false;
      if (!normalizedConsultora) return false;
      return normalizeName(entry.consultora) === normalizedConsultora;
    });

    let dinheiro = 0;
    let pixCartao = 0;

    for (const item of matching) {
      if (item.formaPagamento === 'Dinheiro') {
        dinheiro += item.valor;
      } else {
        pixCartao += item.valor;
      }
    }

    return {
      entries: matching,
      dinheiro,
      pixCartao,
      total: dinheiro + pixCartao,
    };
  }, [entries, dataRota, consultora]);

  return (
    <div className="no-print py-4 px-3 sm:px-6 flex flex-col items-center">
      <div className="w-full max-w-[480px] bg-white rounded-2xl border border-neutral-200 shadow-sm overflow-hidden">
        {/* Cabeçalho elegante Idnari & JMF */}
        <header className="bg-neutral-950 text-white px-5 pt-5 pb-4 border-b-2 border-[#b58938]">
          <div className="flex items-baseline justify-between gap-3">
            <div className="font-brand-serif tracking-wide">
              <span className="text-xl font-bold text-[#b58938]">IDNARI</span>{' '}
              <span className="text-sm font-semibold tracking-widest text-neutral-200 uppercase">
                COSMÉTICOS
              </span>
            </div>
            <span className="text-neutral-500 text-xs" aria-hidden="true">
              /
            </span>
            <div className="text-right">
              <span className="text-sm font-bold tracking-wider text-white">
                JMF
              </span>{' '}
              <span className="text-xs font-medium tracking-wider text-neutral-300 uppercase">
                COSMÉTICOS
              </span>
            </div>
          </div>
          <div className="mt-2.5 pt-2.5 border-t border-neutral-800 flex items-center justify-between text-xs text-neutral-300">
            <span className="font-medium text-white text-sm">
              Registro de Recebimento em Rota
            </span>
            <span className="font-mono-tabular text-neutral-400">
              {formatDateBR(dataRota)}
            </span>
          </div>
        </header>

        {/* Formulário Touch-Friendly */}
        <form onSubmit={handleSubmit} className="p-5 space-y-4" noValidate>
          {dateLock.locked && (
            <div
              role="alert"
              className="flex items-start gap-3 p-3.5 rounded-xl border bg-red-50 border-red-300 text-red-950 text-xs sm:text-sm font-medium"
            >
              <Lock className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">Data Bloqueada para Lançamentos</p>
                <p className="mt-0.5 text-xs text-red-900">
                  {dateLock.message}
                </p>
              </div>
            </div>
          )}

          {feedback && (
            <div
              role="status"
              aria-live="polite"
              className={`flex items-start gap-3 p-3.5 rounded-xl border text-sm font-medium ${
                feedback.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-red-50 border-red-200 text-red-900'
              }`}
            >
              {feedback.type === 'success' ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
              )}
              <span>{feedback.message}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="consultora-data"
                className="block text-xs font-semibold text-neutral-700 mb-1.5"
              >
                Data da Rota <span className="text-red-600">*</span>
              </label>
              <input
                id="consultora-data"
                type="date"
                value={dataRota}
                onChange={(e) => {
                  setDataRota(e.target.value);
                  setFeedback(null);
                }}
                required
                className="w-full min-h-[48px] px-3.5 rounded-xl border border-neutral-300 bg-white text-neutral-900 text-base font-mono-tabular focus:outline-none focus:ring-2 focus:ring-[#b58938] focus:border-[#b58938]"
              />
            </div>

            <div>
              <label
                htmlFor="consultora-nome"
                className="block text-xs font-semibold text-neutral-700 mb-1.5"
              >
                Nome da Consultora <span className="text-red-600">*</span>
              </label>
              <input
                id="consultora-nome"
                type="text"
                maxLength={80}
                value={consultora}
                onChange={(e) => handleConsultoraChange(e.target.value)}
                placeholder="Ex: JÔSE BARBOSA"
                required
                className="w-full min-h-[48px] px-3.5 rounded-xl border border-neutral-300 bg-white text-neutral-900 text-base font-semibold placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-[#b58938] focus:border-[#b58938]"
              />
            </div>
          </div>

          {/* Identificação obrigatória do cliente titular (filtro dinâmico a partir de 2 caracteres) */}
          <div>
            <label
              htmlFor="cliente-nome"
              className="block text-xs font-bold text-neutral-900 mb-1.5"
            >
              Cliente Titular (Quem deve dar baixa no título){' '}
              <span className="text-red-600">*</span>
            </label>
            <ClientAutocompleteInput
              id="cliente-nome"
              value={nomeCliente}
              onChange={handleNomeClienteChange}
              onSelectClient={handleSelectAutocompleteClient}
              routeClients={routeClients}
              entries={entries}
              activeDate={dataRota}
              disabled={dateLock.locked || isSubmitting}
              required
              placeholder="Digite 2+ letras ou o código do cliente..."
            />
            {availableRouteClients.length > 0 && (
              <p className="mt-1 text-[11px] text-neutral-500">
                {availableRouteClients.length} clientes na rota — as sugestões aparecem ao digitar.
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="cliente-codigo"
                className="block text-xs font-bold text-neutral-900 mb-1.5"
              >
                Código do Cliente
              </label>
              <input
                id="cliente-codigo"
                type="text"
                maxLength={24}
                inputMode="numeric"
                value={codigoCliente}
                disabled={dateLock.locked || isSubmitting}
                onChange={(e) => handleCodigoChange(e.target.value)}
                placeholder="Automático pelo nome"
                className="w-full min-h-[48px] px-3.5 rounded-xl border border-neutral-300 bg-stone-50 text-neutral-900 text-base font-bold font-mono-tabular placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-[#b58938] focus:border-[#b58938] disabled:bg-neutral-100"
              />
              {codeSource && (
                <p className="mt-1 text-[11px] text-neutral-500">
                  {codeSource === 'matched'
                    ? 'Código localizado pelo nome'
                    : codeSource === 'generated'
                      ? 'Código gerado pelo nome'
                      : 'Código ajustado manualmente'}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="cliente-duplicata"
                className="block text-xs font-bold text-neutral-900 mb-1.5"
              >
                Duplicata{' '}
                {tipoRecebimento === 'Nota já Vendida' && !avaria ? (
                  <span className="text-red-600">*</span>
                ) : (
                  <span className="text-neutral-400 font-normal">
                    (opcional)
                  </span>
                )}
              </label>
              <input
                id="cliente-duplicata"
                type="text"
                maxLength={32}
                value={duplicata}
                required={tipoRecebimento === 'Nota já Vendida' && !avaria}
                disabled={dateLock.locked || isSubmitting}
                onChange={(e) => setDuplicata(e.target.value)}
                placeholder={
                  tipoRecebimento === 'Nota já Vendida' && !avaria
                    ? 'Obrigatória (ex: 01/02)'
                    : 'Ex: 01/02'
                }
                className={`w-full min-h-[48px] px-3.5 rounded-xl border bg-white text-neutral-900 text-base font-mono-tabular placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-[#b58938] focus:border-[#b58938] disabled:bg-neutral-100 ${
                  tipoRecebimento === 'Nota já Vendida' && !avaria && !duplicata.trim()
                    ? 'border-amber-400'
                    : 'border-neutral-300'
                }`}
              />
              {tipoRecebimento === 'Nota já Vendida' && !avaria && (
                <p className="mt-1 text-[11px] font-medium text-amber-800">
                  Obrigatória para nota já faturada.
                </p>
              )}
            </div>
          </div>

          {/* Tipo de Recebimento (Obrigatório) */}
          <div>
            <span className="block text-xs font-bold uppercase tracking-wide text-neutral-900 mb-1.5">
              Tipo de Recebimento <span className="text-red-600">*</span>
            </span>
            <div className="grid grid-cols-2 gap-2.5">
              {RECEIPT_ORIGINS.map((origin) => {
                const active = tipoRecebimento === origin;
                return (
                  <button
                    key={origin}
                    type="button"
                    disabled={dateLock.locked || isSubmitting}
                    onClick={() => setTipoRecebimento(origin)}
                    className={`min-h-[50px] px-3 py-2 rounded-xl border text-xs sm:text-sm font-semibold transition-colors cursor-pointer flex flex-col items-center justify-center leading-tight disabled:opacity-50 ${
                      active
                        ? 'bg-neutral-950 border-neutral-950 text-white'
                        : 'bg-white border-neutral-300 text-neutral-700 hover:bg-neutral-50'
                    }`}
                  >
                    <span>{origin}</span>
                    <span
                      className={`text-[10px] font-normal mt-0.5 ${
                        active ? 'text-amber-300' : 'text-neutral-500'
                      }`}
                    >
                      {origin === 'Nota já Vendida'
                        ? 'Já faturada (exige duplicata)'
                        : 'Venda realizada na rota'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Situação: Quitando Tudo ou Haver (Obrigatório) */}
          <div>
            <span className="block text-xs font-bold uppercase tracking-wide text-neutral-900 mb-1.5">
              Situação do Título <span className="text-red-600">*</span>
            </span>
            <div className="grid grid-cols-2 gap-2.5">
              {SETTLEMENT_STATUSES.map((status) => {
                const active = situacaoTitulo === status;
                return (
                  <button
                    key={status}
                    type="button"
                    disabled={dateLock.locked || isSubmitting}
                    onClick={() => setSituacaoTitulo(status)}
                    className={`min-h-[48px] px-3 py-2 rounded-xl border text-xs sm:text-sm font-semibold transition-colors cursor-pointer flex flex-col items-center justify-center leading-tight disabled:opacity-50 ${
                      active
                        ? status === 'Quitando Tudo'
                          ? 'bg-emerald-700 border-emerald-700 text-white'
                          : 'bg-amber-700 border-amber-700 text-white'
                        : 'bg-white border-neutral-300 text-neutral-700 hover:bg-neutral-50'
                    }`}
                  >
                    <span>{status}</span>
                    <span
                      className={`text-[10px] font-normal mt-0.5 ${
                        active ? 'text-white/90' : 'text-neutral-500'
                      }`}
                    >
                      {status === 'Quitando Tudo'
                        ? 'Liquidação total'
                        : 'Pagamento parcial'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Campo de Avaria (títulos que não serão faturados) */}
          <div className="bg-stone-50 border border-neutral-200 rounded-xl p-3.5 space-y-2">
            <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-neutral-900">
              <AlertTriangle className="w-4 h-4 text-rose-600" />
              <span>Avaria (Título que não será faturado)?</span>
            </span>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={dateLock.locked || isSubmitting}
                onClick={() => setAvaria(false)}
                className={`min-h-[42px] px-3 rounded-lg border text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                  !avaria
                    ? 'bg-neutral-900 border-neutral-900 text-white'
                    : 'bg-white border-neutral-300 text-neutral-700 hover:bg-neutral-50'
                }`}
              >
                Não (Normal)
              </button>
              <button
                type="button"
                disabled={dateLock.locked || isSubmitting}
                onClick={() => setAvaria(true)}
                className={`min-h-[42px] px-3 rounded-lg border text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                  avaria
                    ? 'bg-rose-700 border-rose-700 text-white'
                    : 'bg-white border-neutral-300 text-neutral-700 hover:bg-neutral-50'
                }`}
              >
                Sim — Avaria (Não faturar)
              </button>
            </div>
          </div>

          {/* Controle obrigatório de pagamento em nome de outra pessoa */}
          <div className="bg-stone-50 border border-neutral-200 rounded-xl p-3.5 space-y-3">
            <div>
              <span className="flex items-center gap-1.5 text-xs font-semibold text-neutral-800 mb-2">
                <UserCheck className="w-4 h-4 text-[#1f4e78]" />
                <span>
                  Pagamento feito em nome de outra pessoa (terceiro)?{' '}
                  <span className="text-red-600">*</span>
                </span>
              </span>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={dateLock.locked || isSubmitting}
                  onClick={() => {
                    setPagoPorTerceiro(false);
                    setNomePagador('');
                  }}
                  className={`min-h-[44px] px-3 rounded-lg border text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                    pagoPorTerceiro === false
                      ? 'bg-[#1f4e78] border-[#1f4e78] text-white'
                      : 'bg-white border-neutral-300 text-neutral-700 hover:bg-neutral-50'
                  }`}
                >
                  Não (própria cliente)
                </button>
                <button
                  type="button"
                  disabled={dateLock.locked || isSubmitting}
                  onClick={() => setPagoPorTerceiro(true)}
                  className={`min-h-[44px] px-3 rounded-lg border text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                    pagoPorTerceiro === true
                      ? 'bg-amber-700 border-amber-700 text-white'
                      : 'bg-white border-neutral-300 text-neutral-700 hover:bg-neutral-50'
                  }`}
                >
                  Sim (outra pessoa)
                </button>
              </div>
            </div>

            {pagoPorTerceiro === true && (
              <div>
                <label
                  htmlFor="nome-pagador-terceiro"
                  className="block text-xs font-semibold text-amber-950 mb-1"
                >
                  Nome de quem pagou (Titular do PIX / Cartão){' '}
                  <span className="text-red-600">*</span>
                </label>
                <input
                  id="nome-pagador-terceiro"
                  type="text"
                  maxLength={120}
                  value={nomePagador}
                  disabled={dateLock.locked || isSubmitting}
                  onChange={(e) => setNomePagador(e.target.value)}
                  placeholder="Ex: Carlos Eduardo (Esposo) ou Ana Paula"
                  required
                  className="w-full min-h-[48px] px-3.5 rounded-xl border border-amber-400 bg-white text-neutral-900 text-base placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-amber-600 disabled:bg-neutral-100"
                />
                <p className="mt-1 text-[11px] text-amber-900">
                  Obrigatório para identificar no extrato quem pagou pela nota da cliente acima.
                </p>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="forma-pagamento"
                className="block text-xs font-semibold text-neutral-700 mb-1.5"
              >
                Forma de Pagamento <span className="text-red-600">*</span>
              </label>
              <select
                id="forma-pagamento"
                value={formaPagamento}
                disabled={dateLock.locked || isSubmitting}
                onChange={(e) =>
                  setFormaPagamento(e.target.value as PaymentMethod | '')
                }
                required
                className="w-full min-h-[48px] px-3.5 rounded-xl border border-neutral-300 bg-white text-neutral-900 text-base focus:outline-none focus:ring-2 focus:ring-[#b58938] focus:border-[#b58938] disabled:bg-neutral-100"
              >
                <option value="" disabled>
                  Selecione...
                </option>
                {PAYMENT_METHODS.map((method) => (
                  <option key={method} value={method}>
                    {method}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="valor-recebido"
                className="block text-xs font-semibold text-neutral-700 mb-1.5"
              >
                Valor (R$) <span className="text-red-600">*</span>
              </label>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-neutral-500 pointer-events-none">
                  R$
                </span>
                <input
                  id="valor-recebido"
                  type="text"
                  inputMode="decimal"
                  value={valorInput}
                  disabled={dateLock.locked || isSubmitting}
                  onChange={(e) => setValorInput(e.target.value)}
                  placeholder="0,00"
                  required
                  className="w-full min-h-[48px] pl-10 pr-3.5 rounded-xl border border-neutral-300 bg-white text-neutral-900 text-base font-semibold font-mono-tabular placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-[#b58938] focus:border-[#b58938] disabled:bg-neutral-100"
                />
              </div>
            </div>
          </div>

          <div>
            <label
              htmlFor="observacao"
              className="block text-xs font-semibold text-neutral-700 mb-1.5"
            >
              Observação{' '}
              <span className="text-neutral-400 font-normal">(opcional)</span>
            </label>
            <input
              id="observacao"
              type="text"
              maxLength={300}
              value={observacao}
              disabled={dateLock.locked || isSubmitting}
              onChange={(e) => setObservacao(e.target.value)}
              placeholder="Ex: Restante combinado para dia 25"
              className="w-full min-h-[48px] px-3.5 rounded-xl border border-neutral-300 bg-white text-neutral-900 text-base placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-[#b58938] focus:border-[#b58938] disabled:bg-neutral-100"
            />
          </div>

          <button
            type="submit"
            disabled={dateLock.locked || isSubmitting}
            className="w-full min-h-[54px] mt-2 rounded-xl bg-neutral-950 hover:bg-neutral-800 active:scale-[0.99] text-white font-bold text-sm tracking-wide uppercase transition-all cursor-pointer shadow-sm disabled:bg-neutral-300 disabled:text-neutral-500 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#b58938]"
          >
            {dateLock.locked
              ? 'DATA BLOQUEADA PARA LANÇAMENTO'
              : isSubmitting
                ? 'SALVANDO RECEBIMENTO...'
                : 'REGISTRAR RECEBIMENTO'}
          </button>
        </form>

        {/* Mini-Resumo no Rodapé da Consultora */}
        <footer className="bg-stone-50 border-t border-neutral-200 px-5 py-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-neutral-600">
              Resumo do Dia · {consultora.trim() || 'Consultora'}
            </h2>
            <span className="text-xs text-neutral-500 tabular-nums">
              {dailySummary.entries.length}{' '}
              {dailySummary.entries.length === 1 ? 'lançamento' : 'lançamentos'}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="bg-white border border-neutral-200 rounded-xl p-3">
              <div className="flex items-center gap-1.5 text-xs font-medium text-neutral-500">
                <Banknote className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>Dinheiro em mãos</span>
              </div>
              <p className="mt-1 text-lg font-bold text-neutral-900 font-mono-tabular">
                {formatBRL(dailySummary.dinheiro)}
              </p>
            </div>

            <div className="bg-white border border-neutral-200 rounded-xl p-3">
              <div className="flex items-center gap-1.5 text-xs font-medium text-neutral-500">
                <CreditCard className="w-4 h-4 text-[#1f4e78] shrink-0" />
                <span>PIX / Cartão</span>
              </div>
              <p className="mt-1 text-lg font-bold text-neutral-900 font-mono-tabular">
                {formatBRL(dailySummary.pixCartao)}
              </p>
            </div>
          </div>

          <div className="mt-3 pt-3 border-t border-neutral-200 flex items-center justify-between">
            <span className="text-xs font-semibold text-neutral-600 uppercase tracking-wide">
              Total Lançado Hoje
            </span>
            <span className="text-base font-bold text-neutral-950 font-mono-tabular">
              {formatBRL(dailySummary.total)}
            </span>
          </div>

          {dailySummary.entries.length > 0 && (
            <div className="mt-4 pt-3 border-t border-neutral-200">
              <p className="text-xs font-semibold text-neutral-500 mb-2">
                Últimos lançamentos desta data
              </p>
              <ul className="divide-y divide-neutral-200">
                {[...dailySummary.entries].reverse().map((item) => {
                  const canDelete =
                    !dateLock.locked &&
                    (isAdmin || item.createdByUid === currentUserUid);
                  return (
                    <li
                      key={item.id}
                      className="py-2.5 flex items-start justify-between gap-2 text-sm"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-neutral-900 truncate">
                          <span className="font-mono-tabular text-neutral-500 mr-1">
                            [{item.codigoCliente || '—'}]
                          </span>
                          {item.nomeCliente}
                        </p>
                        <p className="text-xs text-neutral-600 tabular-nums flex flex-wrap items-center gap-1.5">
                          <span>{item.tipoRecebimento} ·</span>
                          <span
                            className={
                              item.situacaoTitulo === 'Quitando Tudo'
                                ? 'text-emerald-800 font-medium'
                                : 'text-amber-800 font-medium'
                            }
                          >
                            {item.situacaoTitulo}
                          </span>
                          {item.avaria && (
                            <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 text-[10px] font-bold uppercase">
                              Avaria (Não faturado)
                            </span>
                          )}
                        </p>
                        <p className="text-xs text-neutral-500 tabular-nums flex items-center gap-1.5">
                          <span>
                            {item.duplicata ? `Dup. ${item.duplicata} · ` : ''}
                            {item.formaPagamento}
                          </span>
                          {item.hasPendingWrites ? (
                            <span className="inline-flex items-center gap-0.5 text-amber-700 font-medium">
                              <CloudOff className="w-3 h-3" />
                              Pendente
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-0.5 text-emerald-700">
                              <Check className="w-3 h-3" />
                              Planilha
                            </span>
                          )}
                        </p>
                        {item.pagoPorTerceiro && item.nomePagador && (
                          <p className="text-xs text-amber-800 font-medium mt-0.5">
                            Pago por (3º): {item.nomePagador}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="font-semibold text-neutral-900 font-mono-tabular">
                          {formatBRL(item.valor)}
                        </span>
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => void onDeleteEntry(item.id)}
                            title="Excluir lançamento"
                            aria-label={`Excluir lançamento de ${item.nomeCliente}`}
                            className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-neutral-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </footer>
      </div>

      {/* Modal de Alerta para Lançamento Semelhante / Duplicado */}
      {pendingDuplicate && (
        <DuplicateAlertModal
          candidate={pendingDuplicate.payload}
          matches={pendingDuplicate.matches}
          isSubmitting={isSubmitting}
          onCancel={() => setPendingDuplicate(null)}
          onConfirm={() => void commitEntry(pendingDuplicate.payload)}
        />
      )}
    </div>
  );
};
