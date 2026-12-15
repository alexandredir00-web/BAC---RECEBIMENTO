import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CloudOff,
  Lock,
  RefreshCw,
  ShieldCheck,
  User,
  WifiOff,
} from 'lucide-react';
import {
  ClosedDayInfo,
  NewRouteEntryPayload,
  RouteClientItem,
  RouteEntry,
  UserProfileRole,
} from './types';
import {
  callAppsScript,
  claimOrVerifyLocalOnlyPin,
  getLocalOnlyPinClaimed,
  getOrCreateDeviceId,
  initializeAppsScriptUrlFromQuery,
  loadCachedSnapshot,
  loadLocalModeEnabled,
  loadPendingOps,
  PendingOperation,
  saveAppsScriptUrl,
  saveCachedSnapshot,
  savePendingOps,
  setLocalModeEnabled,
  syncWithAppsScript,
  updateLocalOnlyPin,
} from './services/sheetsApi';
import {
  DEFAULT_CONSULTORA_NAME,
  getTodayISO,
  loadSavedConsultora,
  loadSavedProfileRole,
  saveConsultoraName,
  saveProfileRole,
} from './utils/storage';
import { SheetsSetupCard } from './components/SheetsSetupCard';
import { ConsultoraView } from './components/ConsultoraView';
import { GestorView } from './components/GestorView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';

const JOSE_LOCK_STORAGE_KEY = 'idnari_jmf_jose_only_mode_v1';
const MANAGEMENT_TOKEN_KEY = 'idnari_jmf_mgmt_token_v1';
const MANAGEMENT_EXPIRES_KEY = 'idnari_jmf_mgmt_expires_v1';

