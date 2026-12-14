import React, { useMemo, useRef, useState } from 'react';
import {
  RefreshCw,
  Printer,
  Trash2,
  Check,
  Users,
  Plus,
  ChevronDown,
  ChevronUp,
  Lock,
  Unlock,
  AlertTriangle,
  KeyRound,
  FileSpreadsheet,
  Sparkles,
  Link2,
  Copy,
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
  DEFAULT_CONSULTORA_NAME,
  findSimilarEntries,
  formatDateBR,
  getDateLockStatus,
  getTodayISO,
  normalizeName,
  resolveClientCodeFromName,
} from '../utils/storage';
import { buildShareLinkForConsultora } from '../services/sheetsApi';
import { A4ReportSheet } from './A4ReportSheet';
import { DuplicateAlertModal } from './DuplicateAlertModal';

interface GestorViewProps {
  entries: RouteEntry[];
  routeClients: RouteClientItem[];
  closedDays: ClosedDayInfo[];
  selectedDate: string;
  onChangeDate: (date: string) => void;
  selectedConsultora: string;
  onChangeConsultora: (consultora: string) => void;
  onRefresh: () => void;
  onDeleteEntry: (id: string) => Promise<void>;
  onAddEntry: (entry: NewRouteEntryPayload) => Promise<void>;
  onAddRouteClients: (
    clients: Array<{ codigoCliente: string; nomeCliente: string }>,
    dataRota: string,
    consultora: string
  ) => Promise<void>;
  onDeleteRouteClient: (id: string) => Promise<void>;
  onCloseDay: (dataRota: string) => Promise<void>;
  onReopenDay: (dataRota: string) => Promise<void>;
  onUpdateGestaoPin: (newPin: string) => Promise<void>;
  onSeedSampleData: () => Promise<void>;
  onClearDayEntries: (dataRota: string) => Promise<void>;
  scriptUrl: string;
  isLocalOnly: boolean;
  onOpenSheetsSetup: () => void;
}

function parseClientLine(line: string): {
  codigoCliente: string;
  nomeCliente: string;
} | null {
  const trimmed = line.trim();
  if (!trimmed) return null;

  const match = trimmed.match(/^(\d+)\s*[-–;,\t|]\s*(.+)$/);
  if (match) {
    return {
      codigoCliente: match[1].trim(),
      nomeCliente: match[2].trim(),
    };
  }
  return {
    codigoCliente: '',
    nomeCliente: trimmed,
  };
}

