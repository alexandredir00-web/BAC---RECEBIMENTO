import React, { useEffect, useMemo, useRef, useState } from 'react';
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
  MessageCircle,
  Archive,
  Search,
  CalendarRange,
  BookmarkCheck,
  X,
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
  SavedReportRecord,
  SETTLEMENT_STATUSES,
  SettlementStatus,
  SimilarEntryMatch,
} from '../types';
import {
  addDaysISO,
  DEFAULT_CONSULTORA_NAME,
  deleteSavedReport,
  findSimilarEntries,
  formatBRL,
  formatDateBR,
  getDateLockStatus,
  getTodayISO,
  loadSavedReports,
  normalizeName,
  resolveClientCodeFromName,
  upsertSavedReport,
} from '../utils/storage';
import { buildShareLinkForConsultora } from '../services/sheetsApi';
import { A4ReportSheet } from './A4ReportSheet';
import { DuplicateAlertModal } from './DuplicateAlertModal';
import { ClientAutocompleteInput } from './ClientAutocompleteInput';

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
  // Report period: defaults to 2-day consolidation (firstDate + selectedDate)
  const [reportMode, setReportMode] = useState<'2days' | '1day'>('2days');
  const [firstDate, setFirstDate] = useState<string>(() =>
    addDaysISO(selectedDate, -1)
  );

  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmReopen, setConfirmReopen] = useState(false);
  const [justRefreshed, setJustRefreshed] = useState(false);
  const [showRosterPanel, setShowRosterPanel] = useState(false);
  const [showPinPanel, setShowPinPanel] = useState(false);
  const [showLinkPanel, setShowLinkPanel] = useState(false);
  const [showReportsArchivePanel, setShowReportsArchivePanel] = useState(false);
  const [showEntryFormPanel, setShowEntryFormPanel] = useState(false);

  const [copiedJoseLink, setCopiedJoseLink] = useState(false);
  const [copiedWhatsApp, setCopiedWhatsApp] = useState(false);
  const [bulkClientsText, setBulkClientsText] = useState('');
  const [rosterSearch, setRosterSearch] = useState('');
  const [rosterConsultora, setRosterConsultora] = useState(
    DEFAULT_CONSULTORA_NAME
  );
  const [rosterSavedNotice, setRosterSavedNotice] = useState('');
  const [newPinInput, setNewPinInput] = useState('');
  const [pinNotice, setPinNotice] = useState('');

  // Saved / Completed reports archive
  const [savedReports, setSavedReports] = useState<SavedReportRecord[]>(() =>
    loadSavedReports()
  );
  const [reportSearchQuery, setReportSearchQuery] = useState('');
  const [reportSavedNotice, setReportSavedNotice] = useState('');

  // Auto print prompt when 2 days are completed
  const [dismissedPrintKeys, setDismissedPrintKeys] = useState<string[]>([]);
  const [showAutoPrintModal, setShowAutoPrintModal] = useState(false);

  // Entry form inside GestorView (supports both manual entry & quick client launch with autocomplete)
  const [entryDate, setEntryDate] = useState<string>(selectedDate);
  const [entryConsultora, setEntryConsultora] = useState<string>(
    DEFAULT_CONSULTORA_NAME
  );
  const [entryClientName, setEntryClientName] = useState('');
  const [entryClientCode, setEntryClientCode] = useState('');
  const [entryCodeManual, setEntryCodeManual] = useState(false);
  const [entryDuplicata, setEntryDuplicata] = useState('');
  const [entryOrigin, setEntryOrigin] = useState<ReceiptOrigin | ''>('');
  const [entryStatus, setEntryStatus] = useState<SettlementStatus | ''>('');
  const [entryAvaria, setEntryAvaria] = useState<boolean>(false);
  const [entryThirdParty, setEntryThirdParty] = useState<boolean | null>(null);
  const [entryPayerName, setEntryPayerName] = useState('');
  const [entryPayment, setEntryPayment] = useState<PaymentMethod | ''>('');
  const [entryValor, setEntryValor] = useState('');
  const [entryObs, setEntryObs] = useState('');
  const [entryError, setEntryError] = useState('');
  const [isEntrySubmitting, setIsEntrySubmitting] = useState(false);
  const lastEntrySubmitRef = useRef<number>(0);

  const [pendingDuplicate, setPendingDuplicate] = useState<{
    payload: NewRouteEntryPayload;
    matches: SimilarEntryMatch[];
  } | null>(null);

  useEffect(() => {
    setEntryDate(selectedDate);
  }, [selectedDate]);

  const activeReportDates = useMemo(() => {
    if (reportMode === '1day') {
      return selectedDate ? [selectedDate] : [];
    }
    return Array.from(new Set([firstDate, selectedDate].filter(Boolean))).sort();
  }, [reportMode, firstDate, selectedDate]);

  const dateLock = useMemo(
    () => getDateLockStatus(selectedDate, entries, closedDays),
    [selectedDate, entries, closedDays]
  );

  const entryDateLock = useMemo(
    () => getDateLockStatus(entryDate, entries, closedDays),
    [entryDate, entries, closedDays]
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
    const datesSet = new Set(activeReportDates);
    return entries.filter((entry) => {
      if (datesSet.size > 0 && !datesSet.has(entry.dataRota)) return false;
      if (
        selectedConsultora !== 'Todas' &&
        normalizeName(entry.consultora) !== normalizeName(selectedConsultora)
      ) {
        return false;
      }
      return true;
    });
  }, [entries, activeReportDates, selectedConsultora]);

  // Check if 2 days are completed (both distinct dates in 2-day mode have entries)
  const twoDayProgress = useMemo(() => {
    if (reportMode !== '2days' || activeReportDates.length < 2) {
      return {
        isTwoDayMode: false,
        completedCount: filteredEntries.length > 0 ? 1 : 0,
        isComplete: false,
        pairKey: '',
      };
    }

    const d1 = activeReportDates[0];
    const d2 = activeReportDates[1];
    const hasD1 = filteredEntries.some((e) => e.dataRota === d1);
    const hasD2 = filteredEntries.some((e) => e.dataRota === d2);
    const completedCount = (hasD1 ? 1 : 0) + (hasD2 ? 1 : 0);

    return {
      isTwoDayMode: true,
      completedCount,
      isComplete: hasD1 && hasD2,
      pairKey: `${d1}|${d2}|${normalizeName(selectedConsultora)}`,
    };
  }, [reportMode, activeReportDates, filteredEntries, selectedConsultora]);

  // Automatically prompt to print when 2 days are completed
  useEffect(() => {
    if (
      twoDayProgress.isTwoDayMode &&
      twoDayProgress.isComplete &&
      twoDayProgress.pairKey &&
      !dismissedPrintKeys.includes(twoDayProgress.pairKey)
    ) {
      setShowAutoPrintModal(true);
    } else {
      setShowAutoPrintModal(false);
    }
  }, [twoDayProgress, dismissedPrintKeys]);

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

  // Only show filtered roster clients (avoid rendering 502 items on screen unless searched)
  const visibleRosterClients = useMemo(() => {
    const q = rosterSearch.trim();
    if (q.length >= 2) {
      const qNorm = normalizeName(q);
      const qRaw = q.toLowerCase();
      return filteredRouteClients
        .filter(
          (c) =>
            normalizeName(c.nomeCliente).includes(qNorm) ||
            c.codigoCliente.toLowerCase().includes(qRaw)
        )
        .slice(0, 30);
    }
    return filteredRouteClients.slice(0, 12);
  }, [filteredRouteClients, rosterSearch]);

  const paidNamesSet = useMemo(() => {
    const set = new Set<string>();
    for (const e of filteredEntries) {
      set.add(normalizeName(e.nomeCliente));
    }
    return set;
  }, [filteredEntries]);

  // Build searchable catalog of completed/saved reports + historical route days
  const searchableReports = useMemo(() => {
    const map = new Map<
      string,
      SavedReportRecord & { source: 'saved' | 'history'; clientsText: string }
    >();

    const entriesByDate = new Map<string, RouteEntry[]>();
    for (const e of entries) {
      const list = entriesByDate.get(e.dataRota) || [];
      list.push(e);
      entriesByDate.set(e.dataRota, list);
    }

    for (const r of savedReports) {
      const datesSet = new Set([r.date1, r.date2].filter(Boolean));
      const matchingEntries = entries.filter((e) => datesSet.has(e.dataRota));
      const clientsText = matchingEntries
        .map((e) => `${e.codigoCliente} ${e.nomeCliente} ${e.duplicata}`)
        .join(' ');
      const key = `${r.date1}|${r.date2}|${normalizeName(r.consultora)}`;
      map.set(key, { ...r, source: 'saved', clientsText });
    }

    // Also expose past closed or populated dates as quick-consultable reports
    const allDates = Array.from(
      new Set([
        ...Array.from(entriesByDate.keys()),
        ...closedDays.map((c) => c.dataRota),
      ])
    )
      .filter(Boolean)
      .sort()
      .reverse();

    for (const d of allDates) {
      const list = entriesByDate.get(d) || [];
      const total = list.reduce((acc, item) => acc + item.valor, 0);
      const key = `${d}|${d}|todas`;
      if (!map.has(key)) {
        map.set(key, {
          id: `hist-${d}`,
          date1: d,
          date2: d,
          consultora: 'Todas',
          entryCount: list.length,
          totalAmount: total,
          createdAt: d,
          source: 'history',
          clientsText: list
            .map((e) => `${e.codigoCliente} ${e.nomeCliente} ${e.duplicata}`)
            .join(' '),
        });
      }
    }

    const all = Array.from(map.values()).sort((a, b) =>
      b.date2.localeCompare(a.date2)
    );

    const q = reportSearchQuery.trim();
    if (!q) return all;
    const qNorm = normalizeName(q);
    return all.filter((item) => {
      const haystack = normalizeName(
        `${formatDateBR(item.date1)} ${formatDateBR(item.date2)} ${item.date1} ${item.date2} ${item.consultora} ${item.clientsText}`
      );
      return haystack.includes(qNorm);
    });
  }, [savedReports, entries, closedDays, reportSearchQuery]);

  const whatsappText = useMemo(() => {
    const isPreview =
      reportMode === '2days' && !twoDayProgress.isComplete;
    const headerTitle = isPreview
      ? '*IDNARI & JMF COSMÉTICOS — RELATÓRIO PRÉVIO (PARCIAL)*'
      : reportMode === '2days'
        ? '*IDNARI & JMF COSMÉTICOS — FECHAMENTO 2 DIAS*'
        : '*IDNARI & JMF COSMÉTICOS — PRESTAÇÃO DE CONTAS*';

    const periodText = activeReportDates.map(formatDateBR).join(' e ');
    let dinheiro = 0;
    let pix = 0;
    let cartao = 0;
    let avariaCount = 0;

    for (const e of filteredEntries) {
      if (e.formaPagamento === 'Dinheiro') dinheiro += e.valor;
      else if (e.formaPagamento === 'PIX') pix += e.valor;
      else cartao += e.valor;
      if (e.avaria) avariaCount += 1;
    }
    const total = dinheiro + pix + cartao;

    const lines = [
      headerTitle,
      `Período: ${periodText}`,
      `Consultora: ${selectedConsultora}`,
      isPreview
        ? `Status: Prévio (${twoDayProgress.completedCount}/2 dias lançados)`
        : `Lançamentos: ${filteredEntries.length}`,
      '',
      `*Totais até o momento:*`,
      `• Dinheiro: ${formatBRL(dinheiro)}`,
      `• PIX: ${formatBRL(pix)}`,
      `• Cartão: ${formatBRL(cartao)}`,
      `*TOTAL: ${formatBRL(total)}*`,
      ...(avariaCount > 0
        ? [`• Avarias (não faturadas): ${avariaCount}`]
        : []),
      '',
      `*Clientes (${filteredEntries.length}):*`,
      ...filteredEntries.slice(0, 30).map((e) => {
        const avTag = e.avaria ? ' [AVARIA]' : '';
        const dupTag = e.duplicata ? ` Dup.${e.duplicata}` : '';
        return `- ${formatDateBR(e.dataRota).slice(0, 5)} | [${e.codigoCliente || '—'}] ${e.nomeCliente}${dupTag} — ${e.formaPagamento}: ${formatBRL(e.valor)}${avTag}`;
      }),
      ...(filteredEntries.length > 30
        ? [`... +${filteredEntries.length - 30} lançamentos no relatório A4`]
        : []),
    ];

    return lines.join('\n');
  }, [
    reportMode,
    twoDayProgress,
    activeReportDates,
    filteredEntries,
    selectedConsultora,
  ]);

  const whatsappHref = useMemo(
    () => `https://wa.me/?text=${encodeURIComponent(whatsappText)}`,
    [whatsappText]
  );

  const saveCurrentReportSnapshot = (markPrinted: boolean) => {
    if (activeReportDates.length === 0) return;
    const d1 = activeReportDates[0];
    const d2 = activeReportDates[activeReportDates.length - 1];
    const totalAmount = filteredEntries.reduce((acc, e) => acc + e.valor, 0);
    const nowIso = new Date().toISOString();
    const record: SavedReportRecord = {
      id: `rep-${d1}-${d2}-${Date.now()}`,
      date1: d1,
      date2: d2,
      consultora: selectedConsultora,
      entryCount: filteredEntries.length,
      totalAmount,
      createdAt: nowIso,
      printedAt: markPrinted ? nowIso : undefined,
    };
    setSavedReports(upsertSavedReport(record));
    setReportSavedNotice(
      markPrinted
        ? 'Relatório salvo no histórico de Relatórios Feitos!'
        : 'Relatório guardado na consulta de Relatórios Feitos.'
    );
    window.setTimeout(() => setReportSavedNotice(''), 3000);
  };

  const handleRefreshClick = () => {
    onRefresh();
    setJustRefreshed(true);
    window.setTimeout(() => setJustRefreshed(false), 1800);
  };

  const handlePrint = () => {
    saveCurrentReportSnapshot(true);
    if (twoDayProgress.pairKey) {
      setDismissedPrintKeys((prev) =>
        prev.includes(twoDayProgress.pairKey)
          ? prev
          : [...prev, twoDayProgress.pairKey]
      );
    }
    setShowAutoPrintModal(false);
    window.print();
  };

  const handleCloseDayAndArchive = async () => {
    saveCurrentReportSnapshot(false);
    await onCloseDay(selectedDate);
  };

  const handleLoadArchivedReport = (
    rep: SavedReportRecord,
    triggerPrint = false
  ) => {
    if (rep.date1 !== rep.date2) {
      setReportMode('2days');
      setFirstDate(rep.date1);
      onChangeDate(rep.date2);
    } else {
      setReportMode('1day');
      onChangeDate(rep.date1);
    }
    onChangeConsultora(rep.consultora || 'Todas');
    setShowReportsArchivePanel(false);
    if (triggerPrint) {
      window.setTimeout(() => {
        window.print();
      }, 250);
    }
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
      'AVARIA (NÃO FATURADO)',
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
      e.avaria ? 'Sim' : 'Não',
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
    a.download = `prestacao-contas-${activeReportDates.join('_a_') || 'rota'}.csv`;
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
    setPinNotice('Novo PIN da Gestão salvo!');
    window.setTimeout(() => setPinNotice(''), 3000);
  };

  const openEntryFormWithClient = (client?: {
    codigoCliente: string;
    nomeCliente: string;
    consultora?: string;
  }) => {
    setShowEntryFormPanel(true);
    setEntryDate(selectedDate);
    setEntryConsultora(
      client?.consultora ||
        (selectedConsultora !== 'Todas'
          ? selectedConsultora
          : DEFAULT_CONSULTORA_NAME)
    );
    setEntryClientName(client?.nomeCliente || '');
    setEntryClientCode(client?.codigoCliente || '');
    setEntryCodeManual(Boolean(client?.codigoCliente));
    setEntryDuplicata('');
    setEntryOrigin('');
    setEntryStatus('');
    setEntryAvaria(false);
    setEntryThirdParty(null);
    setEntryPayerName('');
    setEntryPayment('');
    setEntryValor('');
    setEntryObs('');
    setEntryError('');
  };

  const handleEntryClientNameChange = (value: string) => {
    setEntryClientName(value);
    if (!value.trim()) {
      if (!entryCodeManual) setEntryClientCode('');
      return;
    }
    if (!entryCodeManual) {
      const resolved = resolveClientCodeFromName(value, routeClients, entries);
      setEntryClientCode(resolved.code);
    }
  };

  const handleSelectEntryAutocomplete = (selected: {
    codigoCliente: string;
    nomeCliente: string;
  }) => {
    setEntryClientName(selected.nomeCliente);
    setEntryCodeManual(false);
    if (selected.codigoCliente.trim()) {
      setEntryClientCode(selected.codigoCliente.trim());
    } else {
      const resolved = resolveClientCodeFromName(
        selected.nomeCliente,
        routeClients,
        entries
      );
      setEntryClientCode(resolved.code);
    }
  };

  const commitEntryForm = async (payload: NewRouteEntryPayload) => {
    const now = Date.now();
    if (isEntrySubmitting || now - lastEntrySubmitRef.current < 1200) return;

    lastEntrySubmitRef.current = now;
    setIsEntrySubmitting(true);
    try {
      await onAddEntry(payload);
      setShowEntryFormPanel(false);
      setPendingDuplicate(null);
    } finally {
      setIsEntrySubmitting(false);
    }
  };

  const handleSubmitEntryForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (entryDateLock.locked || isEntrySubmitting) return;
    setEntryError('');

    const parsedValor = Number(
      entryValor.trim().replace(/\./g, '').replace(',', '.')
    );
    if (!entryClientName.trim()) {
      setEntryError('Informe o nome do Cliente Titular.');
      return;
    }
    if (!entryOrigin) {
      setEntryError(
        'Selecione Nota já Vendida (Já Faturada) ou Venda Feita no Dia.'
      );
      return;
    }
    if (
      entryOrigin === 'Nota já Vendida' &&
      !entryAvaria &&
      !entryDuplicata.trim()
    ) {
      setEntryError(
        'Informe a Duplicata (obrigatório para Nota já Vendida / Já Faturada).'
      );
      return;
    }
    if (!entryStatus) {
      setEntryError('Selecione Quitando Tudo ou Haver.');
      return;
    }
    if (entryThirdParty === null) {
      setEntryError('Informe se foi pago em nome de outra pessoa.');
      return;
    }
    if (entryThirdParty && !entryPayerName.trim()) {
      setEntryError('Informe o nome de quem pagou (terceiro).');
      return;
    }
    if (!entryPayment) {
      setEntryError('Selecione a forma de pagamento.');
      return;
    }
    if (!Number.isFinite(parsedValor) || parsedValor <= 0) {
      setEntryError('Informe um valor válido.');
      return;
    }

    const finalCode =
      entryClientCode.trim() ||
      resolveClientCodeFromName(entryClientName.trim(), routeClients, entries)
        .code;

    const payload: NewRouteEntryPayload = {
      dataRota: entryDate,
      consultora: (entryConsultora.trim() || DEFAULT_CONSULTORA_NAME).slice(
        0,
        80
      ),
      codigoCliente: finalCode.slice(0, 24),
      duplicata: entryDuplicata.trim().slice(0, 32),
      nomeCliente: entryClientName.trim().slice(0, 120),
      pagoPorTerceiro: entryThirdParty,
      nomePagador: entryThirdParty
        ? entryPayerName.trim().slice(0, 120)
        : '',
      tipoRecebimento: entryOrigin,
      situacaoTitulo: entryStatus,
      avaria: entryAvaria,
      formaPagamento: entryPayment,
      valor: Math.round(parsedValor * 100) / 100,
      observacao: entryObs.trim().slice(0, 300),
    };

    const similarMatches = findSimilarEntries(payload, entries);
    if (similarMatches.length > 0) {
      setPendingDuplicate({ payload, matches: similarMatches });
      return;
    }

    await commitEntryForm(payload);
  };

  const canReopenToday =
    dateLock.locked &&
    dateLock.reason === 'closed' &&
    selectedDate >= getTodayISO();

  return (
    <div className="py-5 px-3 sm:px-6">
      {/* Alerta automático quando os 2 dias estão feitos e completados */}
      {showAutoPrintModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
        >
          <div className="w-full max-w-md rounded-2xl bg-white border-2 border-emerald-600 shadow-2xl overflow-hidden">
            <div className="bg-emerald-700 text-white px-5 py-4 flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <Printer className="w-6 h-6 shrink-0 mt-0.5" />
                <div>
                  <h2 className="text-base font-extrabold uppercase tracking-wide">
                    2 Dias Completos! Pronto para Imprimir
                  </h2>
                  <p className="text-xs text-emerald-100 mt-0.5">
                    Recebimentos de{' '}
                    <strong>
                      {activeReportDates.map(formatDateBR).join(' e ')}
                    </strong>{' '}
                    concluídos.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setDismissedPrintKeys((prev) => [
                    ...prev,
                    twoDayProgress.pairKey,
                  ]);
                  setShowAutoPrintModal(false);
                }}
                aria-label="Fechar aviso"
                className="text-white/80 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-sm text-neutral-700">
              <p>
                Os 2 dias do relatório já possuem lançamentos e estão prontos
                na folha A4 de <strong>página única</strong> ({filteredEntries.length}{' '}
                {filteredEntries.length === 1 ? 'recebimento' : 'recebimentos'}).
              </p>
              <div className="flex flex-col sm:flex-row gap-2.5">
                <button
                  type="button"
                  onClick={handlePrint}
                  className="flex-1 h-11 px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  <span>Imprimir Relatório Agora</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDismissedPrintKeys((prev) => [
                      ...prev,
                      twoDayProgress.pairKey,
                    ]);
                    setShowAutoPrintModal(false);
                  }}
                  className="h-11 px-4 rounded-xl border border-neutral-300 text-neutral-700 text-xs font-semibold hover:bg-neutral-50 cursor-pointer"
                >
                  Imprimir Depois
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Barra de Controles do Gestor (oculta na impressão) */}
      <div className="no-print max-w-[210mm] mx-auto mb-4 bg-white border border-neutral-200 rounded-xl p-4 shadow-sm space-y-3">
        {/* Linha 1: Modo 2 Dias / 1 Dia + Filtros de Data e Consultora */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 flex-1">
            <div>
              <span className="block text-xs font-bold text-neutral-700 mb-1">
                Período do Relatório
              </span>
              <div className="grid grid-cols-2 h-10 rounded-lg border border-neutral-300 bg-stone-50 p-0.5">
                <button
                  type="button"
                  onClick={() => setReportMode('2days')}
                  className={`rounded-md text-xs font-bold transition-colors cursor-pointer inline-flex items-center justify-center gap-1 ${
                    reportMode === '2days'
                      ? 'bg-neutral-950 text-white'
                      : 'text-neutral-600 hover:text-neutral-900'
                  }`}
                >
                  <CalendarRange className="w-3.5 h-3.5" />
                  <span>2 Dias</span>
                </button>
                <button
                  type="button"
                  onClick={() => setReportMode('1day')}
                  className={`rounded-md text-xs font-bold transition-colors cursor-pointer ${
                    reportMode === '1day'
                      ? 'bg-neutral-950 text-white'
                      : 'text-neutral-600 hover:text-neutral-900'
                  }`}
                >
                  1 Dia
                </button>
              </div>
            </div>

            {reportMode === '2days' && (
              <div>
                <label
                  htmlFor="gestor-data-1"
                  className="block text-xs font-bold text-neutral-700 mb-1"
                >
                  1º Dia da Rota
                </label>
                <input
                  id="gestor-data-1"
                  type="date"
                  value={firstDate}
                  onChange={(e) => {
                    setFirstDate(e.target.value);
                    setConfirmReopen(false);
                  }}
                  className="w-full h-10 px-2.5 rounded-lg border border-neutral-300 bg-white text-sm text-neutral-900 font-mono-tabular focus:outline-none focus:ring-2 focus:ring-[#1f4e78]"
                />
              </div>
            )}

            <div>
              <label
                htmlFor="gestor-data-filtro"
                className="block text-xs font-bold text-neutral-700 mb-1"
              >
                {reportMode === '2days' ? '2º Dia da Rota' : 'Data da Rota'}
              </label>
              <input
                id="gestor-data-filtro"
                type="date"
                value={selectedDate}
                onChange={(e) => {
                  onChangeDate(e.target.value);
                  setConfirmReopen(false);
                }}
                className="w-full h-10 px-2.5 rounded-lg border border-neutral-300 bg-white text-sm text-neutral-900 font-mono-tabular focus:outline-none focus:ring-2 focus:ring-[#1f4e78]"
              />
            </div>

            <div className={reportMode === '1day' ? 'sm:col-span-2' : ''}>
              <label
                htmlFor="gestor-consultora-filtro"
                className="block text-xs font-bold text-neutral-700 mb-1"
              >
                Consultora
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
        </div>

        {/* Linha 2: Ações principais */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              showEntryFormPanel
                ? setShowEntryFormPanel(false)
                : openEntryFormWithClient()
            }
            className="h-9 px-3 rounded-lg bg-neutral-950 hover:bg-neutral-800 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 text-[#b58938]" />
            <span>Lançar na Gestão</span>
          </button>

          <button
            type="button"
            onClick={() => setShowRosterPanel((prev) => !prev)}
            className="h-9 px-3 rounded-lg border border-neutral-300 bg-stone-50 hover:bg-stone-100 text-neutral-900 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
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
            onClick={() => setShowReportsArchivePanel((prev) => !prev)}
            className="h-9 px-3 rounded-lg border border-neutral-300 bg-stone-50 hover:bg-stone-100 text-neutral-900 text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Archive className="w-3.5 h-3.5 text-[#1f4e78]" />
            <span>Consultar Relatórios Feitos ({searchableReports.length})</span>
          </button>

          <a
            href={whatsappHref}
            target="_blank"
            rel="noopener noreferrer"
            className={`h-9 px-3 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
              reportMode === '2days' && !twoDayProgress.isComplete
                ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm'
                : 'border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-900'
            }`}
          >
            <MessageCircle className="w-3.5 h-3.5" />
            <span>
              {reportMode === '2days' && !twoDayProgress.isComplete
                ? 'Enviar Prévio (WhatsApp)'
                : 'Enviar WhatsApp'}
            </span>
          </a>

          <button
            type="button"
            onClick={() => {
              void navigator.clipboard.writeText(whatsappText).then(() => {
                setCopiedWhatsApp(true);
                window.setTimeout(() => setCopiedWhatsApp(false), 2200);
              });
            }}
            title="Copiar texto formatado para colar no WhatsApp"
            className="h-9 px-2.5 rounded-lg border border-neutral-300 bg-white hover:bg-neutral-50 text-neutral-700 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
          >
            {copiedWhatsApp ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600" />
                <span>Copiado</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Copiar Texto</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handlePrint}
            className="h-9 px-3.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>Imprimir 1 Página A4</span>
          </button>

          <button
            type="button"
            onClick={() => saveCurrentReportSnapshot(false)}
            title="Guardar este relatório para consultar e imprimir depois"
            className="h-9 px-3 rounded-lg border border-neutral-300 bg-white hover:bg-neutral-50 text-neutral-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <BookmarkCheck className="w-3.5 h-3.5 text-[#1f4e78]" />
            <span>Salvar p/ Depois</span>
          </button>

          <button
            type="button"
            onClick={() => setShowPinPanel((prev) => !prev)}
            className="h-9 px-2.5 rounded-lg border border-neutral-300 bg-stone-50 hover:bg-stone-100 text-neutral-900 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <KeyRound className="w-3.5 h-3.5 text-[#1f4e78]" />
            <span>PIN</span>
          </button>

          <button
            type="button"
            onClick={() => setShowLinkPanel((prev) => !prev)}
            className="h-9 px-2.5 rounded-lg border border-neutral-300 bg-stone-50 hover:bg-stone-100 text-neutral-900 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Link2 className="w-3.5 h-3.5 text-emerald-700" />
            <span>{isLocalOnly ? 'Planilha' : 'Link da Jôse'}</span>
          </button>

          <button
            type="button"
            onClick={handleRefreshClick}
            className="h-9 px-2.5 rounded-lg border border-neutral-300 bg-white hover:bg-neutral-50 text-neutral-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            {justRefreshed ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600" />
                <span>Atualizado</span>
              </>
            ) : (
              <>
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Atualizar</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleExportCSV}
            title="Baixar planilha CSV compatível com Google Planilhas e Excel"
            className="h-9 px-2.5 rounded-lg border border-neutral-300 bg-white hover:bg-neutral-50 text-neutral-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
            <span>CSV</span>
          </button>

          {!dateLock.locked && filteredEntries.length > 0 && (
            <button
              type="button"
              onClick={() => void handleCloseDayAndArchive()}
              className="h-9 px-3 rounded-lg bg-[#1f4e78] hover:bg-[#173c5d] text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Fechar Dia</span>
            </button>
          )}

          {!dateLock.locked &&
            filteredEntries.length > 0 &&
            (!confirmClear ? (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="h-9 px-2.5 rounded-lg text-neutral-500 hover:text-red-700 hover:bg-red-50 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Limpar Dia</span>
              </button>
            ) : (
              <div className="inline-flex items-center gap-1.5 bg-red-50 border border-red-200 rounded-lg px-2 py-1">
                <button
                  type="button"
                  onClick={() => void handleConfirmClear()}
                  className="h-7 px-2 rounded bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
                >
                  Confirmar
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="h-7 px-2 rounded text-neutral-600 text-xs font-medium cursor-pointer"
                >
                  Cancelar
                </button>
              </div>
            ))}
        </div>

        {/* Banner de progresso dos 2 dias */}
        {reportMode === '2days' && (
          <div
            className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3.5 py-2 rounded-lg border text-xs ${
              twoDayProgress.isComplete
                ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
                : 'bg-amber-50 border-amber-200 text-amber-950'
            }`}
          >
            <span>
              {twoDayProgress.isComplete ? (
                <>
                  <strong>2 Dias Completos:</strong> Os dias{' '}
                  <strong>
                    {activeReportDates.map(formatDateBR).join(' e ')}
                  </strong>{' '}
                  já têm lançamentos e estão prontos para impressão em 1 página.
                </>
              ) : (
                <>
                  <strong>Relatório Prévio ({twoDayProgress.completedCount}/2 dias):</strong>{' '}
                  Enquanto os 2 dias ainda não forem completados, use{' '}
                  <strong>Enviar Prévio (WhatsApp)</strong> para compartilhar a prévia.
                </>
              )}
            </span>
            {twoDayProgress.isComplete && (
              <button
                type="button"
                onClick={handlePrint}
                className="h-8 px-3 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Imprimir Agora</span>
              </button>
            )}
          </div>
        )}

        {reportSavedNotice && (
          <div className="px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold">
            {reportSavedNotice}
          </div>
        )}

        {/* Formulário de Lançamento da Gestão com Autocomplete Dinâmico */}
        {showEntryFormPanel && (
          <form
            onSubmit={(e) => void handleSubmitEntryForm(e)}
            className="p-4 rounded-xl border border-[#1f4e78]/30 bg-blue-50/30 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-extrabold uppercase tracking-wide text-neutral-900">
                Novo Lançamento pela Gestão
              </h3>
              <button
                type="button"
                onClick={() => setShowEntryFormPanel(false)}
                className="text-xs font-semibold text-neutral-500 hover:text-neutral-900 cursor-pointer"
              >
                Fechar
              </button>
            </div>

            {entryDateLock.locked && (
              <p className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                {entryDateLock.message}
              </p>
            )}

            {entryError && (
              <p className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                {entryError}
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[11px] font-bold text-neutral-700 mb-1">
                  Data do Lançamento
                </label>
                <input
                  type="date"
                  value={entryDate}
                  onChange={(e) => setEntryDate(e.target.value)}
                  className="w-full h-10 px-2.5 rounded-lg border border-neutral-300 bg-white text-xs font-mono-tabular"
                />
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="gestor-cliente-nome"
                  className="block text-[11px] font-bold text-neutral-700 mb-1"
                >
                  Cliente Titular (Quem deve dar baixa no título) *
                </label>
                <ClientAutocompleteInput
                  id="gestor-cliente-nome"
                  value={entryClientName}
                  onChange={handleEntryClientNameChange}
                  onSelectClient={handleSelectEntryAutocomplete}
                  routeClients={routeClients}
                  entries={entries}
                  activeDate={entryDate}
                  disabled={entryDateLock.locked || isEntrySubmitting}
                  required
                  placeholder="Digite 2+ letras ou código do cliente..."
                  inputClassName="w-full h-10 pl-3 pr-8 rounded-lg border border-neutral-300 bg-white text-xs text-neutral-900 focus:outline-none focus:ring-2 focus:ring-[#1f4e78]"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div>
                <label className="block text-[11px] font-bold text-neutral-700 mb-1">
                  Código Cliente
                </label>
                <input
                  type="text"
                  value={entryClientCode}
                  onChange={(e) => {
                    setEntryClientCode(e.target.value);
                    setEntryCodeManual(Boolean(e.target.value.trim()));
                  }}
                  placeholder="Auto"
                  className="w-full h-9 px-2.5 rounded-lg border border-neutral-300 bg-white text-xs font-mono-tabular"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-neutral-700 mb-1">
                  Duplicata{' '}
                  {entryOrigin === 'Nota já Vendida' && !entryAvaria ? '*' : ''}
                </label>
                <input
                  type="text"
                  value={entryDuplicata}
                  required={entryOrigin === 'Nota já Vendida' && !entryAvaria}
                  onChange={(e) => setEntryDuplicata(e.target.value)}
                  placeholder={
                    entryOrigin === 'Nota já Vendida' && !entryAvaria
                      ? 'Obrigatória (ex: 01/02)'
                      : 'Opcional'
                  }
                  className="w-full h-9 px-2.5 rounded-lg border border-neutral-300 bg-white text-xs font-mono-tabular"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-neutral-700 mb-1">
                  Consultora
                </label>
                <input
                  type="text"
                  value={entryConsultora}
                  onChange={(e) => setEntryConsultora(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-lg border border-neutral-300 bg-white text-xs"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-neutral-700 mb-1">
                  Valor (R$) *
                </label>
                <input
                  type="text"
                  value={entryValor}
                  onChange={(e) => setEntryValor(e.target.value)}
                  placeholder="Ex: 150,00"
                  className="w-full h-9 px-2.5 rounded-lg border border-neutral-300 bg-white text-xs font-mono-tabular font-bold"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <select
                value={entryOrigin}
                onChange={(e) =>
                  setEntryOrigin(e.target.value as ReceiptOrigin | '')
                }
                className="h-9 px-2 rounded-lg border border-neutral-300 bg-white text-xs"
              >
                <option value="">Tipo Recebimento...</option>
                {RECEIPT_ORIGINS.map((o) => (
                  <option key={o} value={o}>
                    {o === 'Nota já Vendida'
                      ? 'Nota já Vendida (Faturada)'
                      : o}
                  </option>
                ))}
              </select>

              <select
                value={entryStatus}
                onChange={(e) =>
                  setEntryStatus(e.target.value as SettlementStatus | '')
                }
                className="h-9 px-2 rounded-lg border border-neutral-300 bg-white text-xs"
              >
                <option value="">Quitando Tudo / Haver...</option>
                {SETTLEMENT_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>

              <select
                value={entryPayment}
                onChange={(e) =>
                  setEntryPayment(e.target.value as PaymentMethod | '')
                }
                className="h-9 px-2 rounded-lg border border-neutral-300 bg-white text-xs"
              >
                <option value="">Forma Pagamento...</option>
                {PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => setEntryAvaria((prev) => !prev)}
                className={`h-9 px-2.5 rounded-lg border text-xs font-bold cursor-pointer ${
                  entryAvaria
                    ? 'bg-rose-700 border-rose-700 text-white'
                    : 'bg-white border-neutral-300 text-neutral-700'
                }`}
              >
                {entryAvaria ? 'AVARIA (Não faturar)' : 'Avaria: Não'}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <select
                value={
                  entryThirdParty === null
                    ? ''
                    : entryThirdParty
                      ? 'sim'
                      : 'nao'
                }
                onChange={(e) => {
                  if (e.target.value === 'sim') setEntryThirdParty(true);
                  else if (e.target.value === 'nao') {
                    setEntryThirdParty(false);
                    setEntryPayerName('');
                  } else setEntryThirdParty(null);
                }}
                className="h-9 px-2 rounded-lg border border-neutral-300 bg-white text-xs"
              >
                <option value="">Pago por outra pessoa?...</option>
                <option value="nao">Não (própria cliente)</option>
                <option value="sim">Sim (outra pessoa)</option>
              </select>

              {entryThirdParty && (
                <input
                  type="text"
                  value={entryPayerName}
                  onChange={(e) => setEntryPayerName(e.target.value)}
                  placeholder="Nome de quem pagou (obrigatório)"
                  className="h-9 px-2.5 rounded-lg border border-amber-400 bg-white text-xs"
                />
              )}

              <div
                className={`flex gap-2 ${
                  entryThirdParty ? '' : 'sm:col-span-2'
                }`}
              >
                <input
                  type="text"
                  value={entryObs}
                  onChange={(e) => setEntryObs(e.target.value)}
                  placeholder="Observação (opcional)"
                  className="flex-1 h-9 px-2.5 rounded-lg border border-neutral-300 bg-white text-xs"
                />
                <button
                  type="submit"
                  disabled={entryDateLock.locked || isEntrySubmitting}
                  className="h-9 px-4 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer shrink-0 disabled:opacity-60"
                >
                  {isEntrySubmitting ? 'Salvando...' : 'Salvar Lançamento'}
                </button>
              </div>
            </div>
          </form>
        )}

        {/* Painel de Consulta de Relatórios Feitos para Imprimir Depois */}
        {showReportsArchivePanel && (
          <div className="pt-3 border-t border-neutral-200 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-extrabold uppercase tracking-wide text-neutral-900">
                  Consultar Relatórios Feitos (Reimprimir Depois)
                </h3>
                <p className="text-xs text-neutral-500">
                  Pesquise por data (ex: 14/12), consultora ou nome do cliente para reabrir e imprimir.
                </p>
              </div>
              <button
                type="button"
                onClick={() => saveCurrentReportSnapshot(false)}
                className="h-8 px-3 rounded-lg bg-neutral-950 text-white text-xs font-semibold cursor-pointer shrink-0"
              >
                + Salvar Relatório Atual
              </button>
            </div>

            <div className="relative">
              <input
                type="text"
                value={reportSearchQuery}
                onChange={(e) => setReportSearchQuery(e.target.value)}
                placeholder="Consultar por data (14/12/2026), consultora ou cliente..."
                className="w-full h-10 pl-3.5 pr-9 rounded-lg border border-neutral-300 bg-white text-xs text-neutral-900 focus:outline-none focus:ring-2 focus:ring-[#1f4e78]"
              />
              <Search className="w-4 h-4 text-neutral-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>

            {searchableReports.length === 0 ? (
              <p className="text-xs text-neutral-500 italic py-2">
                Nenhum relatório encontrado para esta consulta.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-60 overflow-y-auto pr-1">
                {searchableReports.map((rep) => (
                  <div
                    key={rep.id}
                    className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-neutral-200 bg-stone-50 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-neutral-900 truncate">
                        {rep.date1 === rep.date2
                          ? formatDateBR(rep.date1)
                          : `${formatDateBR(rep.date1)} e ${formatDateBR(rep.date2)}`}
                        <span className="ml-1.5 font-normal text-neutral-600">
                          · {rep.consultora}
                        </span>
                      </p>
                      <p className="text-[11px] text-neutral-600 font-mono-tabular">
                        {rep.entryCount}{' '}
                        {rep.entryCount === 1 ? 'lançamento' : 'lançamentos'} ·{' '}
                        <strong>{formatBRL(rep.totalAmount)}</strong>
                        {rep.printedAt ? ' · Impresso' : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleLoadArchivedReport(rep, false)}
                        className="h-7 px-2 rounded border border-neutral-300 bg-white hover:bg-neutral-100 text-[11px] font-semibold cursor-pointer"
                      >
                        Abrir
                      </button>
                      <button
                        type="button"
                        onClick={() => handleLoadArchivedReport(rep, true)}
                        className="h-7 px-2 rounded bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Printer className="w-3 h-3" />
                        <span>Imprimir</span>
                      </button>
                      {rep.source === 'saved' && (
                        <button
                          type="button"
                          onClick={() =>
                            setSavedReports(deleteSavedReport(rep.id))
                          }
                          title="Remover dos salvos"
                          className="w-7 h-7 flex items-center justify-center rounded text-neutral-400 hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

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
                  <h3 className="text-xs font-extrabold uppercase tracking-wide text-neutral-800">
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
              <h3 className="text-xs font-extrabold uppercase tracking-wide text-neutral-800">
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
                  Há recebimento em <strong>dinheiro em espécie</strong> no período. Ao concluir a rota, clique em{' '}
                  <strong>Fechar Dia</strong> e imprima o relatório.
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
                  <h3 className="text-xs font-extrabold uppercase tracking-wide text-neutral-800">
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
              <div className="space-y-2">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <p className="text-xs font-bold text-neutral-700">
                    Clientes na rota ({filteredRouteClients.length}) — pesquise para filtrar:
                  </p>
                  <input
                    type="text"
                    value={rosterSearch}
                    onChange={(e) => setRosterSearch(e.target.value)}
                    placeholder="Filtrar cliente (2+ letras ou código)..."
                    className="h-8 px-3 rounded-lg border border-neutral-300 bg-white text-xs text-neutral-900 sm:w-64"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-52 overflow-y-auto pr-1">
                  {visibleRosterClients.map((client) => {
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
                              onClick={() => openEntryFormWithClient(client)}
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
                {rosterSearch.trim().length < 2 &&
                  filteredRouteClients.length > 12 && (
                    <p className="text-[11px] text-neutral-500">
                      Mostrando 12 de {filteredRouteClients.length} clientes. Digite 2+ caracteres acima para localizar qualquer cliente.
                    </p>
                  )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Área de Impressão A4 (Sempre em 1 única página) */}
      <A4ReportSheet
        entries={filteredEntries}
        selectedDate={selectedDate}
        reportDates={activeReportDates}
        selectedConsultora={selectedConsultora}
        onDeleteEntry={(id) => void onDeleteEntry(id)}
        showDeleteControls={true}
        isDayLocked={dateLock.locked}
      />

      {pendingDuplicate && (
        <DuplicateAlertModal
          candidate={pendingDuplicate.payload}
          matches={pendingDuplicate.matches}
          isSubmitting={isEntrySubmitting}
          onCancel={() => setPendingDuplicate(null)}
          onConfirm={() => void commitEntryForm(pendingDuplicate.payload)}
        />
      )}
    </div>
  );
};