function detectJoseOnlyMode(): boolean {
  try {
    const params = new URLSearchParams(window.location.search);
    const appParam = (params.get('app') || '').toLowerCase();
    if (appParam === 'jose' || appParam === 'consultora') {
      localStorage.setItem(JOSE_LOCK_STORAGE_KEY, 'true');
      return true;
    }
    if (appParam === 'gestao' || appParam === 'admin') {
      localStorage.removeItem(JOSE_LOCK_STORAGE_KEY);
      return false;
    }
    return localStorage.getItem(JOSE_LOCK_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

function generateEntryId(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return `ent-${crypto.randomUUID()}`;
  }
  return `ent-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function generateOpId(): string {
  return `op-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function loadStoredManagementToken(): string | null {
  try {
    const token = sessionStorage.getItem(MANAGEMENT_TOKEN_KEY);
    const expiresRaw = sessionStorage.getItem(MANAGEMENT_EXPIRES_KEY);
    if (!token) return null;
    if (expiresRaw) {
      const expiresAt = Number(expiresRaw);
      if (!Number.isNaN(expiresAt) && Date.now() > expiresAt) {
        sessionStorage.removeItem(MANAGEMENT_TOKEN_KEY);
        sessionStorage.removeItem(MANAGEMENT_EXPIRES_KEY);
        return null;
      }
    }
    return token;
  } catch {
    return null;
  }
}

function sanitizeEntry(raw: Partial<RouteEntry>, idx: number): RouteEntry {
  const legacyRaw = raw as Partial<RouteEntry> & {
    data?: string;
    cliente?: string;
    observacoes?: string;
  };
  const rawObs = String(raw?.observacao ?? legacyRaw?.observacoes ?? '');
  const hasAvariaTag = /^\[AVARIA\]\s*/i.test(rawObs);
  const isAvaria = Boolean(raw?.avaria) || hasAvariaTag;
  const cleanObs = hasAvariaTag ? rawObs.replace(/^\[AVARIA\]\s*/i, '') : rawObs;

  return {
    id: String(raw?.id || `ent-${idx}`),
    dataRota: String(raw?.dataRota || legacyRaw?.data || getTodayISO()),
    consultora: String(raw?.consultora || DEFAULT_CONSULTORA_NAME),
    codigoCliente: String(raw?.codigoCliente || ''),
    duplicata: String(raw?.duplicata || ''),
    nomeCliente: String(
      raw?.nomeCliente || legacyRaw?.cliente || 'Cliente não informado'
    ),
    pagoPorTerceiro: Boolean(raw?.pagoPorTerceiro),
    nomePagador: String(raw?.nomePagador || ''),
    tipoRecebimento:
      raw?.tipoRecebimento === 'Venda Feita no Dia'
        ? 'Venda Feita no Dia'
        : 'Nota já Vendida',
    situacaoTitulo:
      raw?.situacaoTitulo === 'Haver' ? 'Haver' : 'Quitando Tudo',
    avaria: isAvaria,
    formaPagamento: (raw?.formaPagamento ||
      'Dinheiro') as RouteEntry['formaPagamento'],
    valor: Number(raw?.valor) || 0,
    observacao: cleanObs,
    createdByUid: raw?.createdByUid ? String(raw.createdByUid) : undefined,
    criadoEm: String(raw?.criadoEm || new Date().toISOString()),
    hasPendingWrites: Boolean(raw?.hasPendingWrites),
  };
}

function sanitizeClient(
  raw: Partial<RouteClientItem>,
  idx: number
): RouteClientItem {
  const legacyRaw = raw as Partial<RouteClientItem> & { cliente?: string };
  return {
    id: String(raw?.id || `cli-${idx}`),
    dataRota: String(raw?.dataRota || ''),
    consultora: String(raw?.consultora || DEFAULT_CONSULTORA_NAME),
    codigoCliente: String(raw?.codigoCliente || ''),
    nomeCliente: String(raw?.nomeCliente || legacyRaw?.cliente || ''),
    createdByUid: raw?.createdByUid ? String(raw.createdByUid) : undefined,
  };
}

function sanitizeClosedDay(raw: Partial<ClosedDayInfo>): ClosedDayInfo {
  const legacyRaw = raw as Partial<ClosedDayInfo> & { data?: string };
  return {
    dataRota: String(raw?.dataRota || legacyRaw?.data || ''),
    fechadoEm: String(raw?.fechadoEm || ''),
    closedByUid: raw?.closedByUid ? String(raw.closedByUid) : undefined,
  };
}

export function App() {
  const isJoseOnly = useMemo(() => detectJoseOnlyMode(), []);
  const deviceId = useMemo(() => getOrCreateDeviceId(), []);

  const [scriptUrl, setScriptUrl] = useState<string>(() =>
    initializeAppsScriptUrlFromQuery()
  );
  const [localMode, setLocalMode] = useState<boolean>(() =>
    loadLocalModeEnabled()
  );
  const [showSheetsSetup, setShowSheetsSetup] = useState<boolean>(false);

  const [selectedProfile, setSelectedProfile] = useState<UserProfileRole>(
    () => {
      if (isJoseOnly) return 'jose';
      return loadSavedProfileRole() || 'gestao';
    }
  );
  const activeProfile: UserProfileRole = isJoseOnly ? 'jose' : selectedProfile;

  const [savedConsultora, setSavedConsultora] = useState<string>(() =>
    loadSavedConsultora()
  );
  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayISO());
  const [selectedConsultora, setSelectedConsultora] = useState<string>('Todas');

  const [mgmtToken, setMgmtToken] = useState<string | null>(() =>
    isJoseOnly ? null : loadStoredManagementToken()
  );

  const [entries, setEntries] = useState<RouteEntry[]>(() =>
    (loadCachedSnapshot().entries || []).map(sanitizeEntry)
  );
  const [routeClients, setRouteClients] = useState<RouteClientItem[]>(() =>
    (loadCachedSnapshot().routeClients || []).map(sanitizeClient)
  );
  const [closedDays, setClosedDays] = useState<ClosedDayInfo[]>(() =>
    (loadCachedSnapshot().closedDays || [])
      .map(sanitizeClosedDay)
      .filter((d) => Boolean(d.dataRota))
  );
  const [pendingOps, setPendingOps] = useState<PendingOperation[]>(() =>
    loadPendingOps()
  );

  const [pinClaimed, setPinClaimed] = useState<boolean>(() => {
    const cached = loadCachedSnapshot();
    if (typeof cached.pinClaimed === 'boolean') return cached.pinClaimed;
    return getLocalOnlyPinClaimed();
  });

  const [pinInput, setPinInput] = useState<string>('');
  const [pinConfirmInput, setPinConfirmInput] = useState<string>('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [pinSubmitting, setPinSubmitting] = useState<boolean>(false);

  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);

  const syncingRef = useRef(false);

  const isConnectedMode = Boolean(scriptUrl) && !localMode;
  const isSetupRequired = !scriptUrl && !localMode;

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    if (isJoseOnly || !isConnectedMode || !scriptUrl || !isOnline) return;
    callAppsScript<{ ok: boolean; pinClaimed?: boolean }>(scriptUrl, {
      action: 'ping',
    })
      .then((res) => {
        if (typeof res.pinClaimed === 'boolean') {
          setPinClaimed(res.pinClaimed);
        }
      })
      .catch(() => {});
  }, [isJoseOnly, isConnectedMode, scriptUrl, isOnline]);

  useEffect(() => {
    saveCachedSnapshot({
      entries,
      routeClients,
      closedDays,
      pinClaimed,
    });
  }, [entries, routeClients, closedDays, pinClaimed]);

  useEffect(() => {
    savePendingOps(pendingOps);
  }, [pendingOps]);

  const handleSaveConsultora = useCallback((name: string) => {
    setSavedConsultora(name);
    saveConsultoraName(name);
  }, []);

  const handleSwitchProfile = useCallback(
    (role: UserProfileRole) => {
      if (isJoseOnly) return;
      setSelectedProfile(role);
      saveProfileRole(role);
    },
    [isJoseOnly]
  );

  const clearManagementSession = useCallback(() => {
    setMgmtToken(null);
    try {
      sessionStorage.removeItem(MANAGEMENT_TOKEN_KEY);
      sessionStorage.removeItem(MANAGEMENT_EXPIRES_KEY);
    } catch {}
  }, []);

  const persistManagementSession = useCallback(
    (token: string, expiresInMs?: number) => {
      setMgmtToken(token);
      try {
        sessionStorage.setItem(MANAGEMENT_TOKEN_KEY, token);
        const expiry = Date.now() + (expiresInMs || 8 * 60 * 60 * 1000);
        sessionStorage.setItem(MANAGEMENT_EXPIRES_KEY, String(expiry));
      } catch {}
    },
    []
  );

  const performSync = useCallback(
    async (silent = false) => {
      if (!isConnectedMode || !scriptUrl) return;
      if (activeProfile === 'gestao' && !mgmtToken) return;
      if (!isOnline) return;
      if (syncingRef.current) return;

      syncingRef.current = true;
      if (!silent) setIsSyncing(true);

      try {
        let queue = loadPendingOps();
        while (queue.length > 0) {
          const currentOp = queue[0];
          if (currentOp.action === 'addEntry') {
            await callAppsScript(scriptUrl, {
              action: 'addEntry',
              role: activeProfile,
              deviceId,
              token: activeProfile === 'gestao' ? mgmtToken : undefined,
              entry: currentOp.entry,
            });
          } else if (currentOp.action === 'deleteEntry') {
            await callAppsScript(scriptUrl, {
              action: 'deleteEntry',
              role: activeProfile,
              deviceId,
              token: activeProfile === 'gestao' ? mgmtToken : undefined,
              id: currentOp.id,
            });
          }
          queue = queue.slice(1);
          savePendingOps(queue);
          setPendingOps(queue);
        }

        const snapshot = await syncWithAppsScript(
          scriptUrl,
          activeProfile,
          deviceId,
          mgmtToken
        );

        setEntries((snapshot.entries || []).map(sanitizeEntry));
        setRouteClients((snapshot.routeClients || []).map(sanitizeClient));
        setClosedDays(
          (snapshot.closedDays || [])
            .map(sanitizeClosedDay)
            .filter((d) => Boolean(d.dataRota))
        );
        if (typeof snapshot.pinClaimed === 'boolean') {
          setPinClaimed(snapshot.pinClaimed);
        }
        setSyncError(null);
        setLastSyncAt(
          new Date().toLocaleTimeString('pt-BR', {
            hour: '2-digit',
            minute: '2-digit',
          })
        );
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Erro ao sincronizar planilha.';
        setSyncError(msg);
        if (
          msg.toLowerCase().includes('sessão') ||
          msg.toLowerCase().includes('expirada') ||
          msg.toLowerCase().includes('pin')
        ) {
          clearManagementSession();
        }
      } finally {
        syncingRef.current = false;
        setIsSyncing(false);
      }
    },
    [
      isConnectedMode,
      scriptUrl,
      activeProfile,
      isOnline,
      deviceId,
      mgmtToken,
      clearManagementSession,
    ]
  );

  useEffect(() => {
    if (!isConnectedMode) return;
    if (activeProfile === 'gestao' && !mgmtToken) return;
    void performSync(false);
  }, [isConnectedMode, activeProfile, mgmtToken, isOnline, performSync]);

  useEffect(() => {
    if (!isConnectedMode) return;
    if (activeProfile === 'gestao' && !mgmtToken) return;

    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void performSync(true);
      }
    }, 12000);

    return () => window.clearInterval(timer);
  }, [isConnectedMode, activeProfile, mgmtToken, performSync]);

  const handleSubmitPin = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = pinInput.trim();
    if (!/^\d{4,8}$/.test(cleaned)) {
      setPinError('Digite um PIN numérico de 4 a 8 dígitos.');
      return;
    }

    if (!pinClaimed && cleaned !== pinConfirmInput.trim()) {
      setPinError('Os dois campos do PIN não coincidem.');
      return;
    }

    setPinSubmitting(true);
    setPinError(null);

    try {
      if (isConnectedMode && scriptUrl) {
        const backendAction = pinClaimed ? 'loginGestao' : 'claimGestaoPin';
        const res = await callAppsScript<{
          ok: boolean;
          token: string;
          expiresInMs?: number;
          pinClaimed?: boolean;
          needsClaim?: boolean;
          error?: string;
        }>(scriptUrl, {
          action: backendAction,
          pin: cleaned,
          deviceId,
        });

        if (res.needsClaim) {
          setPinClaimed(false);
          setPinError('Crie primeiro o PIN da Gestão.');
          setPinSubmitting(false);
          return;
        }

        persistManagementSession(res.token, res.expiresInMs);
        setPinClaimed(true);
      } else {
        const valid = await claimOrVerifyLocalOnlyPin(cleaned);
        if (!valid) {
          setPinError('PIN incorreto.');
          setPinSubmitting(false);
          return;
        }
        persistManagementSession('local-mgmt-token');
        setPinClaimed(true);
      }

      setPinInput('');
      setPinConfirmInput('');
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Não foi possível validar o PIN.';
      if (msg.toLowerCase().includes('já foi definido')) {
        setPinClaimed(true);
      }
      setPinError(msg);
    } finally {
      setPinSubmitting(false);
    }
  };

  const handleLockManagement = () => {
    if (isConnectedMode && scriptUrl && mgmtToken) {
      void callAppsScript(scriptUrl, {
        action: 'logoutGestao',
        token: mgmtToken,
      }).catch(() => {});
    }
    clearManagementSession();
  };

  const handleConnectUrl = (url: string, remotePinClaimed: boolean) => {
    saveAppsScriptUrl(url);
    setLocalModeEnabled(false);
    setScriptUrl(url);
    setLocalMode(false);
    setPinClaimed(remotePinClaimed);
    setShowSheetsSetup(false);
    setSyncError(null);
  };

  const handleEnableLocalMode = () => {
    setLocalModeEnabled(true);
    setLocalMode(true);
    setShowSheetsSetup(false);
  };

  const handleAddEntry = async (payload: NewRouteEntryPayload) => {
    const newEntry: RouteEntry = sanitizeEntry(
      {
        ...payload,
        id: generateEntryId(),
        createdByUid: deviceId,
        criadoEm: new Date().toISOString(),
        hasPendingWrites: isConnectedMode && !isOnline,
      },
      0
    );

    setEntries((prev) => [newEntry, ...prev]);

    if (!isConnectedMode || !scriptUrl) return;

    const remoteObs = payload.avaria
      ? payload.observacao
        ? `[AVARIA] ${payload.observacao}`
        : '[AVARIA]'
      : payload.observacao;

    const op: PendingOperation = {
      opId: generateOpId(),
      action: 'addEntry',
      entry: {
        ...payload,
        observacao: remoteObs,
        id: newEntry.id,
        criadoEm: newEntry.criadoEm,
      },
    };

    if (!isOnline) {
      setPendingOps((prev) => [...prev, op]);
      return;
    }

    try {
      await callAppsScript(scriptUrl, {
        action: 'addEntry',
        role: activeProfile,
        deviceId,
        token: activeProfile === 'gestao' ? mgmtToken : undefined,
        entry: op.entry,
      });
      setSyncError(null);
      void performSync(true);
    } catch (err) {
      setSyncError(
        err instanceof Error
          ? err.message
          : 'Erro ao enviar lançamento para a planilha.'
      );
      setEntries((prev) =>
        prev.map((item) =>
          item.id === newEntry.id ? { ...item, hasPendingWrites: true } : item
        )
      );
      setPendingOps((prev) => [...prev, op]);
    }
  };

  const handleDeleteEntry = async (id: string) => {
    setEntries((prev) => prev.filter((item) => item.id !== id));

    if (!isConnectedMode || !scriptUrl) return;

    const op: PendingOperation = {
      opId: generateOpId(),
      action: 'deleteEntry',
      id,
    };

    if (!isOnline) {
      setPendingOps((prev) => [...prev, op]);
      return;
    }

    try {
      await callAppsScript(scriptUrl, {
        action: 'deleteEntry',
        role: activeProfile,
        deviceId,
        token: activeProfile === 'gestao' ? mgmtToken : undefined,
        id,
      });
      void performSync(true);
    } catch (err) {
      setSyncError(
        err instanceof Error ? err.message : 'Erro ao excluir lançamento.'
      );
      setPendingOps((prev) => [...prev, op]);
    }
  };

  const handleAddRouteClients = async (
    clients: Array<{ codigoCliente: string; nomeCliente: string }>,
    dataRota: string,
    consultora: string
  ) => {
    const ts = Date.now();
    const newItems: RouteClientItem[] = clients.map((c, idx) =>
      sanitizeClient(
        {
          id: `cli-${ts}-${idx}`,
          dataRota,
          consultora,
          codigoCliente: c.codigoCliente,
          nomeCliente: c.nomeCliente,
          createdByUid: deviceId,
        },
        idx
      )
    );
    setRouteClients((prev) => [...prev, ...newItems]);

    if (!isConnectedMode || !scriptUrl || !mgmtToken) return;

    try {
      await callAppsScript(scriptUrl, {
        action: 'addRouteClients',
        role: 'gestao',
        deviceId,
        token: mgmtToken,
        dataRota,
        consultora,
        clients,
      });
      setSyncError(null);
      void performSync(true);
    } catch (err) {
      setSyncError(
        err instanceof Error ? err.message : 'Erro ao salvar clientes da rota.'
      );
    }
  };

  const handleDeleteRouteClient = async (id: string) => {
    setRouteClients((prev) => prev.filter((c) => c.id !== id));

    if (!isConnectedMode || !scriptUrl || !mgmtToken) return;

    try {
      await callAppsScript(scriptUrl, {
        action: 'deleteRouteClient',
        role: 'gestao',
        deviceId,
        token: mgmtToken,
        id,
      });
      setSyncError(null);
      void performSync(true);
    } catch (err) {
      setSyncError(
        err instanceof Error ? err.message : 'Erro ao remover cliente da rota.'
      );
    }
  };

  const handleCloseDay = async (dataRota: string) => {
    const info: ClosedDayInfo = {
      dataRota,
      fechadoEm: new Date().toISOString(),
      closedByUid: deviceId,
    };
    setClosedDays((prev) => [
      ...prev.filter((d) => d.dataRota !== dataRota),
      info,
    ]);

    if (!isConnectedMode || !scriptUrl || !mgmtToken) return;

    try {
      await callAppsScript(scriptUrl, {
        action: 'closeDay',
        role: 'gestao',
        deviceId,
        token: mgmtToken,
        dataRota,
      });
      setSyncError(null);
      void performSync(true);
    } catch (err) {
      setSyncError(
        err instanceof Error ? err.message : 'Erro ao fechar o dia.'
      );
    }
  };

  const handleReopenDay = async (dataRota: string) => {
    setClosedDays((prev) => prev.filter((d) => d.dataRota !== dataRota));

    if (!isConnectedMode || !scriptUrl || !mgmtToken) return;

    try {
      await callAppsScript(scriptUrl, {
        action: 'reopenDay',
        role: 'gestao',
        deviceId,
        token: mgmtToken,
        dataRota,
      });
      setSyncError(null);
      void performSync(true);
    } catch (err) {
      setSyncError(
        err instanceof Error ? err.message : 'Erro ao reabrir o dia.'
      );
    }
  };

  const handleUpdateGestaoPin = async (newPin: string) => {
    if (!isConnectedMode || !scriptUrl || !mgmtToken) {
      await updateLocalOnlyPin(newPin);
      return;
    }

    await callAppsScript<{ ok: boolean }>(scriptUrl, {
      action: 'changeGestaoPin',
      role: 'gestao',
      deviceId,
      token: mgmtToken,
      newPin,
    });
  };

  const handleSeedSampleData = async () => {
    const today = getTodayISO();
    const samples: RouteEntry[] = [
      sanitizeEntry(
        {
          id: `seed-${Date.now()}-0`,
          dataRota: today,
          consultora: DEFAULT_CONSULTORA_NAME,
          codigoCliente: '1042',
          duplicata: '01/02',
          nomeCliente: 'Salão Beleza Pura Ltda',
          pagoPorTerceiro: false,
          nomePagador: '',
          tipoRecebimento: 'Nota já Vendida',
          situacaoTitulo: 'Quitando Tudo',
          formaPagamento: 'Dinheiro',
          valor: 245.5,
          observacao: 'Quitação da parcela 01/02 em espécie.',
          createdByUid: deviceId,
          criadoEm: new Date().toISOString(),
        },
        0
      ),
      sanitizeEntry(
        {
          id: `seed-${Date.now()}-1`,
          dataRota: today,
          consultora: DEFAULT_CONSULTORA_NAME,
          codigoCliente: '1089',
          duplicata: '02/03',
          nomeCliente: 'Maria Aparecida Ferreira',
          pagoPorTerceiro: true,
          nomePagador: 'João Carlos Ferreira (Esposo)',
          tipoRecebimento: 'Nota já Vendida',
          situacaoTitulo: 'Haver',
          formaPagamento: 'PIX',
          valor: 180.0,
          observacao:
            'PIX enviado da conta do esposo; abatimento parcial (Haver).',
          createdByUid: deviceId,
          criadoEm: new Date().toISOString(),
        },
        1
      ),
      sanitizeEntry(
        {
          id: `seed-${Date.now()}-2`,
          dataRota: today,
          consultora: DEFAULT_CONSULTORA_NAME,
          codigoCliente: '1124',
          duplicata: '01/01',
          nomeCliente: 'Camila Mendes Studio Hair',
          pagoPorTerceiro: false,
          nomePagador: '',
          tipoRecebimento: 'Venda Feita no Dia',
          situacaoTitulo: 'Quitando Tudo',
          formaPagamento: 'Cartão de Crédito',
          valor: 365.9,
          observacao: '',
          createdByUid: deviceId,
          criadoEm: new Date().toISOString(),
        },
        2
      ),
    ];

    setEntries((prev) => [...samples, ...prev]);

    if (!isConnectedMode || !scriptUrl || !mgmtToken) return;

    try {
      await callAppsScript(scriptUrl, {
        action: 'seedSamples',
        role: 'gestao',
        deviceId,
        token: mgmtToken,
      });
      setSyncError(null);
      void performSync(true);
    } catch (err) {
      setSyncError(
        err instanceof Error
          ? err.message
          : 'Erro ao carregar exemplos na planilha.'
      );
    }
  };

  const handleClearDayEntries = async (dataRota: string) => {
    setEntries((prev) => prev.filter((e) => e.dataRota !== dataRota));

    if (!isConnectedMode || !scriptUrl || !mgmtToken) return;

    try {
      await callAppsScript(scriptUrl, {
        action: 'clearDayEntries',
        role: 'gestao',
        deviceId,
        token: mgmtToken,
        dataRota,
      });
      setSyncError(null);
      void performSync(true);
    } catch (err) {
      setSyncError(
        err instanceof Error
          ? err.message
          : 'Erro ao limpar lançamentos do dia.'
      );
    }
  };

  const pendingEntryIds = useMemo(() => {
    const ids = new Set<string>();
    for (const op of pendingOps) {
      if (op.action === 'addEntry') {
        ids.add(op.entry.id);
      }
    }
    return ids;
  }, [pendingOps]);

  const displayEntries = useMemo(
    () =>
      entries.map((e) =>
        pendingEntryIds.has(e.id) ? { ...e, hasPendingWrites: true } : e
      ),
    [entries, pendingEntryIds]
  );

  if (isSetupRequired || showSheetsSetup) {
    return (
      <SheetsSetupCard
        initialUrl={scriptUrl}
        onConnectUrl={handleConnectUrl}
        onUseLocalMode={handleEnableLocalMode}
        onCancel={
          showSheetsSetup ? () => setShowSheetsSetup(false) : undefined
        }
      />
    );
  }

  if (activeProfile === 'gestao' && !mgmtToken) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl max-w-sm w-full overflow-hidden shadow-xl border border-slate-200">
          <div className="bg-slate-950 p-5 border-b-2 border-amber-500">
            <div className="flex items-center justify-between text-[11px] font-bold tracking-wider uppercase text-amber-400 mb-3">
              <span>Idnari Cosméticos</span>
              <span>JMF Cosméticos</span>
            </div>
            <div className="flex items-center gap-2.5 text-white">
              <ShieldCheck className="w-5 h-5 text-amber-400 shrink-0" />
              <h1 className="text-lg font-extrabold">
                {pinClaimed ? 'Acesso da Gestão' : 'Criar PIN da Gestão'}
              </h1>
            </div>
            <p className="text-xs text-slate-300 mt-1">
              {pinClaimed
                ? 'Digite o PIN numérico do escritório para abrir o painel.'
                : 'Defina um PIN de 4 a 8 números para proteger o painel da Gestão.'}
            </p>
          </div>

          <form onSubmit={handleSubmitPin} className="p-5 space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                {pinClaimed ? 'PIN de Acesso' : 'Novo PIN (4 a 8 números)'}
              </label>
              <input
                type="password"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={8}
                autoFocus
                value={pinInput}
                onChange={(e) =>
                  setPinInput(e.target.value.replace(/\D/g, ''))
                }
                placeholder="••••"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-center text-lg font-bold tracking-widest focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>

            {!pinClaimed && (
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Confirmar Novo PIN
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={8}
                  value={pinConfirmInput}
                  onChange={(e) =>
                    setPinConfirmInput(e.target.value.replace(/\D/g, ''))
                  }
                  placeholder="••••"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-center text-lg font-bold tracking-widest focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>
            )}

            {pinError && (
              <p className="text-xs font-semibold text-rose-600 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                {pinError}
              </p>
            )}

            <button
              type="submit"
              disabled={pinSubmitting}
              className="w-full py-3 rounded-xl bg-slate-950 text-white text-sm font-bold hover:bg-slate-800 disabled:opacity-50 transition-colors cursor-pointer"
            >
              {pinSubmitting ? 'Validando...' : 'Entrar no Painel Gestão'}
            </button>

            {!isJoseOnly && (
              <button
                type="button"
                onClick={() => handleSwitchProfile('jose')}
                className="w-full py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 underline cursor-pointer"
              >
                Abrir modo Consultora (Jôse) sem PIN
              </button>
            )}
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col">
      <header className="no-print sticky top-0 z-30 bg-slate-900 text-white border-b border-slate-800">
        <div className="max-w-6xl mx-auto px-3 sm:px-6 h-14 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="font-extrabold text-sm sm:text-base tracking-tight truncate">
              Idnari &amp; JMF
            </span>
            {!isJoseOnly ? (
              <div className="inline-flex items-center rounded-lg bg-slate-800 p-0.5 border border-slate-700">
                <button
                  type="button"
                  onClick={() => handleSwitchProfile('jose')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                    activeProfile === 'jose'
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <User className="w-3.5 h-3.5" />
                  <span>Consultora</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSwitchProfile('gestao')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                    activeProfile === 'gestao'
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Gestão</span>
                </button>
              </div>
            ) : (
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-full shrink-0 bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                Jôse Barbosa
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <PWAInstallButton />

            {isConnectedMode ? (
              <button
                type="button"
                onClick={() => void performSync(false)}
                disabled={isSyncing || !isOnline}
                title={
                  syncError
                    ? `Erro: ${syncError}`
                    : lastSyncAt
                      ? `Sincronizado às ${lastSyncAt}`
                      : 'Sincronizar agora'
                }
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 transition-colors cursor-pointer"
              >
                {!isOnline ? (
                  <>
                    <WifiOff className="w-3.5 h-3.5 text-amber-400" />
                    <span className="hidden sm:inline">Offline</span>
                  </>
                ) : (
                  <>
                    <RefreshCw
                      className={`w-3.5 h-3.5 text-emerald-400 ${
                        isSyncing ? 'animate-spin' : ''
                      }`}
                    />
                    <span className="hidden sm:inline">
                      {pendingOps.length > 0
                        ? `Pendente (${pendingOps.length})`
                        : lastSyncAt || 'Sincronizado'}
                    </span>
                  </>
                )}
              </button>
            ) : (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/20 text-amber-200 text-xs font-semibold">
                <CloudOff className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Local</span>
              </span>
            )}

            {activeProfile === 'gestao' && (
              <button
                type="button"
                onClick={handleLockManagement}
                title="Bloquear painel da Gestão"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-amber-300 cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Bloquear</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <OfflineIndicator pendingCount={pendingOps.length} />

      {syncError && (
        <div className="no-print bg-rose-600 text-white text-xs font-medium px-4 py-2 text-center">
          Aviso de sincronização: {syncError}
        </div>
      )}

      <main className="flex-1">
        {activeProfile === 'jose' ? (
          <ConsultoraView
            entries={displayEntries}
            routeClients={routeClients}
            closedDays={closedDays}
            savedConsultora={savedConsultora}
            currentUserUid={deviceId}
            isAdmin={!isJoseOnly && Boolean(mgmtToken)}
            onSaveConsultora={handleSaveConsultora}
            onAddEntry={handleAddEntry}
            onDeleteEntry={handleDeleteEntry}
          />
        ) : (
          <GestorView
            entries={displayEntries}
            routeClients={routeClients}
            closedDays={closedDays}
            selectedDate={selectedDate}
            onChangeDate={setSelectedDate}
            selectedConsultora={selectedConsultora}
            onChangeConsultora={setSelectedConsultora}
            onRefresh={() => void performSync(false)}
            onDeleteEntry={handleDeleteEntry}
            onAddEntry={handleAddEntry}
            onAddRouteClients={handleAddRouteClients}
            onDeleteRouteClient={handleDeleteRouteClient}
            onCloseDay={handleCloseDay}
            onReopenDay={handleReopenDay}
            onUpdateGestaoPin={handleUpdateGestaoPin}
            onSeedSampleData={handleSeedSampleData}
            onClearDayEntries={handleClearDayEntries}
            scriptUrl={scriptUrl}
            isLocalOnly={!isConnectedMode}
            onOpenSheetsSetup={() => setShowSheetsSetup(true)}
          />
        )}
      </main>
    </div>
  );
}

export default App;
