import {
  ClosedDayInfo,
  NewRouteEntryPayload,
  RouteClientItem,
  RouteEntry,
  UserProfileRole,
} from '../types';

const DEFAULT_APPS_SCRIPT_URL =
  'https://script.google.com/macros/s/AKfycbxB5e3sZ5Ybf1jlNhhFIgWQkjKfrLgJnGUD9RcXz0UQ3J1U4CNHSBgxtfEeHfHkhguW/exec';

const APPS_SCRIPT_URL_KEY = 'idnari_jmf_apps_script_url_v1';
const LOCAL_MODE_KEY = 'idnari_jmf_local_mode_v1';
const DEVICE_ID_KEY = 'idnari_jmf_device_id_v1';
const SNAPSHOT_CACHE_KEY = 'idnari_jmf_snapshot_cache_v1';
const PENDING_OPS_KEY = 'idnari_jmf_pending_ops_v1';
const LOCAL_PIN_KEY = 'idnari_jmf_local_pin_v1';

export type PendingOperation =
  | {
      opId: string;
      action: 'addEntry';
      entry: NewRouteEntryPayload & { id: string; criadoEm: string };
    }
  | {
      opId: string;
      action: 'deleteEntry';
      id: string;
    };

export interface SyncSnapshot {
  entries: RouteEntry[];
  routeClients: RouteClientItem[];
  closedDays: ClosedDayInfo[];
  pinClaimed?: boolean;
}

export function isValidAppsScriptUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'https:') return false;
    return (
      parsed.hostname === 'script.google.com' &&
      parsed.pathname.startsWith('/macros/s/') &&
      parsed.pathname.endsWith('/exec')
    );
  } catch {
    return false;
  }
}

