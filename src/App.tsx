/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Smartphone,
  Laptop,
  UserCheck,
  Shield,
  ArrowLeftRight,
  KeyRound,
  FileSpreadsheet,
} from 'lucide-react';
import {
  AppView,
  ClosedDayInfo,
  NewRouteEntryPayload,
  RouteClientItem,
  RouteEntry,
  UserProfileRole,
} from './types';
import {
  DEFAULT_CONSULTORA_NAME,
  getDateLockStatus,
  getTodayISO,
  loadSavedConsultora,
  loadSavedProfileRole,
  normalizeName,
  saveConsultoraName,
  saveProfileRole,
} from './utils/storage';
import {
  PendingOperation,
  callAppsScript,
  claimOrVerifyLocalOnlyPin,
  getLocalOnlyPinClaimed,
  getOrCreateDeviceId,
  initializeAppsScriptUrlFromQuery,
  loadCachedSnapshot,
  loadLocalModeEnabled,
  loadPendingOps,
  pingAppsScript,
  saveAppsScriptUrl,
  saveCachedSnapshot,
  savePendingOps,
  setLocalModeEnabled,
  syncWithAppsScript,
  updateLocalOnlyPin,
} from './services/sheetsApi';
import { ConsultoraView } from './components/ConsultoraView';
import { GestorView } from './components/GestorView';
import { A4ReportSheet } from './components/A4ReportSheet';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import { SheetsSetupCard } from './components/SheetsSetupCard';

