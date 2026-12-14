import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CloudOff,
  Lock,
  RefreshCw,
  ShieldCheck,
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
import { SheetsSetupCard } from './components/SheetsSetupCard';
import { ConsultoraView } from './components/ConsultoraView';
import { GestorView } from './components/GestorView';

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

function getTodayISO(): string {
  const now = new Date();
  const offsetMs = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - offsetMs).toISOString().slice(0, 10);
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

export function App() {
  const isJoseOnly = useMemo(() => detectJoseOnlyMode(), []);
  const deviceId = useMemo(() => getOrCreateDeviceId(), []);

  const [scriptUrl, setScriptUrl] = useState<string>(() =>
    initializeAppsScriptUrlFromQuery()
  );
  const [localMode, setLocalMode] = useState<boolean>(() =>
    loadLocalModeEnabled()
  );

  // APK / Link da Jôse = consultora | PC / Notebook = gestao
  const activeProfile: UserProfileRole = isJoseOnly ? 'consultora' : 'gestao';

  const [mgmtToken, setMgmtToken] = useState<string | null>(() =>
    isJoseOnly ? null : loadStoredManagementToken()
  );

  const [entries, setEntries] = useState<RouteEntry[]>(
    () => loadCachedSnapshot().entries
  );
  const [routeClients, setRouteClients] = useState<RouteClientItem[]>(
    () => loadCachedSnapshot().routeClients
  );
  const [closedDays, setClosedDays] = useState<ClosedDayInfo[]>(
    () => loadCachedSnapshot().closedDays
  );
  const [pendingOps, setPendingOps] = useState<PendingOperation[]>(() =>
    loadPendingOps()
  );

  const [pinClaimed, setPinClaimed] = useState<boolean>(() => {
    const cached = loadCachedSnapshot();
    if (typeof cached.pinClaimed === 'boolean') return cached.pinClaimed;
    return getLocalOnlyPinClaimed();
  });

  // PIN unlock state
  const [pinInput, setPinInput] = useState<string>('');
  const [pinConfirmInput, setPinConfirmInput] = useState<string>('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [pinSubmitting, setPinSubmitting] = useState<boolean>(false);

  // Sync status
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

  // Verifica status do PIN no servidor ao abrir no PC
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
      .catch(() => {
        // Ignora erro silencioso de ping
      });
  }, [isJoseOnly, isConnectedMode, scriptUrl, isOnline]);

  // Persist snapshot cache
  useEffect(() => {
    saveCachedSnapshot({
      entries,
      routeClients,
      closedDays,
      pinClaimed,
    });
  }, [entries, routeClients, closedDays, pinClaimed]);

  // Persist pending offline ops
  useEffect(() => {
    savePendingOps(pendingOps);
  }, [pendingOps]);

  const clearManagementSession = useCallback(() => {
    setMgmtToken(null);
    try {
      sessionStorage.removeItem(MANAGEMENT_TOKEN_KEY);
      sessionStorage.removeItem(MANAGEMENT_EXPIRES_KEY);
    } catch {
      // Ignore
    }
  }, []);

  const persistManagementSession = useCallback(
    (token: string, expiresInMs?: number) => {
      setMgmtToken(token);
      try {
        sessionStorage.setItem(MANAGEMENT_TOKEN_KEY, token);
        const expiry = Date.now() + (expiresInMs || 8 * 60 * 60 * 1000);
        sessionStorage.setItem(MANAGEMENT_EXPIRES_KEY, String(expiry));
      } catch {
        // Ignore
      }
    },
    []
  );

  // Sincronização completa: envia pendentes e puxa dados atuais da planilha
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

        // O Code.gs espera role: 'jose' para consultora e 'gestao' para gestão
        const backendRole = activeProfile === 'consultora' ? 'jose' : 'gestao';
        const snapshot = await syncWithAppsScript(
          scriptUrl,
          backendRole as UserProfileRole,
          deviceId,
          mgmtToken
        );

        setEntries(snapshot.entries || []);
        setRouteClients(snapshot.routeClients || []);
        // Normaliza closedDays caso o backend retorne { dataRota } em vez de { data }
        const normalizedClosedDays: ClosedDayInfo[] = (
          snapshot.closedDays || []
        ).map((item: any) => ({
          data: item.data || item.dataRota || '',
          fechadoPor: item.fechadoPor || 'Gestão',
          fechadoEm: item.fechadoEm || '',
          observacao: item.observacao || '',
        }));
        setClosedDays(normalizedClosedDays);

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

  // Sync on login / connection / reconnection
  useEffect(() => {
    if (!isConnectedMode) return;
    if (activeProfile === 'gestao' && !mgmtToken) return;
    void performSync(false);
  }, [isConnectedMode, activeProfile, mgmtToken, isOnline, performSync]);

  // Background polling every 12 seconds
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

  const handleConnectUrl = (url: string) => {
    saveAppsScriptUrl(url);
    setLocalModeEnabled(false);
    setScriptUrl(url);
    setLocalMode(false);
    setSyncError(null);
  };

  const handleEnableLocalMode = () => {
    setLocalModeEnabled(true);
    setLocalMode(true);
  };

  const handleDisconnectUrl = () => {
    saveAppsScriptUrl('');
    setLocalModeEnabled(false);
    setScriptUrl('');
    setLocalMode(false);
    clearManagementSession();
  };

  // Adicionar Lançamento (Garante todas as chaves esperadas pelo Code.gs)
  const handleAddEntry = async (payload: NewRouteEntryPayload) => {
    const newEntry: RouteEntry = {
      ...payload,
      id: generateEntryId(),
      criadoEm: new Date().toISOString(),
    };

    setEntries((prev) => [newEntry, ...prev]);

    if (!isConnectedMode || !scriptUrl) return;

    const entryForSheets = {
      ...newEntry,
      nomeCliente: (newEntry as any).nomeCliente || (newEntry as any).cliente || '',
      codigoCliente: (newEntry as any).codigoCliente || '',
      duplicata: (newEntry as any).duplicata || '',
      pagoPorTerceiro: Boolean((newEntry as any).pagoPorTerceiro),
      nomePagador: (newEntry as any).nomePagador || '',
      tipoRecebimento:
        (newEntry as any).tipoRecebimento || 'Nota já Vendida',
      situacaoTitulo:
        (newEntry as any).situacaoTitulo || 'Quitando Tudo',
    };

    const op: PendingOperation = {
      opId: generateOpId(),
      action: 'addEntry',
      entry: entryForSheets as any,
    };

    if (!isOnline) {
      setPendingOps((prev) => [...prev, op]);
      return;
    }

    try {
      await callAppsScript(scriptUrl, {
        action: 'addEntry',
        role: activeProfile === 'consultora' ? 'jose' : 'gestao',
        deviceId,
        token: activeProfile === 'gestao' ? mgmtToken : undefined,
        entry: entryForSheets,
      });
      setSyncError(null);
      void performSync(true);
    } catch (err) {
      setSyncError(
        err instanceof Error ? err.message : 'Erro ao enviar lançamento para a planilha.'
      );
      setPendingOps((prev) => [...prev, op]);
    }
  };

  // Excluir Lançamento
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
        role: activeProfile === 'consultora' ? 'jose' : 'gestao',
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

  // Salvar Clientes da Rota (Gestão)
  const handleSaveRouteClients = async (updatedClients: RouteClientItem[]) => {
    setRouteClients(updatedClients);
    if (!isConnectedMode || !scriptUrl || !mgmtToken) return;

    try {
      const formattedClients = updatedClients.map((c: any) => ({
        codigoCliente: c.codigoCliente || '',
        nomeCliente: c.nomeCliente || c.cliente || '',
      }));

      await callAppsScript(scriptUrl, {
        action: 'addRouteClients',
        role: 'gestao',
        deviceId,
        token: mgmtToken,
        dataRota: getTodayISO(),
        consultora: 'JÔSE BARBOSA',
        clients: formattedClients,
      });
      setSyncError(null);
      void performSync(true);
    } catch (err) {
      setSyncError(
        err instanceof Error ? err.message : 'Erro ao salvar clientes da rota.'
      );
    }
  };

  // Fechar / Reabrir Dia (Gestão)
  const handleToggleDayClosure = async (
    date: string,
    close: boolean,
    observacao?: string
  ) => {
    if (close) {
      const info: ClosedDayInfo = {
        data: date,
        fechadoPor: 'Gestão',
        fechadoEm: new Date().toISOString(),
        observacao,
      };
      setClosedDays((prev) => [
        ...prev.filter((d) => d.data !== date),
        info,
      ]);
    } else {
      setClosedDays((prev) => prev.filter((d) => d.data !== date));
    }

    if (!isConnectedMode || !scriptUrl || !mgmtToken) return;

    try {
      await callAppsScript(scriptUrl, {
        action: close ? 'closeDay' : 'reopenDay',
        role: 'gestao',
        deviceId,
        token: mgmtToken,
        dataRota: date,
        observacao: observacao || '',
      });
      setSyncError(null);
      void performSync(true);
    } catch (err) {
      setSyncError(
        err instanceof Error ? err.message : 'Erro ao alterar fechamento do dia.'
      );
    }
  };

  // Alterar PIN da Gestão
  const handleChangePin = async (currentPin: string, newPin: string) => {
    if (!isConnectedMode || !scriptUrl || !mgmtToken) {
      const ok = await claimOrVerifyLocalOnlyPin(currentPin);
      if (!ok) throw new Error('PIN atual incorreto.');
      await updateLocalOnlyPin(newPin);
      return;
    }

    await callAppsScript<{
      ok: boolean;
    }>(scriptUrl, {
      action: 'changeGestaoPin',
      role: 'gestao',
      deviceId,
      token: mgmtToken,
      currentPin,
      newPin,
    });
  };

  const todayISO = getTodayISO();
  const isTodayClosed = useMemo(
    () => closedDays.some((d) => d.data === todayISO),
    [closedDays, todayISO]
  );

  if (isSetupRequired) {
    return (
      <SheetsSetupCard
        initialUrl={scriptUrl}
        onConnect={handleConnectUrl}
        onUseLocalMode={handleEnableLocalMode}
      />
    );
  }

  // Tela exclusiva do PC / Notebook: pede o PIN da Gestão diretamente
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
              className="w-full py-3 rounded-xl bg-slate-950 text-white text-sm font-bold hover:bg-slate-800 disabled:opacity-50 transition-colors"
            >
              {pinSubmitting ? 'Validando...' : 'Entrar no Painel Gestão'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col">
      {/* Top Status Bar */}
      <header className="no-print sticky top-0 z-30 bg-slate-900 text-white border-b border-slate-800">
        <div className="max-w-6xl mx-auto px-3 sm:px-6 h-14 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="font-extrabold text-sm sm:text-base tracking-tight truncate">
              Idnari &amp; JMF
            </span>
            <span
              className={`text-[11px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                activeProfile === 'consultora'
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                  : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
              }`}
            >
              {activeProfile === 'consultora' ? 'Jôse Barbosa' : 'Gestão'}
            </span>
          </div>

          <div className="flex items-center gap-2">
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
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 transition-colors"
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
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-amber-300"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Sair / Bloquear</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {syncError && (
        <div className="no-print bg-rose-600 text-white text-xs font-medium px-4 py-2 text-center">
          Aviso de sincronização: {syncError}
        </div>
      )}

      <main className="flex-1">
        {activeProfile === 'consultora' ? (
          <ConsultoraView
            entries={entries}
            routeClients={routeClients}
            isTodayClosed={isTodayClosed}
            pendingCount={pendingOps.length}
            onAddEntry={handleAddEntry}
            onDeleteEntry={handleDeleteEntry}
          />
        ) : (
          <GestorView
            entries={entries}
            routeClients={routeClients}
            closedDays={closedDays}
            scriptUrl={scriptUrl}
            isConnectedMode={isConnectedMode}
            onAddEntry={handleAddEntry}
            onDeleteEntry={handleDeleteEntry}
            onSaveRouteClients={handleSaveRouteClients}
            onToggleDayClosure={handleToggleDayClosure}
            onChangePin={handleChangePin}
            onDisconnectUrl={handleDisconnectUrl}
          />
        )}
      </main>
    </div>
  );
}

export default App;