export function getOrCreateDeviceId(): string {
  try {
    const existing = localStorage.getItem(DEVICE_ID_KEY);
    if (existing && existing.trim()) return existing;
    const generated =
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? `dev-${crypto.randomUUID()}`
        : `dev-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(DEVICE_ID_KEY, generated);
    return generated;
  } catch {
    return `dev-${Date.now()}`;
  }
}

export function initializeAppsScriptUrlFromQuery(): string {
  try {
    const params = new URLSearchParams(window.location.search);
    const apiParam = params.get('api');
    if (apiParam && isValidAppsScriptUrl(apiParam)) {
      const cleaned = apiParam.trim();
      localStorage.setItem(APPS_SCRIPT_URL_KEY, cleaned);
      localStorage.removeItem(LOCAL_MODE_KEY);
      params.delete('api');
      const nextSearch = params.toString();
      const nextUrl =
        window.location.pathname +
        (nextSearch ? `?${nextSearch}` : '') +
        window.location.hash;
      window.history.replaceState({}, '', nextUrl);
      return cleaned;
    }
  } catch {
    // Ignore URL errors
  }

  return loadSavedAppsScriptUrl();
}

export function loadSavedAppsScriptUrl(): string {
  try {
    const stored = localStorage.getItem(APPS_SCRIPT_URL_KEY);
    if (stored && isValidAppsScriptUrl(stored)) return stored;
  } catch {
    // Ignore storage errors
  }
  const envUrl = String(import.meta.env.VITE_APPS_SCRIPT_URL || '').trim();
  if (envUrl && isValidAppsScriptUrl(envUrl)) return envUrl;
  return DEFAULT_APPS_SCRIPT_URL;
}

export function saveAppsScriptUrl(url: string): void {
  try {
    const trimmed = url.trim();
    if (!trimmed) {
      localStorage.removeItem(APPS_SCRIPT_URL_KEY);
    } else if (isValidAppsScriptUrl(trimmed)) {
      localStorage.setItem(APPS_SCRIPT_URL_KEY, trimmed);
      localStorage.removeItem(LOCAL_MODE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function loadLocalModeEnabled(): boolean {
  try {
    return localStorage.getItem(LOCAL_MODE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setLocalModeEnabled(enabled: boolean): void {
  try {
    if (enabled) {
      localStorage.setItem(LOCAL_MODE_KEY, 'true');
    } else {
      localStorage.removeItem(LOCAL_MODE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function buildShareLinkForConsultora(scriptUrl: string): string {
  const base = `${window.location.origin}${window.location.pathname}`;
  return `${base}?app=jose&api=${encodeURIComponent(scriptUrl.trim())}`;
}

export function loadCachedSnapshot(): SyncSnapshot {
  try {
    const raw = localStorage.getItem(SNAPSHOT_CACHE_KEY);
    if (!raw) return { entries: [], routeClients: [], closedDays: [] };
    const parsed = JSON.parse(raw) as Partial<SyncSnapshot>;
    return {
      entries: Array.isArray(parsed.entries) ? parsed.entries : [],
      routeClients: Array.isArray(parsed.routeClients)
        ? parsed.routeClients
        : [],
      closedDays: Array.isArray(parsed.closedDays) ? parsed.closedDays : [],
      pinClaimed: parsed.pinClaimed,
    };
  } catch {
    return { entries: [], routeClients: [], closedDays: [] };
  }
}

export function saveCachedSnapshot(snapshot: SyncSnapshot): void {
  try {
    localStorage.setItem(SNAPSHOT_CACHE_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadPendingOps(): PendingOperation[] {
  try {
    const raw = localStorage.getItem(PENDING_OPS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function savePendingOps(ops: PendingOperation[]): void {
  try {
    localStorage.setItem(PENDING_OPS_KEY, JSON.stringify(ops));
  } catch {
    // Ignore storage quota errors
  }
}

async function hashLocalPin(pin: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const data = new TextEncoder().encode(`idnari-jmf-local:${pin}`);
    const digest = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return pin;
}

export function getLocalOnlyPinClaimed(): boolean {
  try {
    return Boolean(localStorage.getItem(LOCAL_PIN_KEY));
  } catch {
    return false;
  }
}

export async function claimOrVerifyLocalOnlyPin(pin: string): Promise<boolean> {
  try {
    const hashed = await hashLocalPin(pin);
    const existing = localStorage.getItem(LOCAL_PIN_KEY);
    if (!existing) {
      localStorage.setItem(LOCAL_PIN_KEY, hashed);
      return true;
    }
    return existing === hashed;
  } catch {
    return false;
  }
}

export async function updateLocalOnlyPin(newPin: string): Promise<void> {
  try {
    const hashed = await hashLocalPin(newPin);
    localStorage.setItem(LOCAL_PIN_KEY, hashed);
  } catch {
    // Ignore
  }
}

export async function callAppsScript<T extends { ok?: boolean; error?: string }>(
  scriptUrl: string,
  payload: Record<string, unknown>
): Promise<T> {
  if (!isValidAppsScriptUrl(scriptUrl)) {
    throw new Error('URL do Google Apps Script inválida.');
  }

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 20000);

  try {
    const response = await fetch(scriptUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify(payload),
      redirect: 'follow',
      signal: controller.signal,
    });

    const text = await response.text();
    let data: T;
    try {
      data = JSON.parse(text) as T;
    } catch {
      if (text.includes('accounts.google.com') || text.includes('ServiceLogin')) {
        throw new Error(
          'Permissão negada no Apps Script: altere "Quem pode acessar" para "Qualquer pessoa".'
        );
      }
      throw new Error(
        `Resposta inválida do Google Apps Script (HTTP ${response.status}). Verifique a implantação.`
      );
    }

    if (data && data.ok === false) {
      throw new Error(data.error || 'Erro retornado pela planilha.');
    }
    return data;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('Tempo esgotado (20s) ao conectar com a planilha.');
    }
    throw err;
  } finally {
    window.clearTimeout(timeout);
  }
}

export async function pingAppsScript(scriptUrl: string): Promise<{
  ok: boolean;
  pinClaimed: boolean;
}> {
  return callAppsScript<{ ok: boolean; pinClaimed: boolean }>(scriptUrl, {
    action: 'ping',
  });
}

export async function syncWithAppsScript(
  scriptUrl: string,
  role: UserProfileRole,
  deviceId: string,
  token: string | null
): Promise<SyncSnapshot & { ok: boolean; pinClaimed: boolean }> {
  return callAppsScript<SyncSnapshot & { ok: boolean; pinClaimed: boolean }>(
    scriptUrl,
    {
      action: 'sync',
      role,
      deviceId,
      token: role === 'gestao' ? token : undefined,
    }
  );
}