function escapeCsvField(val: string): string {
  const s = val.replace(/"/g, '""');
  return `"${s}"`;
}

export const GestorView: React.FC<GestorViewProps> = ({
  entries,
  routeClients,
  closedDays,
  selectedDate,
  onChangeDate,
  selectedConsultora,
  onChangeConsultora,
  onRefresh,
  onDeleteEntry,
  onAddEntry,
  onAddRouteClients,
  onDeleteRouteClient,
  onCloseDay,
  onReopenDay,
  onUpdateGestaoPin,
  onSeedSampleData,
  onClearDayEntries,
  scriptUrl,
  isLocalOnly,
  onOpenSheetsSetup,
}) => {
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmReopen, setConfirmReopen] = useState(false);
  const [justRefreshed, setJustRefreshed] = useState(false);
  const [showRosterPanel, setShowRosterPanel] = useState(false);
  const [showPinPanel, setShowPinPanel] = useState(false);
  const [showLinkPanel, setShowLinkPanel] = useState(false);
  const [copiedJoseLink, setCopiedJoseLink] = useState(false);
  const [bulkClientsText, setBulkClientsText] = useState('');
  const [rosterConsultora, setRosterConsultora] = useState(
    DEFAULT_CONSULTORA_NAME
  );
  const [rosterSavedNotice, setRosterSavedNotice] = useState('');
  const [newPinInput, setNewPinInput] = useState('');
  const [pinNotice, setPinNotice] = useState('');

  // Quick-launch form inside spreadsheet panel for any client
  const [quickClient, setQuickClient] = useState<RouteClientItem | null>(null);
  const [quickDuplicata, setQuickDuplicata] = useState('');
  const [quickOrigin, setQuickOrigin] = useState<ReceiptOrigin | ''>('');
  const [quickStatus, setQuickStatus] = useState<SettlementStatus | ''>('');
  const [quickThirdParty, setQuickThirdParty] = useState<boolean | null>(null);
  const [quickPayerName, setQuickPayerName] = useState('');
  const [quickPayment, setQuickPayment] = useState<PaymentMethod | ''>('');
  const [quickValor, setQuickValor] = useState('');
  const [quickObs, setQuickObs] = useState('');
  const [quickError, setQuickError] = useState('');
  const [isQuickSubmitting, setIsQuickSubmitting] = useState(false);
  const lastQuickSubmitRef = useRef<number>(0);

  const [pendingDuplicate, setPendingDuplicate] = useState<{
    payload: NewRouteEntryPayload;
    matches: SimilarEntryMatch[];
  } | null>(null);

  const dateLock = useMemo(
    () => getDateLockStatus(selectedDate, entries, closedDays),
    [selectedDate, entries, closedDays]
  );

  const consultoraOptions = useMemo(() => {
    const set = new Set<string>([DEFAULT_CONSULTORA_NAME]);
    for (const entry of entries) {
      const name = entry.consultora.trim();
      if (name) set.add(name);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [entries]);

  const filteredEntries = useMemo(() => {
    return entries.filter((entry) => {
      if (selectedDate && entry.dataRota !== selectedDate) return false;
      if (
        selectedConsultora !== 'Todas' &&
        normalizeName(entry.consultora) !== normalizeName(selectedConsultora)
      ) {
        return false;
      }
      return true;
    });
  }, [entries, selectedDate, selectedConsultora]);

  const hasCashEntries = useMemo(
    () => filteredEntries.some((e) => e.formaPagamento === 'Dinheiro'),
    [filteredEntries]
  );

  const filteredRouteClients = useMemo(() => {
    return routeClients.filter((c) => {
      if (selectedDate && c.dataRota !== selectedDate) return false;
      if (
        selectedConsultora !== 'Todas' &&
        normalizeName(c.consultora) !== normalizeName(selectedConsultora)
      ) {
        return false;
      }
      return true;
    });
  }, [routeClients, selectedDate, selectedConsultora]);

  const paidNamesSet = useMemo(() => {
    const set = new Set<string>();
    for (const e of filteredEntries) {
      set.add(normalizeName(e.nomeCliente));
    }
    return set;
  }, [filteredEntries]);

  const handleRefreshClick = () => {
    onRefresh();
    setJustRefreshed(true);
    window.setTimeout(() => setJustRefreshed(false), 1800);
  };

  const handlePrint = () => {
    window.print();
  };

  const handleExportCSV = () => {
    const headers = [
      'DATA',
      'CONSULTORA',
      'CÓDIGO',
      'DUPLICATA',
      'CLIENTE TITULAR',
      'PAGO POR TERCEIRO',
      'NOME PAGADOR',
      'TIPO RECEBIMENTO',
      'SITUAÇÃO',
      'FORMA PAGAMENTO',
      'VALOR (R$)',
      'OBSERVAÇÃO',
    ];
    const rows = filteredEntries.map((e) => [
      formatDateBR(e.dataRota),
      e.consultora,
      e.codigoCliente || '',
      e.duplicata || '',
      e.nomeCliente,
      e.pagoPorTerceiro ? 'Sim' : 'Não',
      e.nomePagador || '',
      e.tipoRecebimento,
      e.situacaoTitulo,
      e.formaPagamento,
      e.valor.toFixed(2).replace('.', ','),
      e.observacao || '',
    ]);

    const csv =
      '\uFEFF' +
      [headers, ...rows]
        .map((r) => r.map((cell) => escapeCsvField(String(cell))).join(';'))
        .join('\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `prestacao-contas-${selectedDate || 'rota'}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleConfirmClear = async () => {
    await onClearDayEntries(selectedDate);
    setConfirmClear(false);
  };

  const handleBulkImport = async (e: React.FormEvent) => {
    e.preventDefault();
    const rawLines = bulkClientsText
      .split(/\r?\n/)
      .map(parseClientLine)
      .filter(
        (item): item is { codigoCliente: string; nomeCliente: string } =>
          item !== null
      );

    if (rawLines.length === 0) return;

    let simulatedClients = [...routeClients];
    const resolvedLines = rawLines.map((item) => {
      let code = item.codigoCliente;
      if (!code) {
        code = resolveClientCodeFromName(
          item.nomeCliente,
          simulatedClients,
          entries
        ).code;
      }
      simulatedClients = [
        ...simulatedClients,
        {
          id: `tmp-${simulatedClients.length}`,
          dataRota: selectedDate,
          consultora: rosterConsultora.trim() || DEFAULT_CONSULTORA_NAME,
          codigoCliente: code,
          nomeCliente: item.nomeCliente,
        },
      ];
      return { codigoCliente: code, nomeCliente: item.nomeCliente };
    });

    const targetConsultora =
      rosterConsultora.trim() || DEFAULT_CONSULTORA_NAME;
    await onAddRouteClients(resolvedLines, selectedDate, targetConsultora);
    setBulkClientsText('');
    setRosterSavedNotice(
      `${resolvedLines.length} ${resolvedLines.length === 1 ? 'cliente adicionado' : 'clientes adicionados'} à planilha com código automático!`
    );
    window.setTimeout(() => setRosterSavedNotice(''), 3200);
  };

  const handleUpdatePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newPinInput.trim();
    if (trimmed.length < 4 || trimmed.length > 20) {
      setPinNotice('O PIN deve ter entre 4 e 20 caracteres.');
      return;
    }
    await onUpdateGestaoPin(trimmed);
    setNewPinInput('');
    setPinNotice('Novo PIN da Gestão salvo na nuvem!');
    window.setTimeout(() => setPinNotice(''), 3000);
  };

  const handleStartQuickEntry = (client: RouteClientItem) => {
    if (dateLock.locked) return;
    setQuickClient(client);
    setQuickDuplicata('');
    setQuickOrigin('');
    setQuickStatus('');
    setQuickThirdParty(null);
    setQuickPayerName('');
    setQuickPayment('');
    setQuickValor('');
    setQuickObs('');
    setQuickError('');
  };

  const commitQuickEntry = async (payload: NewRouteEntryPayload) => {
    const now = Date.now();
    if (isQuickSubmitting || now - lastQuickSubmitRef.current < 1200) return;

    lastQuickSubmitRef.current = now;
    setIsQuickSubmitting(true);
    try {
      await onAddEntry(payload);
      setQuickClient(null);
      setPendingDuplicate(null);
    } finally {
      setIsQuickSubmitting(false);
    }
  };

  const handleSubmitQuickEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickClient || dateLock.locked || isQuickSubmitting) return;
    setQuickError('');

    const parsedValor = Number(
      quickValor.trim().replace(/\./g, '').replace(',', '.')
    );
    if (!quickOrigin) {
      setQuickError('Selecione Nota já Vendida ou Venda Feita no Dia.');
      return;
    }
    if (!quickStatus) {
      setQuickError('Selecione Quitando Tudo ou Haver.');
      return;
    }
    if (quickThirdParty === null) {
      setQuickError('Informe se foi pago em nome de outra pessoa.');
      return;
    }
    if (quickThirdParty && !quickPayerName.trim()) {
      setQuickError('Informe o nome de quem pagou (terceiro).');
      return;
    }
    if (!quickPayment) {
      setQuickError('Selecione a forma de pagamento.');
      return;
    }
    if (!Number.isFinite(parsedValor) || parsedValor <= 0) {
      setQuickError('Informe um valor válido.');
      return;
    }

    const finalCode =
      quickClient.codigoCliente.trim() ||
      resolveClientCodeFromName(quickClient.nomeCliente, routeClients, entries)
        .code;

    const payload: NewRouteEntryPayload = {
      dataRota: selectedDate,
      consultora: (quickClient.consultora || DEFAULT_CONSULTORA_NAME).slice(
        0,
        80
      ),
      codigoCliente: finalCode.slice(0, 24),
      duplicata: quickDuplicata.trim().slice(0, 32),
      nomeCliente: quickClient.nomeCliente.slice(0, 120),
      pagoPorTerceiro: quickThirdParty,
      nomePagador: quickThirdParty ? quickPayerName.trim().slice(0, 120) : '',
      tipoRecebimento: quickOrigin,
      situacaoTitulo: quickStatus,
      formaPagamento: quickPayment,
      valor: Math.round(parsedValor * 100) / 100,
      observacao: quickObs.trim().slice(0, 300),
    };

    const similarMatches = findSimilarEntries(payload, entries);
    if (similarMatches.length > 0) {
      setPendingDuplicate({ payload, matches: similarMatches });
      return;
    }

    await commitQuickEntry(payload);
  };

  const canReopenToday =
    dateLock.locked &&
    dateLock.reason === 'closed' &&
    selectedDate >= getTodayISO();

  return (
    <div className="py-5 px-3 sm:px-6">
      {/* Barra de Controles do Gestor (oculta na impressão) */}
      <div className="no-print max-w-[210mm] mx-auto mb-4 bg-white border border-neutral-200 rounded-xl p-4 shadow-sm space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          {/* Filtros */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1">
            <div>
              <label
                htmlFor="gestor-data-filtro"
                className="block text-xs font-semibold text-neutral-600 mb-1"
              >
                Data da Rota
              </label>
              <input
                id="gestor-data-filtro"
                type="date"
                value={selectedDate}
                onChange={(e) => {
                  onChangeDate(e.target.value);
                  setConfirmReopen(false);
                }}
                className="w-full h-10 px-3 rounded-lg border border-neutral-300 bg-white text-sm text-neutral-900 font-mono-tabular focus:outline-none focus:ring-2 focus:ring-[#1f4e78]"
              />
            </div>

            <div>
              <label
                htmlFor="gestor-consultora-filtro"
                className="block text-xs font-semibold text-neutral-600 mb-1"
              >
                Filtrar por Consultora
              </label>
              <select
                id="gestor-consultora-filtro"
                value={selectedConsultora}
                onChange={(e) => onChangeConsultora(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-neutral-300 bg-white text-sm text-neutral-900 focus:outline-none focus:ring-2 focus:ring-[#1f4e78]"
              >
                <option value="Todas">Todas</option>
                {consultoraOptions.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Ações */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowRosterPanel((prev) => !prev)}
              className="h-10 px-3 rounded-lg border border-neutral-300 bg-stone-50 hover:bg-stone-100 text-neutral-900 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Users className="w-3.5 h-3.5 text-[#b58938]" />
              <span>Clientes ({filteredRouteClients.length})</span>
              {showRosterPanel ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setShowPinPanel((prev) => !prev)}
              className="h-10 px-3 rounded-lg border border-neutral-300 bg-stone-50 hover:bg-stone-100 text-neutral-900 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <KeyRound className="w-3.5 h-3.5 text-[#1f4e78]" />
              <span>PIN da Gestão</span>
            </button>

            <button
              type="button"
              onClick={() => setShowLinkPanel((prev) => !prev)}
              className="h-10 px-3 rounded-lg border border-neutral-300 bg-stone-50 hover:bg-stone-100 text-neutral-900 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Link2 className="w-3.5 h-3.5 text-emerald-700" />
              <span>{isLocalOnly ? 'Conectar Planilha' : 'Link da Jôse'}</span>
            </button>

            <button
              type="button"
              onClick={handleRefreshClick}
              className="h-10 px-3 rounded-lg border border-neutral-300 bg-white hover:bg-neutral-50 text-neutral-800 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {justRefreshed ? (
                <>
                  <Check className="w-4 h-4 text-emerald-600" />
                  <span>Atualizado</span>
                </>
              ) : (
                <>
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Atualizar Dados</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleExportCSV}
              title="Baixar planilha CSV compatível com Google Planilhas e Excel"
              className="h-10 px-3 rounded-lg border border-neutral-300 bg-white hover:bg-neutral-50 text-neutral-800 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
              <span>Google Planilhas (CSV)</span>
            </button>

            {!dateLock.locked && filteredEntries.length > 0 && (
              <button
                type="button"
                onClick={() => void onCloseDay(selectedDate)}
                className="h-10 px-3.5 rounded-lg bg-[#1f4e78] hover:bg-[#173c5d] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Fechar Dia</span>
              </button>
            )}

            <button
              type="button"
              onClick={handlePrint}
              className="h-10 px-4 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold inline-flex items-center gap-2 shadow-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>Imprimir Relatório / Salvar PDF</span>
            </button>

            {!dateLock.locked && filteredEntries.length > 0 && (
              !confirmClear ? (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="h-10 px-3 rounded-lg text-neutral-500 hover:text-red-700 hover:bg-red-50 text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Limpar Dados de Teste</span>
                </button>
              ) : (
                <div className="inline-flex items-center gap-1.5 bg-red-50 border border-red-200 rounded-lg px-2 py-1">
                  <button
                    type="button"
                    onClick={() => void handleConfirmClear()}
                    className="h-7 px-2.5 rounded bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                  >
                    Confirmar limpeza
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="h-7 px-2 rounded text-neutral-600 hover:text-neutral-900 text-xs font-medium cursor-pointer whitespace-nowrap"
                  >
                    Cancelar
                  </button>
                </div>
              )
            )}
          </div>
        </div>

        {/* Botão opcional para carregar 3 exemplos caso a base esteja vazia */}
        {entries.length === 0 && !dateLock.locked && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg bg-stone-50 border border-neutral-200 text-xs">
            <span className="text-neutral-700">
              {isLocalOnly
                ? 'Modo de teste local ativo. Deseja carregar 3 exemplos ou conectar sua Planilha Google?'
                : 'Planilha Google conectada e pronta. Deseja carregar 3 lançamentos de exemplo para testar a folha A4 e o Dashboard?'}
            </span>
            <button
              type="button"
              onClick={() => void onSeedSampleData()}
              className="h-8 px-3 rounded-lg bg-neutral-950 hover:bg-neutral-800 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#b58938]" />
              <span>Carregar 3 Exemplos Hoje</span>
            </button>
          </div>
        )}

        {/* Painel Link da Jôse e Planilha Google */}
        {showLinkPanel && (
          <div className="pt-3 border-t border-neutral-200 space-y-2.5">
            {isLocalOnly || !scriptUrl ? (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-amber-50 border border-amber-200 rounded-lg p-3 text-xs">
                <span className="text-amber-950">
                  Você está no <strong>Modo Local</strong> (dados salvos apenas neste navegador). Conecte sua Planilha Google para sincronizar com o celular da Jôse e ter os Dashboards na planilha.
                </span>
                <button
                  type="button"
                  onClick={onOpenSheetsSetup}
                  className="h-9 px-3.5 rounded-lg bg-neutral-950 text-white font-semibold cursor-pointer shrink-0"
                >
                  Conectar Planilha Google
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wide text-neutral-800">
                    Link Automático para o Celular da Jôse &amp; Planilha Google
                  </h3>
                  <p className="text-xs text-neutral-500">
                    Envie este link para a Jôse abrir no celular: o app já abre conectado direto à sua planilha sem precisar configurar nada lá.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const link = buildShareLinkForConsultora(scriptUrl);
                      void navigator.clipboard.writeText(link).then(() => {
                        setCopiedJoseLink(true);
                        window.setTimeout(() => setCopiedJoseLink(false), 2500);
                      });
                    }}
                    className="h-9 px-3.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {copiedJoseLink ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>Link da Jôse Copiado!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copiar Link Pronto para a Jôse</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={onOpenSheetsSetup}
                    className="h-9 px-3 rounded-lg border border-neutral-300 bg-white hover:bg-neutral-50 text-neutral-800 text-xs font-semibold cursor-pointer"
                  >
                    Trocar / Ver Código da Planilha
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Painel para alterar PIN da Gestão */}
        {showPinPanel && (
          <div className="pt-3 border-t border-neutral-200 space-y-2.5">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wide text-neutral-800">
                Alterar Senha (PIN) do Usuário Gestão
              </h3>
              <p className="text-xs text-neutral-500">
                Defina um PIN pessoal (4 a 20 caracteres) para proteger o acesso completo da Gestão contra alterações da consultora.
              </p>
            </div>
            <form
              onSubmit={(e) => void handleUpdatePinSubmit(e)}
              className="flex flex-col sm:flex-row gap-2 max-w-md"
            >
              <input
                type="password"
                minLength={4}
                maxLength={20}
                value={newPinInput}
                onChange={(e) => setNewPinInput(e.target.value)}
                placeholder="Novo PIN da Gestão (mín. 4 dígitos)"
                required
                className="flex-1 h-9 px-3 rounded-lg border border-neutral-300 text-xs text-neutral-900"
              />
              <button
                type="submit"
                className="h-9 px-4 rounded-lg bg-[#1f4e78] hover:bg-[#173c5d] text-white text-xs font-semibold cursor-pointer shrink-0"
              >
                Salvar Novo PIN
              </button>
            </form>
            {pinNotice && (
              <p className="text-xs font-medium text-emerald-700">
                {pinNotice}
              </p>
            )}
          </div>
        )}

        {/* Status do Fechamento Diário */}
        {dateLock.locked ? (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg bg-neutral-900 text-white text-xs">
            <div className="flex items-center gap-2">
              <Lock className="w-4 h-4 text-[#b58938] shrink-0" />
              <span>
                <strong>Dia {formatDateBR(selectedDate)} Bloqueado:</strong>{' '}
                {dateLock.reason === 'closed'
                  ? 'Relatório diário fechado — novos lançamentos ou exclusões nesta data estão bloqueados.'
                  : 'Data anterior já lançada — encerrada automaticamente para impedir lançamentos retroativos.'}
              </span>
            </div>

            {canReopenToday && (
              <div className="shrink-0">
                {!confirmReopen ? (
                  <button
                    type="button"
                    onClick={() => setConfirmReopen(true)}
                    className="h-7 px-2.5 rounded border border-neutral-600 hover:bg-neutral-800 text-neutral-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Unlock className="w-3 h-3" />
                    <span>Reabrir hoje</span>
                  </button>
                ) : (
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        void onReopenDay(selectedDate);
                        setConfirmReopen(false);
                      }}
                      className="h-7 px-2.5 rounded bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-semibold cursor-pointer"
                    >
                      Confirmar reabertura
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmReopen(false)}
                      className="h-7 px-2 rounded text-neutral-300 hover:text-white text-[11px] cursor-pointer"
                    >
                      Cancelar
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          hasCashEntries && (
            <div className="flex items-center justify-between gap-2 px-3.5 py-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-950 text-xs">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                <span>
                  Há recebimento em <strong>dinheiro em espécie</strong> em{' '}
                  {formatDateBR(selectedDate)}. Ao concluir a rota, clique em{' '}
                  <strong>Fechar Dia</strong> e imprima o relatório diário.
                </span>
              </div>
            </div>
          )
        )}

        {/* Painel para lançar todos os nomes das clientes de uma vez na planilha */}
        {showRosterPanel && (
          <div className="pt-3 border-t border-neutral-200 space-y-4">
            <form
              onSubmit={(e) => void handleBulkImport(e)}
              className="space-y-2.5"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wide text-neutral-800">
                    Lançar Lista de Clientes na Planilha (Em Lote)
                  </h3>
                  <p className="text-xs text-neutral-500">
                    Digite ou cole um nome por linha (se não informar código, ele é gerado automaticamente a partir do nome).
                  </p>
                </div>
                <div className="shrink-0">
                  <input
                    type="text"
                    value={rosterConsultora}
                    onChange={(e) => setRosterConsultora(e.target.value)}
                    placeholder="Consultora"
                    aria-label="Consultora da lista"
                    className="h-9 px-3 rounded-lg border border-neutral-300 text-xs font-semibold text-neutral-900 w-44"
                  />
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5">
                <textarea
                  rows={3}
                  value={bulkClientsText}
                  onChange={(e) => setBulkClientsText(e.target.value)}
                  placeholder={`Exemplo (um nome por linha):\nSalão Beleza Pura Ltda\n1089 - Maria Aparecida Ferreira\nAna Claudia Oliveira`}
                  className="flex-1 p-2.5 rounded-lg border border-neutral-300 text-xs font-mono-tabular text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-[#1f4e78]"
                />
                <button
                  type="submit"
                  className="sm:w-44 h-10 sm:h-auto px-4 rounded-lg bg-neutral-950 hover:bg-neutral-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  <span>Carregar na Planilha</span>
                </button>
              </div>

              {rosterSavedNotice && (
                <p className="text-xs font-medium text-emerald-700">
                  {rosterSavedNotice}
                </p>
              )}
            </form>

            {filteredRouteClients.length > 0 && (
              <div>
                <p className="text-xs font-semibold text-neutral-700 mb-2">
                  Clientes na rota desta data ({filteredRouteClients.length}):
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-52 overflow-y-auto pr-1">
                  {filteredRouteClients.map((client) => {
                    const isPaid = paidNamesSet.has(
                      normalizeName(client.nomeCliente)
                    );
                    return (
                      <div
                        key={client.id}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-neutral-200 bg-stone-50 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-neutral-900 truncate">
                            <span className="font-mono-tabular text-neutral-500 mr-1">
                              {client.codigoCliente || '—'}
                            </span>
                            · {client.nomeCliente}
                          </p>
                          <p
                            className={`text-[11px] ${
                              isPaid
                                ? 'text-emerald-700 font-medium'
                                : 'text-neutral-500'
                            }`}
                          >
                            {isPaid ? 'Lançado na planilha' : 'Aguardando baixa'}
                          </p>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {!dateLock.locked && (
                            <button
                              type="button"
                              onClick={() => handleStartQuickEntry(client)}
                              className="h-7 px-2.5 rounded bg-[#1f4e78] hover:bg-[#173c5d] text-white text-[11px] font-semibold cursor-pointer"
                            >
                              Lançar
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void onDeleteRouteClient(client.id)}
                            title="Remover da lista"
                            className="w-7 h-7 flex items-center justify-center rounded text-neutral-400 hover:text-red-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Formulário rápido para lançar pagamento direto da lista do Gestor */}
            {quickClient && !dateLock.locked && (
              <form
                onSubmit={(e) => void handleSubmitQuickEntry(e)}
                className="p-3.5 rounded-xl border border-[#1f4e78]/30 bg-blue-50/40 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold text-neutral-900">
                    Lançar Recebimento: [{quickClient.codigoCliente || 'Auto'}]{' '}
                    {quickClient.nomeCliente}
                  </p>
                  <button
                    type="button"
                    onClick={() => setQuickClient(null)}
                    className="text-xs text-neutral-500 hover:text-neutral-900 cursor-pointer"
                  >
                    Fechar
                  </button>
                </div>

                {quickError && (
                  <p className="text-xs font-semibold text-red-700">
                    {quickError}
                  </p>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <select
                    value={quickOrigin}
                    onChange={(e) =>
                      setQuickOrigin(e.target.value as ReceiptOrigin | '')
                    }
                    className="h-9 px-2 rounded border border-neutral-300 bg-white text-xs"
                  >
                    <option value="">Tipo Recebimento...</option>
                    {RECEIPT_ORIGINS.map((o) => (
                      <option key={o} value={o}>
                        {o}
                      </option>
                    ))}
                  </select>

                  <select
                    value={quickStatus}
                    onChange={(e) =>
                      setQuickStatus(e.target.value as SettlementStatus | '')
                    }
                    className="h-9 px-2 rounded border border-neutral-300 bg-white text-xs"
                  >
                    <option value="">Haver / Quitação...</option>
                    {SETTLEMENT_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>

                  <select
                    value={quickPayment}
                    onChange={(e) =>
                      setQuickPayment(e.target.value as PaymentMethod | '')
                    }
                    className="h-9 px-2 rounded border border-neutral-300 bg-white text-xs"
                  >
                    <option value="">Forma Pagamento...</option>
                    {PAYMENT_METHODS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>

                  <input
                    type="text"
                    value={quickValor}
                    onChange={(e) => setQuickValor(e.target.value)}
                    placeholder="Valor R$ (ex: 150,00)"
                    className="h-9 px-2.5 rounded border border-neutral-300 bg-white text-xs font-mono-tabular"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <select
                    value={
                      quickThirdParty === null
                        ? ''
                        : quickThirdParty
                          ? 'sim'
                          : 'nao'
                    }
                    onChange={(e) => {
                      if (e.target.value === 'sim') setQuickThirdParty(true);
                      else if (e.target.value === 'nao') {
                        setQuickThirdParty(false);
                        setQuickPayerName('');
                      } else setQuickThirdParty(null);
                    }}
                    className="h-9 px-2 rounded border border-neutral-300 bg-white text-xs"
                  >
                    <option value="">Pago por outra pessoa?...</option>
                    <option value="nao">Não (própria cliente)</option>
                    <option value="sim">Sim (outra pessoa)</option>
                  </select>

                  {quickThirdParty ? (
                    <input
                      type="text"
                      value={quickPayerName}
                      onChange={(e) => setQuickPayerName(e.target.value)}
                      placeholder="Nome de quem pagou (obrigatório)"
                      className="h-9 px-2.5 rounded border border-amber-400 bg-white text-xs"
                    />
                  ) : (
                    <input
                      type="text"
                      value={quickDuplicata}
                      onChange={(e) => setQuickDuplicata(e.target.value)}
                      placeholder="Duplicata (opcional)"
                      className="h-9 px-2.5 rounded border border-neutral-300 bg-white text-xs"
                    />
                  )}

                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={quickObs}
                      onChange={(e) => setQuickObs(e.target.value)}
                      placeholder="Obs. (opcional)"
                      className="flex-1 h-9 px-2.5 rounded border border-neutral-300 bg-white text-xs"
                    />
                    <button
                      type="submit"
                      disabled={isQuickSubmitting}
                      className="h-9 px-3 rounded bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer shrink-0 disabled:opacity-60"
                    >
                      {isQuickSubmitting ? 'Salvando...' : 'Salvar'}
                    </button>
                  </div>
                </div>
              </form>
            )}
          </div>
        )}
      </div>

      {/* Área de Impressão A4 */}
      <A4ReportSheet
        entries={filteredEntries}
        selectedDate={selectedDate}
        selectedConsultora={selectedConsultora}
        onDeleteEntry={(id) => void onDeleteEntry(id)}
        showDeleteControls={true}
        isDayLocked={dateLock.locked}
      />

      {pendingDuplicate && (
        <DuplicateAlertModal
          candidate={pendingDuplicate.payload}
          matches={pendingDuplicate.matches}
          isSubmitting={isQuickSubmitting}
          onCancel={() => setPendingDuplicate(null)}
          onConfirm={() => void commitQuickEntry(pendingDuplicate.payload)}
        />
      )}
    </div>
  );
};
