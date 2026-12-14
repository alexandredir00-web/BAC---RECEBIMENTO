(function () {
  'use strict';

  var DEFAULT_CONSULTORA = 'JÔSE BARBOSA';
  var KEYS = {
    scriptUrl: 'idnari_jmf_apps_script_url_v1',
    localMode: 'idnari_jmf_local_mode_v1',
    deviceId: 'idnari_jmf_device_id_v1',
    snapshot: 'idnari_jmf_snapshot_cache_v1',
    pendingOps: 'idnari_jmf_pending_ops_v1',
    localPin: 'idnari_jmf_local_pin_v1',
    profileRole: 'idnari_jmf_perfil_usuario_v2',
    consultora: 'idnari_jmf_consultora_nome_v2',
  };

  var PAYMENT_METHODS = [
    'Dinheiro',
    'PIX',
    'Cartão de Débito',
    'Cartão de Crédito',
  ];
  var RECEIPT_ORIGINS = ['Nota já Vendida', 'Venda Feita no Dia'];
  var SETTLEMENT_STATUSES = ['Quitando Tudo', 'Haver'];

  // ---------- Safe DOM helper (XSS-safe: strings become text nodes) ----------
  function el(tag, props) {
    var node = document.createElement(tag);
    if (props) {
      Object.keys(props).forEach(function (k) {
        var v = props[k];
        if (v === undefined || v === null) return;
        if (k === 'className') node.className = v;
        else if (k === 'text') node.textContent = String(v);
        else if (k === 'disabled' || k === 'required' || k === 'selected' || k === 'readOnly') {
          node[k] = Boolean(v);
        } else if (k.indexOf('on') === 0 && typeof v === 'function') {
          node.addEventListener(k.slice(2).toLowerCase(), v);
        } else if (k === 'style' && typeof v === 'object') {
          Object.assign(node.style, v);
        } else {
          node.setAttribute(k, String(v));
        }
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      appendChildSafe(node, arguments[i]);
    }
    return node;
  }

  function appendChildSafe(parent, child) {
    if (child === null || child === undefined || child === false) return;
    if (Array.isArray(child)) {
      child.forEach(function (c) {
        appendChildSafe(parent, c);
      });
    } else if (child instanceof Node) {
      parent.appendChild(child);
    } else {
      parent.appendChild(document.createTextNode(String(child)));
    }
  }

  // ---------- Formatters & Helpers ----------
  function getTodayISO() {
    var d = new Date();
    return (
      d.getFullYear() +
      '-' +
      String(d.getMonth() + 1).padStart(2, '0') +
      '-' +
      String(d.getDate()).padStart(2, '0')
    );
  }

  function formatDateBR(iso) {
    if (!iso) return '--/--/----';
    var p = String(iso).split('-');
    return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : iso;
  }

  var brlFmt = new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 2,
  });

  function formatBRL(val) {
    return brlFmt.format(Number.isFinite(val) ? val : 0);
  }

  function normalizeName(str) {
    return String(str || '')
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\s+/g, ' ');
  }

  function parseCurrencyBR(raw) {
    var s = String(raw || '')
      .trim()
      .replace(/\s+/g, '')
      .replace(/^R\$\s*/i, '');
    if (!s) return NaN;
    if (s.indexOf(',') !== -1 && s.indexOf('.') !== -1) {
      return Number(s.replace(/\./g, '').replace(',', '.'));
    }
    if (s.indexOf(',') !== -1) {
      return Number(s.replace(',', '.'));
    }
    return Number(s);
  }

  function isValidAppsScriptUrl(raw) {
    try {
      var u = new URL(String(raw || '').trim());
      return (
        u.protocol === 'https:' &&
        u.hostname === 'script.google.com' &&
        u.pathname.indexOf('/macros/s/') === 0 &&
        u.pathname.slice(-5) === '/exec'
      );
    } catch (_) {
      return false;
    }
  }

  function getOrCreateDeviceId() {
    try {
      var cur = localStorage.getItem(KEYS.deviceId);
      if (cur) return cur;
      var gen =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? 'dev-' + crypto.randomUUID()
          : 'dev-' + Date.now() + '-' + Math.random().toString(36).slice(2, 9);
      localStorage.setItem(KEYS.deviceId, gen);
      return gen;
    } catch (_) {
      return 'dev-' + Date.now();
    }
  }

  function initUrlFromQuery() {
    try {
      var params = new URLSearchParams(window.location.search);
      var api = params.get('api');
      if (api && isValidAppsScriptUrl(api)) {
        var clean = api.trim();
        localStorage.setItem(KEYS.scriptUrl, clean);
        localStorage.removeItem(KEYS.localMode);
        params.delete('api');
        var q = params.toString();
        window.history.replaceState(
          {},
          '',
          window.location.pathname + (q ? '?' + q : '') + window.location.hash
        );
        return clean;
      }
      var stored = localStorage.getItem(KEYS.scriptUrl);
      return stored && isValidAppsScriptUrl(stored) ? stored : '';
    } catch (_) {
      return '';
    }
  }

  function loadJson(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function saveJson(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch (_) {}
  }

  function resolveClientCode(nome, routeClients, entries) {
    var target = normalizeName(nome);
    if (!target) return { code: '', existing: false };
    var i;
    for (i = 0; i < routeClients.length; i++) {
      if (
        normalizeName(routeClients[i].nomeCliente) === target &&
        String(routeClients[i].codigoCliente || '').trim()
      ) {
        return { code: routeClients[i].codigoCliente.trim(), existing: true };
      }
    }
    for (i = 0; i < entries.length; i++) {
      if (
        normalizeName(entries[i].nomeCliente) === target &&
        String(entries[i].codigoCliente || '').trim()
      ) {
        return { code: entries[i].codigoCliente.trim(), existing: true };
      }
    }
    var maxNum = 1000;
    routeClients.concat(entries).forEach(function (item) {
      var n = parseInt(item.codigoCliente, 10);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    });
    return { code: String(maxNum + 1), existing: false };
  }

  function getDateLockStatus(dataRota, entries, closedDays) {
    if (!dataRota) return { locked: false, reason: null, message: '' };
    var isClosed = closedDays.some(function (d) {
      return d.dataRota === dataRota;
    });
    if (isClosed) {
      return {
        locked: true,
        reason: 'closed',
        message:
          'O relatório do dia ' +
          formatDateBR(dataRota) +
          ' já foi fechado e bloqueado. Não é permitido lançar ou alterar dados nesta data.',
      };
    }
    var today = getTodayISO();
    var hasEntries = entries.some(function (e) {
      return e.dataRota === dataRota;
    });
    if (dataRota < today && hasEntries) {
      return {
        locked: true,
        reason: 'past_with_entries',
        message:
          'O dia ' +
          formatDateBR(dataRota) +
          ' já teve lançamentos em data anterior e foi encerrado automaticamente.',
      };
    }
    return { locked: false, reason: null, message: '' };
  }

  function findSimilarEntries(cand, existing) {
    var matches = [];
    var cName = normalizeName(cand.nomeCliente);
    var cCode = String(cand.codigoCliente || '').trim();
    var cDup = normalizeName(cand.duplicata);

    existing.forEach(function (e) {
      if (e.dataRota !== cand.dataRota) return;
      var sameName = cName && normalizeName(e.nomeCliente) === cName;
      var sameCode = cCode && String(e.codigoCliente || '').trim() === cCode;
      var sameClient = sameName || sameCode;
      var sameVal = Math.abs(e.valor - cand.valor) < 0.01;
      var samePay = e.formaPagamento === cand.formaPagamento;
      var sameDup = cDup && normalizeName(e.duplicata) === cDup;

      if (sameClient && sameVal && samePay) {
        matches.push({
          entry: e,
          reason:
            'Cliente, valor e forma de pagamento idênticos aos de um lançamento já feito hoje.',
        });
      } else if (sameClient && sameVal) {
        matches.push({
          entry: e,
          reason: 'Mesma cliente e exatamente o mesmo valor já lançados hoje.',
        });
      } else if (sameClient && sameDup) {
        matches.push({
          entry: e,
          reason: 'Mesma cliente e duplicata (' + e.duplicata + ') já lançadas hoje.',
        });
      } else if (sameClient) {
        matches.push({
          entry: e,
          reason: 'Esta cliente já possui um recebimento lançado nesta data.',
        });
      } else if (
        sameVal &&
        samePay &&
        cand.pagoPorTerceiro &&
        e.pagoPorTerceiro &&
        normalizeName(e.nomePagador) === normalizeName(cand.nomePagador)
      ) {
        matches.push({
          entry: e,
          reason: 'Mesmo valor, pagamento e pagador terceiro já lançados hoje.',
        });
      }
    });
    return matches;
  }

  async function hashLocalPin(pin) {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      var data = new TextEncoder().encode('idnari-jmf-local:' + pin);
      var buf = await crypto.subtle.digest('SHA-256', data);
      return Array.from(new Uint8Array(buf))
        .map(function (b) {
          return b.toString(16).padStart(2, '0');
        })
        .join('');
    }
    return pin;
  }

  async function callAppsScript(url, payload) {
    if (!isValidAppsScriptUrl(url)) {
      throw new Error('URL do Apps Script inválida.');
    }
    var ctrl = new AbortController();
    var t = window.setTimeout(function () {
      ctrl.abort();
    }, 15000);
    try {
      var res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload),
        redirect: 'follow',
        signal: ctrl.signal,
      });
      if (!res.ok) throw new Error('Falha na comunicação (' + res.status + ').');
      var json = await res.json();
      if (json && json.ok === false) {
        throw new Error(json.error || 'Erro retornado pela planilha.');
      }
      return json;
    } finally {
      window.clearTimeout(t);
    }
  }

  // ---------- Application State ----------
  var deviceId = getOrCreateDeviceId();
  var cachedSnap = loadJson(KEYS.snapshot, {
    entries: [],
    routeClients: [],
    closedDays: [],
  });

  var initialUrl = initUrlFromQuery();
  var state = {
    scriptUrl: initialUrl,
    isLocalOnly: initialUrl ? false : localStorage.getItem(KEYS.localMode) === 'true',
    showSetup: false,
    setupUrlInput: initialUrl,
    setupError: '',
    setupTesting: false,

    pinClaimed: null,
    profileRole: (function () {
      var r = localStorage.getItem(KEYS.profileRole);
      return r === 'jose' || r === 'gestao' ? r : null;
    })(),
    gestaoToken: null, // Kept strictly in memory
    showPinForm: false,
    pinInput: '',
    pinConfirm: '',
    pinError: '',
    verifyingPin: false,

    activeView: 'gestor',
    entries: cachedSnap.entries || [],
    routeClients: cachedSnap.routeClients || [],
    closedDays: cachedSnap.closedDays || [],
    pendingOps: loadJson(KEYS.pendingOps, []),
    isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,

    // Consultora form state
    cDate: getTodayISO(),
    cConsultora: localStorage.getItem(KEYS.consultora) || DEFAULT_CONSULTORA,
    cNome: '',
    cCodigo: '',
    cCodeManual: false,
    cCodeSource: '',
    cDuplicata: '',
    cOrigin: '',
    cStatus: '',
    cThirdParty: null,
    cPayerName: '',
    cPayment: '',
    cValor: '',
    cObs: '',
    cFeedback: null,
    cSubmitting: false,
    lastSubmitMs: 0,
    pendingDuplicate: null,

    // Gestor state
    gDate: getTodayISO(),
    gConsultora: 'Todas',
    gShowRoster: false,
    gShowPin: false,
    gShowLink: false,
    gCopiedLink: false,
    gBulkText: '',
    gRosterConsultora: DEFAULT_CONSULTORA,
    gRosterNotice: '',
    gNewPin: '',
    gPinNotice: '',
    gConfirmClear: false,
    gConfirmReopen: false,
    gJustRefreshed: false,
    gError: '',
  };

  var isSyncing = false;

  function persistCache() {
    saveJson(KEYS.snapshot, {
      entries: state.entries,
      routeClients: state.routeClients,
      closedDays: state.closedDays,
    });
    saveJson(KEYS.pendingOps, state.pendingOps);
  }

  async function syncNow() {
    if (state.isLocalOnly || !state.scriptUrl || !state.profileRole) return;
    if (state.profileRole === 'gestao' && !state.gestaoToken) return;
    if (!navigator.onLine || isSyncing) return;

    isSyncing = true;
    try {
      var ops = state.pendingOps.slice();
      var remaining = [];
      var failed = false;

      for (var i = 0; i < ops.length; i++) {
        var op = ops[i];
        if (failed) {
          remaining.push(op);
          continue;
        }
        try {
          if (op.action === 'addEntry') {
            await callAppsScript(state.scriptUrl, {
              action: 'addEntry',
              deviceId: deviceId,
              entry: op.entry,
            });
          } else if (op.action === 'deleteEntry') {
            await callAppsScript(state.scriptUrl, {
              action: 'deleteEntry',
              deviceId: deviceId,
              token: state.gestaoToken || undefined,
              id: op.id,
            });
          }
        } catch (_) {
          failed = true;
          remaining.push(op);
        }
      }

      state.pendingOps = remaining;

      var snap = await callAppsScript(state.scriptUrl, {
        action: 'sync',
        role: state.profileRole,
        deviceId: deviceId,
        token: state.profileRole === 'gestao' ? state.gestaoToken : undefined,
      });

      state.pinClaimed = Boolean(snap.pinClaimed);

      var pendingAdds = {};
      var pendingDels = {};
      remaining.forEach(function (op) {
        if (op.action === 'addEntry') {
          pendingAdds[op.entry.id] = Object.assign({}, op.entry, {
            createdByUid: deviceId,
            hasPendingWrites: true,
          });
        } else if (op.action === 'deleteEntry') {
          pendingDels[op.id] = true;
        }
      });

      var merged = (snap.entries || [])
        .filter(function (e) {
          return !pendingDels[e.id];
        })
        .map(function (e) {
          return Object.assign({}, e, { hasPendingWrites: false });
        });

      Object.keys(pendingAdds).forEach(function (id) {
        if (
          !merged.some(function (e) {
            return e.id === id;
          })
        ) {
          merged.push(pendingAdds[id]);
        }
      });

      state.entries = merged;
      state.routeClients = snap.routeClients || [];
      state.closedDays = snap.closedDays || [];
      persistCache();
      render();
    } catch (err) {
      if (
        err &&
        err.message &&
        err.message.indexOf('expirada') !== -1 &&
        state.profileRole === 'gestao'
      ) {
        state.gestaoToken = null;
        state.showPinForm = true;
        state.pinError = 'Sessão da Gestão expirada. Digite seu PIN novamente.';
        render();
      }
    } finally {
      isSyncing = false;
    }
  }

  // ---------- Actions ----------
  async function commitEntry(payload) {
    var nowMs = Date.now();
    if (state.cSubmitting || nowMs - state.lastSubmitMs < 1200) return;
    state.lastSubmitMs = nowMs;
    state.cSubmitting = true;
    render();

    try {
      var entryId =
        'entry-' + nowMs + '-' + Math.random().toString(36).slice(2, 7);
      var nowIso = new Date().toISOString();
      var optimistic = Object.assign({}, payload, {
        id: entryId,
        createdByUid: deviceId,
        criadoEm: nowIso,
        hasPendingWrites: !state.isLocalOnly,
      });

      state.entries = state.entries.concat([optimistic]);
      state.cNome = '';
      state.cCodigo = '';
      state.cCodeManual = false;
      state.cCodeSource = '';
      state.cDuplicata = '';
      state.cOrigin = '';
      state.cStatus = '';
      state.cThirdParty = null;
      state.cPayerName = '';
      state.cPayment = '';
      state.cValor = '';
      state.cObs = '';
      state.pendingDuplicate = null;
      state.cFeedback = {
        type: 'success',
        message:
          'Recebimento de ' +
          formatBRL(payload.valor) +
          ' (' +
          payload.codigoCliente +
          ' · ' +
          payload.nomeCliente +
          ') registrado' +
          (!navigator.onLine ? ' (salvo offline — sincroniza ao voltar internet)' : '') +
          '!',
      };

      if (!state.isLocalOnly) {
        var op = {
          opId: 'op-' + nowMs,
          action: 'addEntry',
          entry: Object.assign({}, payload, { id: entryId, criadoEm: nowIso }),
        };
        if (!navigator.onLine) {
          state.pendingOps = state.pendingOps.concat([op]);
        } else {
          try {
            await callAppsScript(state.scriptUrl, {
              action: 'addEntry',
              deviceId: deviceId,
              entry: op.entry,
            });
            state.entries = state.entries.map(function (item) {
              return item.id === entryId
                ? Object.assign({}, item, { hasPendingWrites: false })
                : item;
            });
          } catch (_) {
            state.pendingOps = state.pendingOps.concat([op]);
          }
        }
      }
      persistCache();
    } finally {
      state.cSubmitting = false;
      render();
    }
  }

  async function deleteEntry(id) {
    var target = state.entries.find(function (e) {
      return e.id === id;
    });
    if (
      target &&
      getDateLockStatus(target.dataRota, state.entries, state.closedDays).locked
    ) {
      return;
    }

    state.entries = state.entries.filter(function (e) {
      return e.id !== id;
    });

    var wasPending = state.pendingOps.some(function (op) {
      return op.action === 'addEntry' && op.entry.id === id;
    });

    if (wasPending) {
      state.pendingOps = state.pendingOps.filter(function (op) {
        return !(op.action === 'addEntry' && op.entry.id === id);
      });
      persistCache();
      render();
      return;
    }

    if (!state.isLocalOnly) {
      var delOp = { opId: 'op-del-' + Date.now(), action: 'deleteEntry', id: id };
      if (!navigator.onLine) {
        state.pendingOps = state.pendingOps.concat([delOp]);
      } else {
        try {
          await callAppsScript(state.scriptUrl, {
            action: 'deleteEntry',
            deviceId: deviceId,
            token: state.gestaoToken || undefined,
            id: id,
          });
        } catch (_) {
          state.pendingOps = state.pendingOps.concat([delOp]);
        }
      }
    }
    persistCache();
    render();
  }

  // ---------- Views ----------
  function renderSetupScreen() {
    return el(
      'div',
      { className: 'center-screen' },
      el(
        'div',
        { className: 'card wide' },
        el(
          'div',
          { className: 'card-header' },
          el('div', { className: 'brand-sub', text: 'Idnari & JMF Cosméticos' }),
          el('h1', {
            style: { margin: '4px 0 0', fontSize: '18px' },
            text: 'Conectar Google Planilhas (100% Gratuito)',
          })
        ),
        el(
          'div',
          { className: 'card-body' },
          el(
            'p',
            { style: { margin: 0, fontSize: '13px', color: '#525252' } },
            'Na sua planilha no Google Sheets, abra Extensões → Apps Script, cole o código de google-apps-script/Code.gs, execute a função setupPlanilha e clique em Implantar → Nova implantação → App da Web (Quem pode acessar: Qualquer pessoa).'
          ),
          el(
            'form',
            {
              className: 'field',
              onSubmit: async function (e) {
                e.preventDefault();
                state.setupError = '';
                var trimmed = state.setupUrlInput.trim();
                if (!isValidAppsScriptUrl(trimmed)) {
                  state.setupError =
                    'Cole a URL completa do Apps Script (https://script.google.com/macros/s/.../exec).';
                  render();
                  return;
                }
                state.setupTesting = true;
                render();
                try {
                  var res = await callAppsScript(trimmed, { action: 'ping' });
                  localStorage.setItem(KEYS.scriptUrl, trimmed);
                  localStorage.removeItem(KEYS.localMode);
                  state.scriptUrl = trimmed;
                  state.isLocalOnly = false;
                  state.pinClaimed = Boolean(res.pinClaimed);
                  state.showSetup = false;
                  state.gestaoToken = null;
                } catch (err) {
                  state.setupError =
                    (err && err.message ? err.message : 'Erro de conexão') +
                    ' — Confira se marcou "Qualquer pessoa" na implantação.';
                } finally {
                  state.setupTesting = false;
                  render();
                }
              },
            },
            el('label', {
              className: 'label',
              for: 'setup-url',
              text: 'Cole aqui a URL do App da Web (/exec)',
            }),
            el('input', {
              id: 'setup-url',
              type: 'url',
              className: 'input mono',
              placeholder: 'https://script.google.com/macros/s/.../exec',
              value: state.setupUrlInput,
              required: true,
              onInput: function (e) {
                state.setupUrlInput = e.target.value;
              },
            }),
            state.setupError &&
              el('div', { className: 'alert alert-error', text: state.setupError }),
            el(
              'div',
              { className: 'modal-actions' },
              state.showSetup &&
                el('button', {
                  type: 'button',
                  className: 'btn-sm',
                  text: 'Voltar',
                  onClick: function () {
                    state.showSetup = false;
                    render();
                  },
                }),
              el('button', {
                type: 'submit',
                className: 'btn-primary',
                disabled: state.setupTesting,
                text: state.setupTesting
                  ? 'Testando conexão...'
                  : 'Testar e Conectar Planilha',
              })
            )
          ),
          !state.scriptUrl &&
            el(
              'div',
              { style: { textAlign: 'center' } },
              el('button', {
                type: 'button',
                className: 'helper-link',
                text: 'Usar modo de teste local neste aparelho antes de conectar a planilha',
                onClick: function () {
                  localStorage.setItem(KEYS.localMode, 'true');
                  state.isLocalOnly = true;
                  state.pinClaimed = Boolean(localStorage.getItem(KEYS.localPin));
                  state.showSetup = false;
                  render();
                },
              })
            )
        )
      )
    );
  }

  function renderProfileSelect() {
    var firstSetup = state.pinClaimed === false;
    return el(
      'div',
      { className: 'center-screen' },
      el(
        'div',
        { className: 'card' },
        el(
          'div',
          { className: 'card-header' },
          el(
            'div',
            { className: 'brand-row' },
            el(
              'div',
              null,
              el('span', { className: 'brand-idnari serif-brand', text: 'IDNARI ' }),
              el('span', { className: 'brand-sub', text: 'COSMÉTICOS' })
            ),
            el(
              'div',
              null,
              el('span', { className: 'brand-jmf', text: 'JMF ' }),
              el('span', { className: 'brand-sub', text: 'COSMÉTICOS' })
            )
          ),
          el(
            'p',
            { style: { margin: '8px 0 0', fontSize: '12px', color: '#d4d4d4' } },
            'Escolha quem está acessando este aparelho'
          )
        ),
        el(
          'div',
          { className: 'card-body' },
          !state.showPinForm
            ? [
                el(
                  'button',
                  {
                    type: 'button',
                    className: 'profile-btn',
                    onClick: function () {
                      state.profileRole = 'jose';
                      localStorage.setItem(KEYS.profileRole, 'jose');
                      state.cConsultora = DEFAULT_CONSULTORA;
                      localStorage.setItem(KEYS.consultora, DEFAULT_CONSULTORA);
                      state.gestaoToken = null;
                      render();
                      syncNow();
                    },
                  },
                  el('strong', { text: 'Jôse Barbosa (Consultora)' }),
                  el('span', {
                    text: 'Lançar recebimentos em rota e consultar os lançamentos do dia',
                  })
                ),
                el(
                  'button',
                  {
                    type: 'button',
                    className: 'profile-btn',
                    onClick: function () {
                      state.showPinForm = true;
                      state.pinError = '';
                      render();
                    },
                  },
                  el('strong', { text: 'Gestão (Patrão / Fechamento)' }),
                  el('span', {
                    text: 'Relatório A4 completo, clientes da rota, fechamento e impressão',
                  })
                ),
              ]
            : el(
                'form',
                {
                  className: 'field',
                  onSubmit: async function (e) {
                    e.preventDefault();
                    var pin = state.pinInput.trim();
                    if (pin.length < 4 || pin.length > 20) {
                      state.pinError = 'O PIN deve ter entre 4 e 20 caracteres.';
                      render();
                      return;
                    }
                    if (firstSetup && pin !== state.pinConfirm.trim()) {
                      state.pinError = 'Os dois campos do PIN não conferem.';
                      render();
                      return;
                    }
                    state.pinError = '';
                    state.verifyingPin = true;
                    render();
                    try {
                      if (state.isLocalOnly) {
                        var h = await hashLocalPin(pin);
                        var saved = localStorage.getItem(KEYS.localPin);
                        if (!saved) {
                          localStorage.setItem(KEYS.localPin, h);
                        } else if (saved !== h) {
                          state.pinError = 'PIN da Gestão incorreto.';
                          return;
                        }
                        state.pinClaimed = true;
                        state.gestaoToken = 'local-session';
                      } else {
                        var res = await callAppsScript(state.scriptUrl, {
                          action: firstSetup ? 'claimGestaoPin' : 'loginGestao',
                          pin: pin,
                        });
                        state.pinClaimed = true;
                        state.gestaoToken = res.token;
                      }
                      state.profileRole = 'gestao';
                      localStorage.setItem(KEYS.profileRole, 'gestao');
                      state.activeView = 'gestor';
                      state.showPinForm = false;
                      state.pinInput = '';
                      state.pinConfirm = '';
                      syncNow();
                    } catch (err) {
                      if (err && err.message && err.message.indexOf('Crie primeiro') !== -1) {
                        state.pinClaimed = false;
                      }
                      state.pinError =
                        err && err.message ? err.message : 'Erro ao validar PIN.';
                    } finally {
                      state.verifyingPin = false;
                      render();
                    }
                  },
                },
                el('strong', {
                  text: firstSetup
                    ? 'Primeiro Acesso: Crie o PIN da Gestão'
                    : 'Acesso da Gestão',
                }),
                el('input', {
                  type: 'password',
                  className: 'input mono',
                  placeholder: firstSetup
                    ? 'Escolha um PIN pessoal (mín. 4 dígitos)'
                    : 'Digite seu PIN',
                  value: state.pinInput,
                  required: true,
                  onInput: function (e) {
                    state.pinInput = e.target.value;
                  },
                }),
                firstSetup &&
                  el('input', {
                    type: 'password',
                    className: 'input mono',
                    placeholder: 'Confirme o PIN escolhido',
                    value: state.pinConfirm,
                    required: true,
                    onInput: function (e) {
                      state.pinConfirm = e.target.value;
                    },
                  }),
                state.pinError &&
                  el('div', { className: 'alert alert-error', text: state.pinError }),
                el(
                  'div',
                  { className: 'modal-actions' },
                  el('button', {
                    type: 'button',
                    className: 'btn-sm',
                    text: 'Voltar',
                    onClick: function () {
                      state.showPinForm = false;
                      state.pinInput = '';
                      state.pinConfirm = '';
                      state.pinError = '';
                      render();
                    },
                  }),
                  el('button', {
                    type: 'submit',
                    className: 'btn-primary',
                    disabled: state.verifyingPin,
                    text: state.verifyingPin
                      ? 'Validando...'
                      : firstSetup
                        ? 'Definir PIN e Entrar'
                        : 'Entrar na Gestão',
                  })
                )
              ),
          el(
            'div',
            { style: { textAlign: 'center' } },
            el('button', {
              type: 'button',
              className: 'helper-link',
              text: state.isLocalOnly
                ? 'Modo Local ativo · Conectar Planilha Google'
                : 'Planilha Google conectada · Configurar',
              onClick: function () {
                state.showSetup = true;
                render();
              },
            })
          )
        )
      )
    );
  }

  function renderConsultoraView(isGestao) {
    var visibleEntries = isGestao
      ? state.entries
      : state.entries.filter(function (e) {
          return !e.createdByUid || e.createdByUid === deviceId;
        });

    var lock = getDateLockStatus(state.cDate, visibleEntries, state.closedDays);

    var routeClientsForDate = state.routeClients.filter(function (c) {
      if (c.dataRota !== state.cDate) return false;
      var normC = normalizeName(state.cConsultora);
      return (
        !normC ||
        !String(c.consultora || '').trim() ||
        normalizeName(c.consultora) === normC
      );
    });

    var paidToday = {};
    visibleEntries.forEach(function (e) {
      if (e.dataRota === state.cDate) paidToday[normalizeName(e.nomeCliente)] = true;
    });

    var dayEntries = visibleEntries.filter(function (e) {
      return (
        e.dataRota === state.cDate &&
        normalizeName(e.consultora) === normalizeName(state.cConsultora)
      );
    });
    var dinheiro = 0;
    var pixCartao = 0;
    dayEntries.forEach(function (e) {
      if (e.formaPagamento === 'Dinheiro') dinheiro += e.valor;
      else pixCartao += e.valor;
    });

    var datalist = el('datalist', { id: 'clientes-datalist' });
    var seenNames = {};
    state.routeClients.concat(visibleEntries).forEach(function (item) {
      var k = normalizeName(item.nomeCliente);
      if (k && !seenNames[k]) {
        seenNames[k] = true;
        datalist.appendChild(el('option', { value: item.nomeCliente.trim() }));
      }
    });

    function handleConsultoraSubmit(e) {
      e.preventDefault();
      if (state.cSubmitting) return;
      state.cFeedback = null;
      if (lock.locked) {
        state.cFeedback = { type: 'error', message: lock.message };
        render();
        return;
      }
      var cons = state.cConsultora.trim();
      var cli = state.cNome.trim();
      var pag = state.cPayerName.trim();
      var val = parseCurrencyBR(state.cValor);

      if (!state.cDate) return failForm('Informe a Data da Rota.');
      if (!cons) return failForm('Informe o Nome da Consultora.');
      if (!state.cOrigin)
        return failForm('Selecione Nota já Vendida ou Venda Feita no Dia.');
      if (!state.cStatus)
        return failForm('Selecione Quitando Tudo ou Haver.');
      if (!cli)
        return failForm('Informe o Cliente Titular para baixa no título.');
      if (state.cThirdParty === null)
        return failForm('Informe se o pagamento foi feito em nome de outra pessoa.');
      if (state.cThirdParty && !pag)
        return failForm('Informe o Nome de quem pagou (terceiro).');
      if (!state.cPayment) return failForm('Selecione a Forma de Pagamento.');
      if (!Number.isFinite(val) || val <= 0)
        return failForm('Informe um Valor (R$) válido maior que zero.');

      var finalCode =
        state.cCodigo.trim() ||
        resolveClientCode(cli, state.routeClients, visibleEntries).code;

      var payload = {
        dataRota: state.cDate,
        consultora: cons.slice(0, 80),
        codigoCliente: finalCode.slice(0, 24),
        duplicata: state.cDuplicata.trim().slice(0, 32),
        nomeCliente: cli.slice(0, 120),
        pagoPorTerceiro: state.cThirdParty,
        nomePagador: state.cThirdParty ? pag.slice(0, 120) : '',
        tipoRecebimento: state.cOrigin,
        situacaoTitulo: state.cStatus,
        formaPagamento: state.cPayment,
        valor: Math.round(val * 100) / 100,
        observacao: state.cObs.trim().slice(0, 300),
      };

      var matches = findSimilarEntries(payload, visibleEntries);
      if (matches.length > 0) {
        state.pendingDuplicate = { payload: payload, matches: matches };
        render();
        return;
      }
      commitEntry(payload);
    }

    function failForm(msg) {
      state.cFeedback = { type: 'error', message: msg };
      render();
    }

    return el(
      'div',
      {
        className: 'no-print',
        style: { padding: '16px 12px', display: 'flex', justifyContent: 'center' },
      },
      el(
        'div',
        { className: 'card' },
        el(
          'div',
          { className: 'card-header' },
          el(
            'div',
            { className: 'brand-row' },
            el(
              'div',
              null,
              el('span', { className: 'brand-idnari serif-brand', text: 'IDNARI ' }),
              el('span', { className: 'brand-sub', text: 'COSMÉTICOS' })
            ),
            el(
              'div',
              null,
              el('span', { className: 'brand-jmf', text: 'JMF ' }),
              el('span', { className: 'brand-sub', text: 'COSMÉTICOS' })
            )
          ),
          el(
            'div',
            { className: 'card-subtitle-bar' },
            el('strong', { text: 'Registro de Recebimento em Rota' }),
            el('span', { className: 'mono', text: formatDateBR(state.cDate) })
          )
        ),
        el(
          'form',
          { className: 'card-body', novalidate: true, onSubmit: handleConsultoraSubmit },
          lock.locked &&
            el('div', { className: 'alert alert-error', text: lock.message }),
          state.cFeedback &&
            el('div', {
              className:
                state.cFeedback.type === 'success'
                  ? 'alert alert-success'
                  : 'alert alert-error',
              text: state.cFeedback.message,
            }),
          el(
            'div',
            { className: 'grid-2' },
            el(
              'div',
              { className: 'field' },
              el('label', { className: 'label', text: 'Data da Rota *' }),
              el('input', {
                type: 'date',
                className: 'input mono',
                value: state.cDate,
                onChange: function (e) {
                  state.cDate = e.target.value;
                  state.cFeedback = null;
                  render();
                },
              })
            ),
            el(
              'div',
              { className: 'field' },
              el('label', { className: 'label', text: 'Nome da Consultora *' }),
              el('input', {
                type: 'text',
                className: 'input',
                value: state.cConsultora,
                onInput: function (e) {
                  state.cConsultora = e.target.value;
                  localStorage.setItem(KEYS.consultora, e.target.value);
                },
              })
            )
          ),
          routeClientsForDate.length > 0 &&
            el(
              'div',
              { className: 'box-muted' },
              el('label', {
                className: 'label',
                text:
                  'Clientes lançados na planilha (' +
                  routeClientsForDate.length +
                  ')',
              }),
              el(
                'select',
                {
                  className: 'select',
                  disabled: lock.locked,
                  onChange: function (e) {
                    var picked = routeClientsForDate.find(function (c) {
                      return c.id === e.target.value;
                    });
                    if (!picked) return;
                    state.cNome = picked.nomeCliente;
                    state.cCodeManual = false;
                    var res = resolveClientCode(
                      picked.nomeCliente,
                      state.routeClients,
                      visibleEntries
                    );
                    state.cCodigo = picked.codigoCliente || res.code;
                    state.cCodeSource = picked.codigoCliente
                      ? 'Código localizado pelo nome'
                      : 'Código gerado pelo nome';
                    e.target.value = '';
                    render();
                  },
                },
                el('option', {
                  value: '',
                  text: 'Toque para preencher cliente e código...',
                }),
                routeClientsForDate.map(function (c) {
                  var label =
                    (c.codigoCliente ? '[' + c.codigoCliente + '] ' : '') +
                    c.nomeCliente +
                    (paidToday[normalizeName(c.nomeCliente)]
                      ? ' ✓ (Já lançado)'
                      : '');
                  return el('option', { value: c.id, text: label });
                })
              )
            ),
          el(
            'div',
            { className: 'field' },
            el('label', {
              className: 'label',
              text: 'Cliente Titular (Quem deve dar baixa no título) *',
            }),
            el('input', {
              type: 'text',
              className: 'input',
              list: 'clientes-datalist',
              placeholder: 'Digite o nome da cliente para gerar/buscar o código',
              value: state.cNome,
              disabled: lock.locked,
              onInput: function (e) {
                state.cNome = e.target.value;
                if (!state.cCodeManual) {
                  var r = resolveClientCode(
                    state.cNome,
                    state.routeClients,
                    visibleEntries
                  );
                  state.cCodigo = r.code;
                  state.cCodeSource = state.cNome.trim()
                    ? r.existing
                      ? 'Código localizado pelo nome'
                      : 'Código gerado pelo nome'
                    : '';
                  var codeInput = document.getElementById('c-codigo-input');
                  var codeHint = document.getElementById('c-codigo-hint');
                  if (codeInput) codeInput.value = state.cCodigo;
                  if (codeHint) codeHint.textContent = state.cCodeSource;
                }
              },
            }),
            datalist
          ),
          el(
            'div',
            { className: 'grid-2' },
            el(
              'div',
              { className: 'field' },
              el('label', { className: 'label', text: 'Código do Cliente' }),
              el('input', {
                id: 'c-codigo-input',
                type: 'text',
                className: 'input mono',
                placeholder: 'Automático pelo nome',
                value: state.cCodigo,
                disabled: lock.locked,
                onInput: function (e) {
                  state.cCodigo = e.target.value;
                  state.cCodeManual = Boolean(e.target.value.trim());
                  state.cCodeSource = state.cCodeManual
                    ? 'Código ajustado manualmente'
                    : '';
                },
              }),
              el('small', {
                id: 'c-codigo-hint',
                style: { fontSize: '11px', color: '#737373' },
                text: state.cCodeSource,
              })
            ),
            el(
              'div',
              { className: 'field' },
              el('label', { className: 'label', text: 'Duplicata' }),
              el('input', {
                type: 'text',
                className: 'input mono',
                placeholder: 'Ex: 01/02',
                value: state.cDuplicata,
                disabled: lock.locked,
                onInput: function (e) {
                  state.cDuplicata = e.target.value;
                },
              })
            )
          ),
          el(
            'div',
            { className: 'field' },
            el('span', { className: 'label', text: 'Tipo de Recebimento *' }),
            el(
              'div',
              { className: 'btn-choice-group' },
              RECEIPT_ORIGINS.map(function (o) {
                return el('button', {
                  type: 'button',
                  disabled: lock.locked,
                  className:
                    'btn-choice' + (state.cOrigin === o ? ' active-dark' : ''),
                  text: o,
                  onClick: function () {
                    state.cOrigin = o;
                    render();
                  },
                });
              })
            )
          ),
          el(
            'div',
            { className: 'field' },
            el('span', { className: 'label', text: 'Situação do Título *' }),
            el(
              'div',
              { className: 'btn-choice-group' },
              SETTLEMENT_STATUSES.map(function (st) {
                var activeClass =
                  state.cStatus === st
                    ? st === 'Quitando Tudo'
                      ? ' active-green'
                      : ' active-amber'
                    : '';
                return el(
                  'button',
                  {
                    type: 'button',
                    disabled: lock.locked,
                    className: 'btn-choice' + activeClass,
                    onClick: function () {
                      state.cStatus = st;
                      render();
                    },
                  },
                  st,
                  el('small', {
                    text:
                      st === 'Quitando Tudo'
                        ? 'Liquidação total'
                        : 'Pagamento parcial',
                  })
                );
              })
            )
          ),
          el(
            'div',
            { className: 'box-muted' },
            el('span', {
              className: 'label',
              text: 'Pagamento feito em nome de outra pessoa (terceiro)? *',
            }),
            el(
              'div',
              { className: 'btn-choice-group' },
              el('button', {
                type: 'button',
                disabled: lock.locked,
                className:
                  'btn-choice' +
                  (state.cThirdParty === false ? ' active-navy' : ''),
                text: 'Não (própria cliente)',
                onClick: function () {
                  state.cThirdParty = false;
                  state.cPayerName = '';
                  render();
                },
              }),
              el('button', {
                type: 'button',
                disabled: lock.locked,
                className:
                  'btn-choice' +
                  (state.cThirdParty === true ? ' active-amber' : ''),
                text: 'Sim (outra pessoa)',
                onClick: function () {
                  state.cThirdParty = true;
                  render();
                },
              })
            ),
            state.cThirdParty === true &&
              el(
                'div',
                { className: 'field' },
                el('label', {
                  className: 'label',
                  text: 'Nome de quem pagou (Titular do PIX / Cartão) *',
                }),
                el('input', {
                  type: 'text',
                  className: 'input',
                  placeholder: 'Ex: Carlos Eduardo (Esposo)',
                  value: state.cPayerName,
                  disabled: lock.locked,
                  onInput: function (e) {
                    state.cPayerName = e.target.value;
                  },
                })
              )
          ),
          el(
            'div',
            { className: 'grid-2' },
            el(
              'div',
              { className: 'field' },
              el('label', { className: 'label', text: 'Forma de Pagamento *' }),
              el(
                'select',
                {
                  className: 'select',
                  disabled: lock.locked,
                  onChange: function (e) {
                    state.cPayment = e.target.value;
                  },
                },
                el('option', {
                  value: '',
                  selected: !state.cPayment,
                  text: 'Selecione...',
                }),
                PAYMENT_METHODS.map(function (m) {
                  return el('option', {
                    value: m,
                    selected: state.cPayment === m,
                    text: m,
                  });
                })
              )
            ),
            el(
              'div',
              { className: 'field' },
              el('label', { className: 'label', text: 'Valor (R$) *' }),
              el('input', {
                type: 'text',
                inputmode: 'decimal',
                className: 'input mono',
                placeholder: '0,00',
                value: state.cValor,
                disabled: lock.locked,
                onInput: function (e) {
                  state.cValor = e.target.value;
                },
              })
            )
          ),
          el(
            'div',
            { className: 'field' },
            el('label', { className: 'label', text: 'Observação (opcional)' }),
            el('input', {
              type: 'text',
              className: 'input',
              placeholder: 'Ex: Restante combinado para dia 25',
              value: state.cObs,
              disabled: lock.locked,
              onInput: function (e) {
                state.cObs = e.target.value;
              },
            })
          ),
          el('button', {
            type: 'submit',
            className: 'btn-primary',
            disabled: lock.locked || state.cSubmitting,
            text: lock.locked
              ? 'DATA BLOQUEADA PARA LANÇAMENTO'
              : state.cSubmitting
                ? 'SALVANDO RECEBIMENTO...'
                : 'REGISTRAR RECEBIMENTO',
          })
        ),
        el(
          'div',
          { className: 'card-footer' },
          el(
            'div',
            {
              style: {
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: '12px',
                fontWeight: '700',
              },
            },
            el('span', { text: 'RESUMO DO DIA · ' + state.cConsultora }),
            el('span', { text: dayEntries.length + ' lançamento(s)' })
          ),
          el(
            'div',
            { className: 'summary-grid' },
            el(
              'div',
              { className: 'summary-box' },
              el('small', { text: 'Dinheiro em mãos' }),
              el('strong', { className: 'mono', text: formatBRL(dinheiro) })
            ),
            el(
              'div',
              { className: 'summary-box' },
              el('small', { text: 'PIX / Cartão' }),
              el('strong', { className: 'mono', text: formatBRL(pixCartao) })
            )
          ),
          el(
            'div',
            {
              style: {
                display: 'flex',
                justifyContent: 'space-between',
                marginTop: '12px',
                fontWeight: '700',
                fontSize: '14px',
              },
            },
            el('span', { text: 'TOTAL LANÇADO HOJE' }),
            el('span', {
              className: 'mono',
              text: formatBRL(dinheiro + pixCartao),
            })
          ),
          dayEntries
            .slice()
            .reverse()
            .map(function (item) {
              var canDel =
                !lock.locked && (isGestao || item.createdByUid === deviceId);
              return el(
                'div',
                { className: 'entry-item' },
                el(
                  'div',
                  null,
                  el('strong', {
                    text:
                      '[' +
                      (item.codigoCliente || '—') +
                      '] ' +
                      item.nomeCliente,
                  }),
                  el('div', {
                    style: { fontSize: '12px', color: '#525252' },
                    text:
                      item.tipoRecebimento +
                      ' · ' +
                      item.situacaoTitulo +
                      ' · ' +
                      item.formaPagamento +
                      (item.hasPendingWrites ? ' · Pendente' : ' · Planilha'),
                  }),
                  item.pagoPorTerceiro &&
                    item.nomePagador &&
                    el('div', {
                      style: { fontSize: '11px', color: '#b45309', fontWeight: '600' },
                      text: 'Pago por (3º): ' + item.nomePagador,
                    })
                ),
                el(
                  'div',
                  { style: { display: 'flex', alignItems: 'center', gap: '6px' } },
                  el('strong', { className: 'mono', text: formatBRL(item.valor) }),
                  canDel &&
                    el('button', {
                      type: 'button',
                      className: 'btn-icon-del',
                      text: 'Excluir',
                      onClick: function () {
                        deleteEntry(item.id);
                      },
                    })
                )
              );
            })
        )
      )
    );
  }

  function renderA4Sheet(filtered, date, consultora, lock, showDelete) {
    var sums = {
      Dinheiro: { q: 0, v: 0 },
      PIX: { q: 0, v: 0 },
      'Cartão de Débito': { q: 0, v: 0 },
      'Cartão de Crédito': { q: 0, v: 0 },
    };
    var totalV = 0;
    var obsList = [];

    filtered.forEach(function (e) {
      if (sums[e.formaPagamento]) {
        sums[e.formaPagamento].q += 1;
        sums[e.formaPagamento].v += e.valor;
      }
      totalV += e.valor;
      if (e.observacao && e.observacao.trim()) {
        obsList.push('[' + e.nomeCliente + '] ' + e.observacao.trim());
      }
      if (e.pagoPorTerceiro && e.nomePagador) {
        obsList.push(
          '[Pagador 3º: ' + e.nomePagador + '] -> baixa para ' + e.nomeCliente
        );
      }
    });

    return el(
      'div',
      { className: 'a4-sheet' },
      el(
        'div',
        { className: 'a4-header' },
        el(
          'div',
          null,
          el('div', {
            className: 'serif-brand',
            style: { color: '#b58938', fontSize: '20px', fontWeight: '700' },
            text: 'IDNARI',
          }),
          el('div', {
            style: { fontSize: '10px', letterSpacing: '0.15em' },
            text: 'cosméticos',
          })
        ),
        el(
          'div',
          { className: 'a4-center' },
          el('h2', { text: 'Idnari Cosméticos / JMF Cosméticos' }),
          el('p', {
            text:
              'Data: ' +
              formatDateBR(date) +
              '  |  Consultora: ' +
              consultora,
          })
        ),
        el(
          'div',
          { style: { textAlign: 'right' } },
          el('div', {
            style: { fontSize: '16px', fontWeight: '800' },
            text: 'JMF',
          }),
          el('div', {
            style: { fontSize: '10px', color: '#525252' },
            text: 'COSMÉTICOS',
          })
        )
      ),
      el('div', {
        className: 'a4-block-gray',
        text: 'RELATÓRIO DE RECEBIMENTO DE CLIENTES',
      }),
      el(
        'table',
        { className: 'a4-table' },
        el(
          'thead',
          null,
          el(
            'tr',
            null,
            el('th', { text: 'CÓDIGO' }),
            el('th', { text: 'DUPLICATA' }),
            el('th', { text: 'CLIENTE' }),
            el('th', { text: 'DINHEIRO' }),
            el('th', { text: 'PIX / BANCO' }),
            el('th', { text: 'CARTÃO' }),
            showDelete && !lock.locked && el('th', { className: 'no-print', text: '' })
          )
        ),
        el(
          'tbody',
          null,
          filtered.length === 0
            ? el(
                'tr',
                null,
                el('td', {
                  colspan: showDelete && !lock.locked ? 7 : 6,
                  style: { textAlign: 'center', padding: '14px', color: '#737373' },
                  text: 'Nenhum lançamento encontrado para esta data/consultora.',
                })
              )
            : filtered.map(function (e) {
                var cardText =
                  e.formaPagamento === 'Cartão de Débito'
                    ? formatBRL(e.valor) + ' (D)'
                    : e.formaPagamento === 'Cartão de Crédito'
                      ? formatBRL(e.valor) + ' (C)'
                      : '';
                return el(
                  'tr',
                  null,
                  el('td', { className: 'mono', text: e.codigoCliente || '—' }),
                  el('td', { className: 'mono', text: e.duplicata || '—' }),
                  el(
                    'td',
                    null,
                    el('strong', { text: e.nomeCliente }),
                    el('div', {
                      style: { fontSize: '10px', color: '#525252' },
                      text: e.tipoRecebimento + ' · ' + e.situacaoTitulo,
                    }),
                    e.pagoPorTerceiro &&
                      e.nomePagador &&
                      el('div', {
                        style: { fontSize: '10px', color: '#92400e', fontWeight: '600' },
                        text: 'Pago por (3º): ' + e.nomePagador,
                      })
                  ),
                  el('td', {
                    className: 'mono',
                    style: { textAlign: 'right' },
                    text: e.formaPagamento === 'Dinheiro' ? formatBRL(e.valor) : '',
                  }),
                  el('td', {
                    className: 'mono',
                    style: { textAlign: 'right' },
                    text: e.formaPagamento === 'PIX' ? formatBRL(e.valor) : '',
                  }),
                  el('td', {
                    className: 'mono',
                    style: { textAlign: 'right' },
                    text: cardText,
                  }),
                  showDelete &&
                    !lock.locked &&
                    el(
                      'td',
                      { className: 'no-print', style: { textAlign: 'center' } },
                      el('button', {
                        type: 'button',
                        className: 'btn-icon-del',
                        text: '✕',
                        onClick: function () {
                          deleteEntry(e.id);
                        },
                      })
                    )
                );
              })
        )
      ),
      el('div', {
        className: 'a4-block-navy',
        text: 'RELATÓRIO DIÁRIO – RECEBIMENTO CONSOLIDADO',
      }),
      el(
        'table',
        { className: 'a4-table' },
        el(
          'thead',
          null,
          el(
            'tr',
            null,
            el('th', { text: 'FORMA DE PAGAMENTO' }),
            el('th', { text: 'QTD.' }),
            el('th', { text: 'VALOR (R$)' })
          )
        ),
        el(
          'tbody',
          null,
          PAYMENT_METHODS.map(function (m) {
            return el(
              'tr',
              null,
              el('td', { text: m }),
              el('td', {
                className: 'mono',
                style: { textAlign: 'center' },
                text: String(sums[m].q),
              }),
              el('td', {
                className: 'mono',
                style: { textAlign: 'right' },
                text: formatBRL(sums[m].v),
              })
            );
          }),
          el(
            'tr',
            { className: 'a4-total-row' },
            el('td', { text: 'TOTAL GERAL' }),
            el('td', {
              className: 'mono',
              style: { textAlign: 'center' },
              text: String(filtered.length),
            }),
            el('td', {
              className: 'mono',
              style: { textAlign: 'right' },
              text: formatBRL(totalV),
            })
          )
        )
      ),
      el(
        'div',
        { className: 'a4-footer' },
        el(
          'div',
          { className: 'a4-box' },
          el('strong', { text: 'Observações:' }),
          obsList.length === 0
            ? el('p', { style: { color: '#737373' }, text: 'Sem observações.' })
            : obsList.map(function (o) {
                return el('div', { style: { marginTop: '3px' }, text: '• ' + o });
              })
        ),
        el(
          'div',
          { className: 'a4-box' },
          el('strong', { text: 'Assinaturas:' }),
          el('div', { className: 'sig-line' }),
          el('div', {
            style: { fontSize: '10px', marginTop: '2px' },
            text:
              'Consultor(a): ' +
              (consultora === 'Todas' ? DEFAULT_CONSULTORA : consultora),
          }),
          el('div', { className: 'sig-line' }),
          el('div', {
            style: { fontSize: '10px', marginTop: '2px' },
            text: 'Resp. pelo Fechamento',
          })
        )
      )
    );
  }

  function renderGestorView() {
    var filtered = state.entries.filter(function (e) {
      if (state.gDate && e.dataRota !== state.gDate) return false;
      if (
        state.gConsultora !== 'Todas' &&
        normalizeName(e.consultora) !== normalizeName(state.gConsultora)
      ) {
        return false;
      }
      return true;
    });
    var lock = getDateLockStatus(state.gDate, state.entries, state.closedDays);

    var consultoraSet = {};
    consultoraSet[DEFAULT_CONSULTORA] = true;
    state.entries.forEach(function (e) {
      if (e.consultora && e.consultora.trim()) consultoraSet[e.consultora.trim()] = true;
    });
    var consultoraOpts = Object.keys(consultoraSet).sort();

    var clientsForDate = state.routeClients.filter(function (c) {
      return !state.gDate || c.dataRota === state.gDate;
    });

    return el(
      'div',
      { className: 'gestor-wrap' },
      el(
        'div',
        { className: 'gestor-toolbar no-print' },
        el(
          'div',
          { className: 'grid-2' },
          el(
            'div',
            { className: 'field' },
            el('label', { className: 'label', text: 'Data da Rota' }),
            el('input', {
              type: 'date',
              className: 'input-sm mono',
              value: state.gDate,
              onChange: function (e) {
                state.gDate = e.target.value;
                state.gConfirmReopen = false;
                render();
              },
            })
          ),
          el(
            'div',
            { className: 'field' },
            el('label', { className: 'label', text: 'Filtrar por Consultora' }),
            el(
              'select',
              {
                className: 'select-sm',
                onChange: function (e) {
                  state.gConsultora = e.target.value;
                  render();
                },
              },
              el('option', {
                value: 'Todas',
                selected: state.gConsultora === 'Todas',
                text: 'Todas',
              }),
              consultoraOpts.map(function (c) {
                return el('option', {
                  value: c,
                  selected: state.gConsultora === c,
                  text: c,
                });
              })
            )
          )
        ),
        el(
          'div',
          { className: 'toolbar-actions' },
          el('button', {
            type: 'button',
            className: 'btn-sm',
            text: 'Clientes (' + clientsForDate.length + ')',
            onClick: function () {
              state.gShowRoster = !state.gShowRoster;
              render();
            },
          }),
          el('button', {
            type: 'button',
            className: 'btn-sm',
            text: 'PIN da Gestão',
            onClick: function () {
              state.gShowPin = !state.gShowPin;
              render();
            },
          }),
          el('button', {
            type: 'button',
            className: 'btn-sm',
            text: state.isLocalOnly ? 'Conectar Planilha' : 'Link da Jôse',
            onClick: function () {
              state.gShowLink = !state.gShowLink;
              render();
            },
          }),
          el('button', {
            type: 'button',
            className: 'btn-sm',
            text: state.gJustRefreshed ? 'Atualizado ✓' : 'Atualizar Dados',
            onClick: function () {
              syncNow();
              state.gJustRefreshed = true;
              render();
              window.setTimeout(function () {
                state.gJustRefreshed = false;
                render();
              }, 1500);
            },
          }),
          el('button', {
            type: 'button',
            className: 'btn-sm',
            text: 'Google Planilhas (CSV)',
            onClick: function () {
              var hdr = [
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
              var rows = filtered.map(function (e) {
                return [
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
                ];
              });
              var csv =
                '\uFEFF' +
                [hdr]
                  .concat(rows)
                  .map(function (r) {
                    return r
                      .map(function (cell) {
                        return '"' + String(cell).replace(/"/g, '""') + '"';
                      })
                      .join(';');
                  })
                  .join('\n');
              var blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
              var a = document.createElement('a');
              a.href = URL.createObjectURL(blob);
              a.download = 'prestacao-contas-' + state.gDate + '.csv';
              a.click();
            },
          }),
          !lock.locked &&
            filtered.length > 0 &&
            el('button', {
              type: 'button',
              className: 'btn-sm btn-sm-navy',
              text: 'Fechar Dia',
              onClick: async function () {
                state.gError = '';
                try {
                  if (!state.isLocalOnly) {
                    await callAppsScript(state.scriptUrl, {
                      action: 'closeDay',
                      token: state.gestaoToken,
                      dataRota: state.gDate,
                    });
                  }
                  state.closedDays = state.closedDays.concat([
                    { dataRota: state.gDate, fechadoEm: new Date().toISOString() },
                  ]);
                  persistCache();
                } catch (err) {
                  state.gError = err && err.message ? err.message : 'Erro ao fechar o dia na planilha.';
                }
                render();
              },
            }),
          el('button', {
            type: 'button',
            className: 'btn-sm btn-sm-green',
            text: 'Imprimir Relatório / Salvar PDF',
            onClick: function () {
              window.print();
            },
          }),
          !lock.locked &&
            filtered.length > 0 &&
            (!state.gConfirmClear
              ? el('button', {
                  type: 'button',
                  className: 'btn-sm btn-sm-danger',
                  text: 'Limpar Dados de Teste',
                  onClick: function () {
                    state.gConfirmClear = true;
                    render();
                  },
                })
              : el('button', {
                  type: 'button',
                  className: 'btn-sm btn-sm-danger',
                  text: 'Confirmar Limpeza',
                  onClick: async function () {
                    state.gError = '';
                    try {
                      if (!state.isLocalOnly) {
                        await callAppsScript(state.scriptUrl, {
                          action: 'clearDayEntries',
                          token: state.gestaoToken,
                          dataRota: state.gDate,
                        });
                      }
                      state.entries = state.entries.filter(function (e) {
                        return e.dataRota !== state.gDate;
                      });
                      state.gConfirmClear = false;
                      persistCache();
                    } catch (err) {
                      state.gError = err && err.message ? err.message : 'Erro ao limpar dados na planilha.';
                    }
                    render();
                  },
                }))
        ),
        state.gError &&
          el('div', { className: 'alert alert-error', text: state.gError }),
        state.entries.length === 0 &&
          !lock.locked &&
          el(
            'div',
            {
              className: 'box-muted',
              style: {
                flexDirection: 'row',
                justifyContent: 'space-between',
                alignItems: 'center',
              },
            },
            el('span', {
              style: { fontSize: '12px' },
              text: 'Deseja carregar 3 lançamentos de exemplo para testar a folha A4?',
            }),
            el('button', {
              type: 'button',
              className: 'btn-sm btn-sm-dark',
              text: 'Carregar 3 Exemplos Hoje',
              onClick: async function () {
                state.gError = '';
                try {
                  if (state.isLocalOnly) {
                    var today = getTodayISO();
                    state.entries = state.entries.concat([
                      {
                        id: 'seed-1-' + Date.now(),
                        dataRota: today,
                        consultora: DEFAULT_CONSULTORA,
                        codigoCliente: '1042',
                        duplicata: '01/02',
                        nomeCliente: 'Salão Beleza Pura Ltda',
                        pagoPorTerceiro: false,
                        nomePagador: '',
                        tipoRecebimento: 'Nota já Vendida',
                        situacaoTitulo: 'Quitando Tudo',
                        formaPagamento: 'Dinheiro',
                        valor: 245.5,
                        observacao: 'Quitação em espécie.',
                        createdByUid: deviceId,
                      },
                      {
                        id: 'seed-2-' + Date.now(),
                        dataRota: today,
                        consultora: DEFAULT_CONSULTORA,
                        codigoCliente: '1089',
                        duplicata: '02/03',
                        nomeCliente: 'Maria Aparecida Ferreira',
                        pagoPorTerceiro: true,
                        nomePagador: 'João Carlos Ferreira (Esposo)',
                        tipoRecebimento: 'Nota já Vendida',
                        situacaoTitulo: 'Haver',
                        formaPagamento: 'PIX',
                        valor: 180,
                        observacao: 'PIX do esposo; abatimento parcial.',
                        createdByUid: deviceId,
                      },
                      {
                        id: 'seed-3-' + Date.now(),
                        dataRota: today,
                        consultora: DEFAULT_CONSULTORA,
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
                      },
                    ]);
                    persistCache();
                    render();
                  } else {
                    await callAppsScript(state.scriptUrl, {
                      action: 'seedSamples',
                      token: state.gestaoToken,
                      deviceId: deviceId,
                    });
                    await syncNow();
                  }
                } catch (err) {
                  state.gError = err && err.message ? err.message : 'Erro ao carregar exemplos.';
                  render();
                }
              },
            })
          ),
        lock.locked &&
          el(
            'div',
            {
              className: 'alert alert-warning',
              style: {
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              },
            },
            el('span', { text: 'Dia Bloqueado: ' + lock.message }),
            lock.reason === 'closed' &&
              state.gDate >= getTodayISO() &&
              el('button', {
                type: 'button',
                className: 'btn-sm',
                text: 'Reabrir hoje',
                onClick: async function () {
                  state.gError = '';
                  try {
                    if (!state.isLocalOnly) {
                      await callAppsScript(state.scriptUrl, {
                        action: 'reopenDay',
                        token: state.gestaoToken,
                        dataRota: state.gDate,
                      });
                    }
                    state.closedDays = state.closedDays.filter(function (d) {
                      return d.dataRota !== state.gDate;
                    });
                    persistCache();
                  } catch (err) {
                    state.gError = err && err.message ? err.message : 'Erro ao reabrir o dia.';
                  }
                  render();
                },
              })
          ),
        state.gShowLink &&
          el(
            'div',
            { className: 'box-muted' },
            state.isLocalOnly || !state.scriptUrl
              ? el('button', {
                  type: 'button',
                  className: 'btn-sm btn-sm-dark',
                  text: 'Conectar Planilha Google agora',
                  onClick: function () {
                    state.showSetup = true;
                    render();
                  },
                })
              : (function () {
                  var shareLink =
                    window.location.origin +
                    window.location.pathname +
                    '?api=' +
                    encodeURIComponent(state.scriptUrl);
                  return [
                    el('input', {
                      type: 'text',
                      readOnly: true,
                      className: 'input-sm mono',
                      value: shareLink,
                      onClick: function (e) {
                        e.target.select();
                      },
                    }),
                    el(
                      'div',
                      { className: 'toolbar-actions' },
                      el('button', {
                        type: 'button',
                        className: 'btn-sm btn-sm-green',
                        text: state.gCopiedLink
                          ? 'Link da Jôse Copiado!'
                          : 'Copiar Link Pronto para a Jôse',
                        onClick: function () {
                          if (navigator.clipboard && navigator.clipboard.writeText) {
                            navigator.clipboard
                              .writeText(shareLink)
                              .then(function () {
                                state.gCopiedLink = true;
                                render();
                                window.setTimeout(function () {
                                  state.gCopiedLink = false;
                                  render();
                                }, 2000);
                              })
                              .catch(function () {});
                          }
                        },
                      }),
                      el('button', {
                        type: 'button',
                        className: 'btn-sm',
                        text: 'Trocar URL da Planilha',
                        onClick: function () {
                          state.showSetup = true;
                          render();
                        },
                      })
                    ),
                  ];
                })()
          ),
        state.gShowPin &&
          el(
            'form',
            {
              className: 'box-muted',
              onSubmit: async function (e) {
                e.preventDefault();
                state.gError = '';
                var np = state.gNewPin.trim();
                if (np.length < 4 || np.length > 20) {
                  state.gPinNotice = 'PIN deve ter entre 4 e 20 caracteres.';
                  render();
                  return;
                }
                try {
                  if (state.isLocalOnly) {
                    localStorage.setItem(KEYS.localPin, await hashLocalPin(np));
                  } else {
                    await callAppsScript(state.scriptUrl, {
                      action: 'changeGestaoPin',
                      token: state.gestaoToken,
                      newPin: np,
                    });
                  }
                  state.gNewPin = '';
                  state.gPinNotice = 'Novo PIN salvo!';
                } catch (err) {
                  state.gPinNotice = '';
                  state.gError = err && err.message ? err.message : 'Erro ao salvar novo PIN.';
                }
                render();
              },
            },
            el('strong', { style: { fontSize: '12px' }, text: 'Alterar PIN da Gestão' }),
            el(
              'div',
              { className: 'toolbar-actions' },
              el('input', {
                type: 'password',
                className: 'input-sm mono',
                placeholder: 'Novo PIN (mín. 4 dígitos)',
                value: state.gNewPin,
                onInput: function (e) {
                  state.gNewPin = e.target.value;
                },
              }),
              el('button', {
                type: 'submit',
                className: 'btn-sm btn-sm-navy',
                text: 'Salvar Novo PIN',
              })
            ),
            state.gPinNotice &&
              el('small', { style: { color: '#047857' }, text: state.gPinNotice })
          ),
        state.gShowRoster &&
          el(
            'form',
            {
              className: 'box-muted',
              onSubmit: async function (e) {
                e.preventDefault();
                state.gError = '';
                var lines = state.gBulkText
                  .split(/\r?\n/)
                  .map(function (l) {
                    var t = l.trim();
                    if (!t) return null;
                    var m = t.match(/^(\d+)\s*[-–;,\t|]\s*(.+)$/);
                    return m
                      ? { codigoCliente: m[1].trim(), nomeCliente: m[2].trim() }
                      : { codigoCliente: '', nomeCliente: t };
                  })
                  .filter(Boolean);
                if (!lines.length) return;

                var sim = state.routeClients.slice();
                var resolved = lines.map(function (c) {
                  var code =
                    c.codigoCliente ||
                    resolveClientCode(c.nomeCliente, sim, state.entries).code;
                  sim.push({
                    id: 'tmp-' + sim.length,
                    dataRota: state.gDate,
                    consultora: state.gRosterConsultora,
                    codigoCliente: code,
                    nomeCliente: c.nomeCliente,
                  });
                  return { codigoCliente: code, nomeCliente: c.nomeCliente };
                });

                try {
                  if (state.isLocalOnly) {
                    var ts = Date.now();
                    resolved.forEach(function (c, i) {
                      state.routeClients.push({
                        id: 'cli-' + ts + '-' + i,
                        dataRota: state.gDate,
                        consultora: state.gRosterConsultora,
                        codigoCliente: c.codigoCliente,
                        nomeCliente: c.nomeCliente,
                      });
                    });
                    persistCache();
                  } else {
                    await callAppsScript(state.scriptUrl, {
                      action: 'addRouteClients',
                      token: state.gestaoToken,
                      dataRota: state.gDate,
                      consultora: state.gRosterConsultora,
                      clients: resolved,
                    });
                    await syncNow();
                  }
                  state.gBulkText = '';
                  state.gRosterNotice =
                    resolved.length + ' cliente(s) adicionado(s) com código automático!';
                } catch (err) {
                  state.gError = err && err.message ? err.message : 'Erro ao enviar clientes para a planilha.';
                }
                render();
              },
            },
            el('strong', {
              style: { fontSize: '12px' },
              text: 'Lançar Clientes na Planilha (1 nome por linha)',
            }),
            el('textarea', {
              className: 'textarea mono',
              placeholder: 'Salão Beleza Pura Ltda\n1089 - Maria Aparecida Ferreira',
              value: state.gBulkText,
              onInput: function (e) {
                state.gBulkText = e.target.value;
              },
            }),
            el('button', {
              type: 'submit',
              className: 'btn-sm btn-sm-dark',
              text: 'Carregar na Planilha',
            }),
            state.gRosterNotice &&
              el('small', {
                style: { color: '#047857' },
                text: state.gRosterNotice,
              })
          )
      ),
      renderA4Sheet(filtered, state.gDate, state.gConsultora, lock, true)
    );
  }

  function renderDuplicateModal() {
    if (!state.pendingDuplicate) return null;
    var d = state.pendingDuplicate;
    return el(
      'div',
      { className: 'modal-backdrop no-print' },
      el(
        'div',
        { className: 'modal-box' },
        el('div', {
          className: 'modal-header',
          text: 'Possível Lançamento Duplicado',
        }),
        el(
          'div',
          { className: 'modal-body' },
          el('div', {
            text:
              'Já existe lançamento semelhante para ' +
              d.payload.nomeCliente +
              ' (' +
              formatBRL(d.payload.valor) +
              '):',
          }),
          d.matches.map(function (m) {
            return el('div', {
              className: 'alert alert-warning',
              text:
                m.reason +
                ' [' +
                m.entry.formaPagamento +
                ' · ' +
                formatBRL(m.entry.valor) +
                ']',
            });
          }),
          el(
            'div',
            { className: 'modal-actions' },
            el('button', {
              type: 'button',
              className: 'btn-sm',
              style: { flex: 1 },
              text: 'Voltar e Revisar',
              onClick: function () {
                state.pendingDuplicate = null;
                render();
              },
            }),
            el('button', {
              type: 'button',
              className: 'btn-sm btn-sm-dark',
              style: { flex: 1 },
              text: 'Confirmar Mesmo Assim',
              onClick: function () {
                commitEntry(d.payload);
              },
            })
          )
        )
      )
    );
  }

  function render() {
    var root = document.getElementById('app');
    if (!root) return;
    root.textContent = '';

    if ((!state.scriptUrl && !state.isLocalOnly) || state.showSetup) {
      root.appendChild(renderSetupScreen());
      return;
    }

    if (
      !state.profileRole ||
      (state.profileRole === 'gestao' && !state.gestaoToken)
    ) {
      root.appendChild(renderProfileSelect());
      return;
    }

    var isGestao = state.profileRole === 'gestao' && Boolean(state.gestaoToken);

    var topbar = el(
      'nav',
      { className: 'topbar no-print' },
      el(
        'div',
        { className: 'topbar-brand' },
        el('span', { className: 'idnari serif-brand', text: 'IDNARI' }),
        el('span', { text: '/ JMF' }),
        !isGestao &&
          el('span', {
            style: { fontWeight: '400', color: '#a3a3a3' },
            text: '· Consultora Jôse',
          })
      ),
      isGestao &&
        el(
          'div',
          { className: 'topbar-tabs' },
          el('button', {
            type: 'button',
            className:
              'tab-btn' + (state.activeView === 'gestor' ? ' active' : ''),
            text: 'Visão Patrão / Gestor',
            onClick: function () {
              state.activeView = 'gestor';
              render();
            },
          }),
          el('button', {
            type: 'button',
            className:
              'tab-btn' + (state.activeView === 'consultora' ? ' active' : ''),
            text: 'Visão Consultora',
            onClick: function () {
              state.activeView = 'consultora';
              render();
            },
          })
        ),
      el(
        'div',
        { className: 'topbar-actions' },
        el('button', {
          type: 'button',
          className: 'btn-outline-dark',
          text: 'Trocar Usuário',
          onClick: function () {
            if (!state.isLocalOnly && state.scriptUrl && state.gestaoToken) {
              callAppsScript(state.scriptUrl, {
                action: 'logoutGestao',
                token: state.gestaoToken,
              }).catch(function () {});
            }
            state.gestaoToken = null;
            state.profileRole = null;
            localStorage.removeItem(KEYS.profileRole);
            state.showPinForm = false;
            render();
          },
        })
      )
    );
    root.appendChild(topbar);

    if (!state.isOnline || state.pendingOps.length > 0) {
      root.appendChild(
        el('div', {
          className:
            'status-banner no-print' + (state.isOnline ? ' syncing' : ''),
          text: !state.isOnline
            ? 'Modo Offline — Os lançamentos serão sincronizados com a planilha quando a internet voltar.'
            : 'Sincronizando ' +
              state.pendingOps.length +
              ' lançamento(s) com a planilha...',
        })
      );
    }

    if (!isGestao || state.activeView === 'consultora') {
      root.appendChild(renderConsultoraView(isGestao));
    } else {
      root.appendChild(renderGestorView());
    }

    var dupModal = renderDuplicateModal();
    if (dupModal) root.appendChild(dupModal);
  }

  // ---------- Startup ----------
  window.addEventListener('online', function () {
    state.isOnline = true;
    render();
    syncNow();
  });
  window.addEventListener('offline', function () {
    state.isOnline = false;
    render();
  });

  if (state.isLocalOnly) {
    state.pinClaimed = Boolean(localStorage.getItem(KEYS.localPin));
  } else if (state.scriptUrl && navigator.onLine) {
    callAppsScript(state.scriptUrl, { action: 'ping' })
      .then(function (res) {
        state.pinClaimed = Boolean(res.pinClaimed);
        render();
      })
      .catch(function () {});
  }

  render();
  syncNow();
})();