export default function App() {
  const deviceId = useMemo(() => getOrCreateDeviceId(), []);

  const [scriptUrl, setScriptUrl] = useState<string>(() =>
    initializeAppsScriptUrlFromQuery()
  );
  const [isLocalOnly, setIsLocalOnly] = useState<boolean>(() => {
    const url = initializeAppsScriptUrlFromQuery();
    return url ? false : loadLocalModeEnabled();
  });
  const [showSheetsSetup, setShowSheetsSetup] = useState<boolean>(false);

  const [pinClaimed, setPinClaimed] = useState<boolean | null>(() =>
    isLocalOnly ? getLocalOnlyPinClaimed() : null
  );

  const [profileRole, setProfileRole] = useState<UserProfileRole | null>(() =>
    loadSavedProfileRole()
  );
  // Session token lives strictly in React memory (never persisted to localStorage)
  const [gestaoToken, setGestaoToken] = useState<string | null>(null);

  // Gestão PIN form state
  const [showPinForm, setShowPinForm] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinConfirmInput, setPinConfirmInput] = useState('');
  const [pinError, setPinError] = useState('');
  const [isVerifyingPin, setIsVerifyingPin] = useState(false);

  const [activeView, setActiveView] = useState<AppView>('gestor');

  const initialCache = useMemo(() => loadCachedSnapshot(), []);
  const [entries, setEntries] = useState<RouteEntry[]>(initialCache.entries);
  const [routeClients, setRouteClients] = useState<RouteClientItem[]>(
    initialCache.routeClients
  );
  const [closedDays, setClosedDays] = useState<ClosedDayInfo[]>(
    initialCache.closedDays
  );
  const [pendingOps, setPendingOps] = useState<PendingOperation[]>(() =>
    loadPendingOps()
  );

  const [savedConsultora, setSavedConsultora] = useState<string>(() =>
    loadSavedConsultora()
  );
  const [gestorDate, setGestorDate] = useState<string>(() => getTodayISO());
  const [gestorConsultora, setGestorConsultora] = useState<string>('Todas');

  const isSyncingRef = useRef(false);
  const isGestaoVerified = profileRole === 'gestao' && Boolean(gestaoToken);

  // Persist snapshot locally for instant offline startup
  useEffect(() => {
    saveCachedSnapshot({
      entries,
      routeClients,
      closedDays,
      pinClaimed: pinClaimed ?? undefined,
    });
  }, [entries, routeClients, closedDays, pinClaimed]);

  useEffect(() => {
    savePendingOps(pendingOps);
  }, [pendingOps]);

  // Ping Apps Script on startup to verify PIN setup status
  useEffect(() => {
    if (isLocalOnly) {
      setPinClaimed(getLocalOnlyPinClaimed());
      return;
    }
    if (!scriptUrl) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;

    let cancelled = false;
    pingAppsScript(scriptUrl)
      .then((res) => {
        if (!cancelled) {
          setPinClaimed(Boolean(res.pinClaimed));
        }
      })
      .catch(() => {
        // Offline or transient failure: keep cached status
      });

    return () => {
      cancelled = true;
    };
  }, [scriptUrl, isLocalOnly]);

  // Flush pending offline ops and pull latest data from Google Sheets
  const syncNow = useCallback(async () => {
    if (isLocalOnly || !scriptUrl || !profileRole) return;
    if (profileRole === 'gestao' && !gestaoToken) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    if (isSyncingRef.current) return;

    isSyncingRef.current = true;
    try {
      // 1. Flush queued offline mutations in FIFO order
      let currentOps = loadPendingOps();
      const remainingOps: PendingOperation[] = [];
      let failedFlush = false;

      for (const op of currentOps) {
        if (failedFlush) {
          remainingOps.push(op);
          continue;
        }
        try {
          if (op.action === 'addEntry') {
            await callAppsScript(scriptUrl, {
              action: 'addEntry',
              deviceId,
              entry: op.entry,
            });
          } else if (op.action === 'deleteEntry') {
            await callAppsScript(scriptUrl, {
              action: 'deleteEntry',
              deviceId,
              token: gestaoToken || undefined,
              id: op.id,
            });
          }
        } catch {
          failedFlush = true;
          remainingOps.push(op);
        }
      }

      if (remainingOps.length !== currentOps.length) {
        currentOps = remainingOps;
        setPendingOps(remainingOps);
        savePendingOps(remainingOps);
      }

      // 2. Pull fresh state from Google Sheets
      const snap = await syncWithAppsScript(
        scriptUrl,
        profileRole,
        deviceId,
        gestaoToken
      );

      setPinClaimed(Boolean(snap.pinClaimed));

      // Merge any still-pending local additions so UI never loses unsynced work
      const pendingAddMap = new Map<string, RouteEntry>();
      const pendingDeleteIds = new Set<string>();
      for (const op of currentOps) {
        if (op.action === 'addEntry') {
          pendingAddMap.set(op.entry.id, {
            ...op.entry,
            createdByUid: deviceId,
            hasPendingWrites: true,
          });
        } else if (op.action === 'deleteEntry') {
          pendingDeleteIds.add(op.id);
        }
      }

      const mergedEntries: RouteEntry[] = snap.entries
        .filter((e) => !pendingDeleteIds.has(e.id))
        .map((e) => ({ ...e, hasPendingWrites: false }));

      for (const [id, pendingEntry] of pendingAddMap.entries()) {
        if (!mergedEntries.some((e) => e.id === id)) {
          mergedEntries.push(pendingEntry);
        }
      }

      setEntries(mergedEntries);
      setRouteClients(snap.routeClients);
      setClosedDays(snap.closedDays);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('expirada') && profileRole === 'gestao') {
        setGestaoToken(null);
        setShowPinForm(true);
        setPinError('Sessão da Gestão expirada. Digite seu PIN novamente.');
      }
    } finally {
      isSyncingRef.current = false;
    }
  }, [isLocalOnly, scriptUrl, profileRole, gestaoToken, deviceId]);

  // Initial sync + periodic sync + online reconnect listener
  useEffect(() => {
    void syncNow();

    const onOnline = () => {
      void syncNow();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void syncNow();
      }
    };

    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisibility);
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void syncNow();
      }
    }, 30000);

    return () => {
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisibility);
      window.clearInterval(interval);
    };
  }, [syncNow]);

  const handleConnectSheetsUrl = (url: string, remotePinClaimed: boolean) => {
    saveAppsScriptUrl(url);
    setLocalModeEnabled(false);
    setIsLocalOnly(false);
    setScriptUrl(url);
    setPinClaimed(remotePinClaimed);
    setShowSheetsSetup(false);
    setGestaoToken(null);
  };

  const handleUseLocalMode = () => {
    setLocalModeEnabled(true);
    setIsLocalOnly(true);
    setPinClaimed(getLocalOnlyPinClaimed());
    setShowSheetsSetup(false);
  };

  const handleSelectJose = () => {
    setProfileRole('jose');
    saveProfileRole('jose');
    saveConsultoraName(DEFAULT_CONSULTORA_NAME);
    setSavedConsultora(DEFAULT_CONSULTORA_NAME);
    setGestaoToken(null);
    setShowPinForm(false);
    setPinError('');
  };

  const handleUnlockGestao = async (e: React.FormEvent) => {
    e.preventDefault();
    const pin = pinInput.trim();
    if (pin.length < 4 || pin.length > 20) {
      setPinError('O PIN da Gestão deve ter entre 4 e 20 caracteres.');
      return;
    }

    const needsClaim = pinClaimed === false;
    if (needsClaim && pin !== pinConfirmInput.trim()) {
      setPinError('Os dois campos do PIN não conferem.');
      return;
    }

    setPinError('');
    setIsVerifyingPin(true);
    try {
      if (isLocalOnly) {
        const ok = await claimOrVerifyLocalOnlyPin(pin);
        if (!ok) {
          setPinError('PIN da Gestão incorreto.');
          return;
        }
        setPinClaimed(true);
        setGestaoToken('local-session');
        setProfileRole('gestao');
        saveProfileRole('gestao');
        setActiveView('gestor');
        setShowPinForm(false);
        setPinInput('');
        setPinConfirmInput('');
        return;
      }

      const res = await callAppsScript<{
        ok: boolean;
        token: string;
        pinClaimed?: boolean;
        needsClaim?: boolean;
      }>(scriptUrl, {
        action: needsClaim ? 'claimGestaoPin' : 'loginGestao',
        pin,
      });

      setPinClaimed(true);
      setGestaoToken(res.token);
      setProfileRole('gestao');
      saveProfileRole('gestao');
      setActiveView('gestor');
      setShowPinForm(false);
      setPinInput('');
      setPinConfirmInput('');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('Crie primeiro')) {
        setPinClaimed(false);
      }
      setPinError(msg || 'Não foi possível validar o PIN.');
    } finally {
      setIsVerifyingPin(false);
    }
  };

  const handleSwitchProfile = async () => {
    if (!isLocalOnly && scriptUrl && gestaoToken) {
      void callAppsScript(scriptUrl, {
        action: 'logoutGestao',
        token: gestaoToken,
      }).catch(() => {});
    }
    setGestaoToken(null);
    setProfileRole(null);
    saveProfileRole(null);
    setShowPinForm(false);
    setPinInput('');
    setPinConfirmInput('');
    setPinError('');
  };

  const handleSaveConsultora = (name: string) => {
    setSavedConsultora(name);
    saveConsultoraName(name);
  };

  const handleAddEntry = async (newEntry: NewRouteEntryPayload) => {
    const lock = getDateLockStatus(newEntry.dataRota, entries, closedDays);
    if (lock.locked) return;

    const entryId = `entry-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const nowIso = new Date().toISOString();
    const optimistic: RouteEntry = {
      ...newEntry,
      id: entryId,
      createdByUid: deviceId,
      criadoEm: nowIso,
      hasPendingWrites: !isLocalOnly,
    };

    setEntries((prev) => [...prev, optimistic]);

    if (isLocalOnly) return;

    const queueOp: PendingOperation = {
      opId: `op-${Date.now()}`,
      action: 'addEntry',
      entry: {
        ...newEntry,
        id: entryId,
        criadoEm: nowIso,
      },
    };

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setPendingOps((prev) => [...prev, queueOp]);
      return;
    }

    try {
      await callAppsScript(scriptUrl, {
        action: 'addEntry',
        deviceId,
        entry: queueOp.entry,
      });
      setEntries((prev) =>
        prev.map((item) =>
          item.id === entryId ? { ...item, hasPendingWrites: false } : item
        )
      );
    } catch {
      // Queue offline retry without losing data
      setPendingOps((prev) => [...prev, queueOp]);
    }
  };

  const handleDeleteEntry = async (id: string) => {
    const target = entries.find((item) => item.id === id);
    if (target) {
      const lock = getDateLockStatus(target.dataRota, entries, closedDays);
      if (lock.locked) return;
    }

    setEntries((prev) => prev.filter((item) => item.id !== id));

    // If it was never synced yet, just cancel its pending add op
    const wasPendingAdd = pendingOps.some(
      (op) => op.action === 'addEntry' && op.entry.id === id
    );
    if (wasPendingAdd) {
      setPendingOps((prev) =>
        prev.filter((op) => !(op.action === 'addEntry' && op.entry.id === id))
      );
      return;
    }

    if (isLocalOnly) return;

    const deleteOp: PendingOperation = {
      opId: `op-del-${Date.now()}`,
      action: 'deleteEntry',
      id,
    };

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setPendingOps((prev) => [...prev, deleteOp]);
      return;
    }

    try {
      await callAppsScript(scriptUrl, {
        action: 'deleteEntry',
        deviceId,
        token: gestaoToken || undefined,
        id,
      });
    } catch {
      setPendingOps((prev) => [...prev, deleteOp]);
    }
  };

  const handleAddRouteClients = async (
    clients: Array<{ codigoCliente: string; nomeCliente: string }>,
    dataRota: string,
    consultora: string
  ) => {
    if (!isGestaoVerified || clients.length === 0) return;

    if (isLocalOnly) {
      const ts = Date.now();
      const added: RouteClientItem[] = clients.map((c, idx) => ({
        id: `cli-${ts}-${idx}`,
        dataRota,
        consultora,
        codigoCliente: c.codigoCliente,
        nomeCliente: c.nomeCliente,
      }));
      setRouteClients((prev) => [...prev, ...added]);
      return;
    }

    await callAppsScript(scriptUrl, {
      action: 'addRouteClients',
      token: gestaoToken,
      dataRota,
      consultora,
      clients,
    });
    await syncNow();
  };

  const handleDeleteRouteClient = async (id: string) => {
    if (!isGestaoVerified) return;
    setRouteClients((prev) => prev.filter((c) => c.id !== id));
    if (isLocalOnly) return;

    await callAppsScript(scriptUrl, {
      action: 'deleteRouteClient',
      token: gestaoToken,
      id,
    });
  };

  const handleCloseDay = async (dataRota: string) => {
    if (!isGestaoVerified) return;
    setClosedDays((prev) =>
      prev.some((d) => d.dataRota === dataRota)
        ? prev
        : [...prev, { dataRota, fechadoEm: new Date().toISOString() }]
    );
    if (isLocalOnly) return;

    await callAppsScript(scriptUrl, {
      action: 'closeDay',
      token: gestaoToken,
      dataRota,
    });
  };

  const handleReopenDay = async (dataRota: string) => {
    if (!isGestaoVerified) return;
    setClosedDays((prev) => prev.filter((d) => d.dataRota !== dataRota));
    if (isLocalOnly) return;

    await callAppsScript(scriptUrl, {
      action: 'reopenDay',
      token: gestaoToken,
      dataRota,
    });
  };

  const handleUpdateGestaoPin = async (newPin: string) => {
    if (!isGestaoVerified) return;
    if (isLocalOnly) {
      await updateLocalOnlyPin(newPin);
      return;
    }
    await callAppsScript(scriptUrl, {
      action: 'changeGestaoPin',
      token: gestaoToken,
      newPin,
    });
  };

  const handleSeedSampleData = async () => {
    if (!isGestaoVerified) return;
    if (isLocalOnly) {
      const today = getTodayISO();
      const ts = Date.now();
      const samples: RouteEntry[] = [
        {
          id: `seed-${ts}-0`,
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
        {
          id: `seed-${ts}-1`,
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
          observacao: 'PIX enviado da conta do esposo; abatimento parcial (Haver).',
          createdByUid: deviceId,
          criadoEm: new Date().toISOString(),
        },
        {
          id: `seed-${ts}-2`,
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
      ];
      setEntries((prev) => [...prev, ...samples]);
      return;
    }

    await callAppsScript(scriptUrl, {
      action: 'seedSamples',
      token: gestaoToken,
      deviceId,
    });
    await syncNow();
  };

  const handleClearDayEntries = async (dataRota: string) => {
    if (!isGestaoVerified) return;
    setEntries((prev) => prev.filter((e) => e.dataRota !== dataRota));
    if (isLocalOnly) return;

    await callAppsScript(scriptUrl, {
      action: 'clearDayEntries',
      token: gestaoToken,
      dataRota,
    });
    await syncNow();
  };

  const pendingWritesCount = useMemo(() => {
    const pendingEntries = entries.filter((e) => e.hasPendingWrites).length;
    return Math.max(pendingEntries, pendingOps.length);
  }, [entries, pendingOps]);

  const joseVisibleEntries = useMemo(
    () =>
      entries.filter(
        (e) => !e.createdByUid || e.createdByUid === deviceId
      ),
    [entries, deviceId]
  );

  const printFallbackEntries = useMemo(() => {
    return entries.filter((entry) => {
      if (gestorDate && entry.dataRota !== gestorDate) return false;
      if (
        gestorConsultora !== 'Todas' &&
        normalizeName(entry.consultora) !== normalizeName(gestorConsultora)
      ) {
        return false;
      }
      return true;
    });
  }, [entries, gestorDate, gestorConsultora]);

  const printFallbackLocked = useMemo(
    () => getDateLockStatus(gestorDate, entries, closedDays).locked,
    [gestorDate, entries, closedDays]
  );

  // Tela de configuração inicial do Google Planilhas (Apps Script)
  if ((!scriptUrl && !isLocalOnly) || showSheetsSetup) {
    return (
      <SheetsSetupCard
        initialUrl={scriptUrl}
        onConnectUrl={handleConnectSheetsUrl}
        onUseLocalMode={!scriptUrl ? handleUseLocalMode : undefined}
        onCancel={showSheetsSetup ? () => setShowSheetsSetup(false) : undefined}
      />
    );
  }

  // Seleção dos 2 usuários: Jôse Barbosa vs Gestão
  if (!profileRole || (profileRole === 'gestao' && !gestaoToken)) {
    const isFirstPinSetup = pinClaimed === false;

    return (
      <div className="min-h-screen bg-stone-100 flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white rounded-2xl border border-neutral-200 shadow-sm overflow-hidden">
          <div className="bg-neutral-950 text-white px-6 py-6 border-b-2 border-[#b58938]">
            <div className="flex items-baseline justify-between">
              <div className="font-brand-serif">
                <span className="text-2xl font-bold text-[#b58938]">
                  IDNARI
                </span>{' '}
                <span className="text-xs font-semibold tracking-widest uppercase text-neutral-300">
                  COSMÉTICOS
                </span>
              </div>
              <div className="text-right">
                <span className="text-base font-extrabold">JMF</span>{' '}
                <span className="text-xs tracking-wider uppercase text-neutral-400">
                  COSMÉTICOS
                </span>
              </div>
            </div>
            <p className="mt-2 text-xs text-neutral-300">
              Escolha quem está acessando este aparelho
            </p>
          </div>

          <div className="p-6 space-y-3.5">
            {!showPinForm ? (
              <>
                <button
                  type="button"
                  onClick={handleSelectJose}
                  className="w-full p-4 rounded-xl border-2 border-neutral-200 hover:border-[#b58938] bg-white hover:bg-stone-50 text-left transition-colors cursor-pointer flex items-center gap-3.5"
                >
                  <div className="w-11 h-11 rounded-xl bg-neutral-950 text-[#b58938] flex items-center justify-center shrink-0">
                    <UserCheck className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-neutral-950">
                      Jôse Barbosa (Consultora)
                    </p>
                    <p className="text-xs text-neutral-500 mt-0.5">
                      Lançar recebimentos em rota e consultar os lançamentos do dia
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowPinForm(true);
                    setPinError('');
                  }}
                  className="w-full p-4 rounded-xl border-2 border-neutral-200 hover:border-[#1f4e78] bg-white hover:bg-blue-50/30 text-left transition-colors cursor-pointer flex items-center gap-3.5"
                >
                  <div className="w-11 h-11 rounded-xl bg-[#1f4e78] text-white flex items-center justify-center shrink-0">
                    <Shield className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-neutral-950">
                      Gestão (Patrão / Fechamento)
                    </p>
                    <p className="text-xs text-neutral-500 mt-0.5">
                      Relatório A4 completo, clientes da rota, fechamento e impressão
                    </p>
                  </div>
                </button>
              </>
            ) : (
              <form
                onSubmit={(e) => void handleUnlockGestao(e)}
                className="space-y-3.5"
              >
                <div className="flex items-center gap-2 text-sm font-bold text-neutral-900">
                  <KeyRound className="w-4 h-4 text-[#1f4e78]" />
                  <span>
                    {isFirstPinSetup
                      ? 'Primeiro Acesso: Crie o PIN da Gestão'
                      : 'Acesso da Gestão'}
                  </span>
                </div>

                <div>
                  <label
                    htmlFor="gestao-pin-input"
                    className="block text-xs font-semibold text-neutral-600 mb-1"
                  >
                    {isFirstPinSetup
                      ? 'Escolha um PIN pessoal (mín. 4 dígitos)'
                      : 'Digite o PIN da Gestão'}
                  </label>
                  <input
                    id="gestao-pin-input"
                    type="password"
                    autoFocus
                    minLength={4}
                    maxLength={20}
                    value={pinInput}
                    onChange={(e) => setPinInput(e.target.value)}
                    placeholder={
                      isFirstPinSetup ? 'Ex: 2026 ou sua senha' : 'Digite seu PIN'
                    }
                    required
                    className="w-full min-h-[48px] px-3.5 rounded-xl border border-neutral-300 text-base font-mono-tabular focus:outline-none focus:ring-2 focus:ring-[#1f4e78]"
                  />
                </div>

                {isFirstPinSetup && (
                  <div>
                    <label
                      htmlFor="gestao-pin-confirm"
                      className="block text-xs font-semibold text-neutral-600 mb-1"
                    >
                      Confirme o PIN escolhido
                    </label>
                    <input
                      id="gestao-pin-confirm"
                      type="password"
                      minLength={4}
                      maxLength={20}
                      value={pinConfirmInput}
                      onChange={(e) => setPinConfirmInput(e.target.value)}
                      placeholder="Repita o PIN"
                      required
                      className="w-full min-h-[48px] px-3.5 rounded-xl border border-neutral-300 text-base font-mono-tabular focus:outline-none focus:ring-2 focus:ring-[#1f4e78]"
                    />
                  </div>
                )}

                {pinError && (
                  <p className="text-xs font-semibold text-red-700">
                    {pinError}
                  </p>
                )}

                <div className="flex gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setShowPinForm(false);
                      setPinError('');
                      setPinInput('');
                      setPinConfirmInput('');
                    }}
                    className="h-11 px-4 rounded-xl border border-neutral-300 text-neutral-700 text-xs font-semibold cursor-pointer"
                  >
                    Voltar
                  </button>
                  <button
                    type="submit"
                    disabled={isVerifyingPin}
                    className="flex-1 h-11 rounded-xl bg-[#1f4e78] hover:bg-[#173c5d] text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                  >
                    {isVerifyingPin
                      ? 'Validando...'
                      : isFirstPinSetup
                        ? 'Definir PIN e Entrar'
                        : 'Entrar na Gestão'}
                  </button>
                </div>
              </form>
            )}

            <div className="pt-2 flex flex-col items-center gap-2.5">
              <PWAInstallButton />
              <button
                type="button"
                onClick={() => setShowSheetsSetup(true)}
                className="text-xs text-neutral-500 hover:text-neutral-900 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
                <span>
                  {isLocalOnly
                    ? 'Modo Local ativo · Conectar Planilha Google'
                    : 'Planilha Google conectada · Configurar'}
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-stone-100 text-neutral-900">
      {/* Barra superior fixa */}
      <nav
        aria-label="Navegação do sistema"
        className="no-print sticky top-0 z-40 h-14 bg-neutral-950/95 backdrop-blur border-b border-neutral-800 px-3 sm:px-6 flex items-center justify-between gap-2"
      >
        <div className="flex items-center gap-2 text-xs font-semibold tracking-wide text-neutral-300 whitespace-nowrap shrink-0">
          <span className="text-[#b58938] font-brand-serif text-base font-bold">
            IDNARI
          </span>
          <span className="text-neutral-600" aria-hidden="true">
            /
          </span>
          <span className="text-white tracking-wider">JMF</span>
          {!isGestaoVerified && (
            <span className="hidden sm:inline text-neutral-400 font-normal ml-1">
              · Consultora Jôse
            </span>
          )}
        </div>

        {/* Apenas a Gestão pode alternar entre Visão Patrão/Gestor e Visão Consultora */}
        {isGestaoVerified && (
          <div
            role="tablist"
            aria-label="Modo de visualização"
            className="flex items-center gap-1 bg-neutral-900 p-1 rounded-xl border border-neutral-800 overflow-x-auto"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeView === 'gestor'}
              onClick={() => setActiveView('gestor')}
              className={`h-8 px-2.5 sm:px-3.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeView === 'gestor'
                  ? 'bg-white text-neutral-950 shadow-sm'
                  : 'text-neutral-300 hover:text-white'
              }`}
            >
              <Laptop className="w-3.5 h-3.5 shrink-0" />
              <span>Visão Patrão / Gestor (Notebook &amp; Impressão)</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeView === 'consultora'}
              onClick={() => setActiveView('consultora')}
              className={`h-8 px-2.5 sm:px-3.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeView === 'consultora'
                  ? 'bg-white text-neutral-950 shadow-sm'
                  : 'text-neutral-300 hover:text-white'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5 shrink-0" />
              <span>Visão Consultora</span>
            </button>
          </div>
        )}

        <div className="flex items-center gap-2 shrink-0">
          <PWAInstallButton />
          <button
            type="button"
            onClick={() => void handleSwitchProfile()}
            title="Trocar perfil (Jôse / Gestão)"
            className="h-9 px-2.5 rounded-lg border border-neutral-800 text-neutral-300 hover:text-white hover:bg-neutral-800 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Trocar Usuário</span>
          </button>
        </div>
      </nav>

      {/* Indicador de Modo Offline / Sincronização Pendente */}
      <OfflineIndicator pendingCount={pendingWritesCount} />

      {/* Conteúdo Principal */}
      <main>
        {!isGestaoVerified || activeView === 'consultora' ? (
          <>
            <ConsultoraView
              entries={isGestaoVerified ? entries : joseVisibleEntries}
              routeClients={routeClients}
              closedDays={closedDays}
              savedConsultora={savedConsultora}
              currentUserUid={deviceId}
              isAdmin={isGestaoVerified}
              onSaveConsultora={handleSaveConsultora}
              onAddEntry={handleAddEntry}
              onDeleteEntry={handleDeleteEntry}
            />
            {isGestaoVerified && (
              <div className="hidden print-only-container">
                <A4ReportSheet
                  entries={printFallbackEntries}
                  selectedDate={gestorDate}
                  selectedConsultora={gestorConsultora}
                  showDeleteControls={false}
                  isDayLocked={printFallbackLocked}
                />
              </div>
            )}
          </>
        ) : (
          <GestorView
            entries={entries}
            routeClients={routeClients}
            closedDays={closedDays}
            selectedDate={gestorDate}
            onChangeDate={setGestorDate}
            selectedConsultora={gestorConsultora}
            onChangeConsultora={setGestorConsultora}
            onRefresh={() => void syncNow()}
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
            isLocalOnly={isLocalOnly}
            onOpenSheetsSetup={() => setShowSheetsSetup(true)}
          />
        )}
      </main>
    </div>
  );
}
