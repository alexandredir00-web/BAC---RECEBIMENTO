import {
  ClosedDayInfo,
  NewRouteEntryPayload,
  RouteClientItem,
  RouteEntry,
  SavedReportRecord,
  SimilarEntryMatch,
} from '../types';

export const CONSULTORA_STORAGE_KEY = 'idnari_jmf_consultora_nome_v2';
export const DEFAULT_CONSULTORA_NAME = 'JÔSE BARBOSA';

export function getTodayISO(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function addDaysISO(isoDate: string, deltaDays: number): string {
  if (!isoDate) return getTodayISO();
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return isoDate;
  const dt = new Date(parts[0], parts[1] - 1, parts[2] + deltaDays);
  const year = dt.getFullYear();
  const month = String(dt.getMonth() + 1).padStart(2, '0');
  const day = String(dt.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatDateBR(isoDate: string): string {
  if (!isoDate) return '--/--/----';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

const brlFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatBRL(value: number): string {
  return brlFormatter.format(Number.isFinite(value) ? value : 0);
}

export function normalizeName(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

/**
 * Resolve o código do cliente a partir do nome lançado:
 * 1. Busca na lista pré-carregada da rota ou no histórico de lançamentos.
 * 2. Se for cliente novo sem código cadastrado, gera o próximo código numérico sequencial.
 */
export function resolveClientCodeFromName(
  nomeCliente: string,
  routeClients: RouteClientItem[],
  entries: RouteEntry[]
): { code: string; isExisting: boolean } {
  const target = normalizeName(nomeCliente);
  if (!target) return { code: '', isExisting: false };

  for (const client of routeClients) {
    if (
      normalizeName(client.nomeCliente) === target &&
      client.codigoCliente.trim()
    ) {
      return { code: client.codigoCliente.trim(), isExisting: true };
    }
  }

  for (const entry of entries) {
    if (
      normalizeName(entry.nomeCliente) === target &&
      entry.codigoCliente.trim()
    ) {
      return { code: entry.codigoCliente.trim(), isExisting: true };
    }
  }

  let maxNumeric = 1000;
  for (const client of routeClients) {
    const num = parseInt(client.codigoCliente, 10);
    if (Number.isFinite(num) && num > maxNumeric) maxNumeric = num;
  }
  for (const entry of entries) {
    const num = parseInt(entry.codigoCliente, 10);
    if (Number.isFinite(num) && num > maxNumeric) maxNumeric = num;
  }

  return { code: String(maxNumeric + 1), isExisting: false };
}

/**
 * Verifica se a data está bloqueada para novos lançamentos ou alterações.
 */
export function getDateLockStatus(
  dataRota: string,
  entries: RouteEntry[],
  closedDays: ClosedDayInfo[]
): {
  locked: boolean;
  reason: 'closed' | 'past_with_entries' | null;
  message: string;
} {
  if (!dataRota) {
    return { locked: false, reason: null, message: '' };
  }

  const isClosed = closedDays.some((d) => d.dataRota === dataRota);
  if (isClosed) {
    return {
      locked: true,
      reason: 'closed',
      message: `O relatório do dia ${formatDateBR(dataRota)} já foi fechado e bloqueado. Não é permitido lançar ou alterar dados nesta data.`,
    };
  }

  const today = getTodayISO();
  const hasEntriesOnDate = entries.some((e) => e.dataRota === dataRota);
  if (dataRota < today && hasEntriesOnDate) {
    return {
      locked: true,
      reason: 'past_with_entries',
      message: `O dia ${formatDateBR(dataRota)} já teve lançamentos em data anterior e foi encerrado automaticamente. Não é permitido lançar novamente no mesmo dia já lançado.`,
    };
  }

  return { locked: false, reason: null, message: '' };
}

/**
 * Detecta possíveis lançamentos duplicados ou muito semelhantes no mesmo dia.
 */
export function findSimilarEntries(
  candidate: NewRouteEntryPayload,
  existingEntries: RouteEntry[]
): SimilarEntryMatch[] {
  const matches: SimilarEntryMatch[] = [];
  const candidateName = normalizeName(candidate.nomeCliente);
  const candidateCode = candidate.codigoCliente.trim();
  const candidateDup = normalizeName(candidate.duplicata);

  for (const entry of existingEntries) {
    if (entry.dataRota !== candidate.dataRota) continue;

    const sameName =
      candidateName.length > 0 &&
      normalizeName(entry.nomeCliente) === candidateName;
    const sameCode =
      candidateCode.length > 0 && entry.codigoCliente.trim() === candidateCode;
    const sameClient = sameName || sameCode;
    const sameAmount = Math.abs(entry.valor - candidate.valor) < 0.01;
    const samePayment = entry.formaPagamento === candidate.formaPagamento;
    const sameDup =
      candidateDup.length > 0 && normalizeName(entry.duplicata) === candidateDup;

    if (sameClient && sameAmount && samePayment) {
      matches.push({
        entry,
        reason:
          'Cliente, valor e forma de pagamento idênticos aos de um lançamento já feito hoje.',
      });
      continue;
    }

    if (sameClient && sameAmount) {
      matches.push({
        entry,
        reason: 'Mesma cliente e exatamente o mesmo valor já lançados hoje.',
      });
      continue;
    }

    if (sameClient && sameDup) {
      matches.push({
        entry,
        reason: `Mesma cliente e duplicata (${entry.duplicata}) já lançadas hoje.`,
      });
      continue;
    }

    if (sameClient) {
      matches.push({
        entry,
        reason: 'Esta cliente já possui um recebimento lançado na data de hoje.',
      });
      continue;
    }

    if (
      sameAmount &&
      samePayment &&
      candidate.pagoPorTerceiro &&
      entry.pagoPorTerceiro &&
      normalizeName(entry.nomePagador) === normalizeName(candidate.nomePagador)
    ) {
      matches.push({
        entry,
        reason:
          'Mesmo valor, forma de pagamento e pagador terceiro já lançados hoje.',
      });
    }
  }

  return matches;
}

export const PROFILE_ROLE_STORAGE_KEY = 'idnari_jmf_perfil_usuario_v2';

export function loadSavedProfileRole(): 'jose' | 'gestao' | null {
  try {
    const val = localStorage.getItem(PROFILE_ROLE_STORAGE_KEY);
    if (val === 'jose' || val === 'gestao') return val;
    return null;
  } catch {
    return null;
  }
}

export function saveProfileRole(role: 'jose' | 'gestao' | null): void {
  try {
    if (role === null) {
      localStorage.removeItem(PROFILE_ROLE_STORAGE_KEY);
    } else {
      localStorage.setItem(PROFILE_ROLE_STORAGE_KEY, role);
    }
  } catch {
    // Ignore storage errors
  }
}

export function loadSavedConsultora(): string {
  try {
    const stored = localStorage.getItem(CONSULTORA_STORAGE_KEY);
    return stored && stored.trim() ? stored : DEFAULT_CONSULTORA_NAME;
  } catch {
    return DEFAULT_CONSULTORA_NAME;
  }
}

export function saveConsultoraName(name: string): void {
  try {
    localStorage.setItem(CONSULTORA_STORAGE_KEY, name);
  } catch {
    // Ignore storage errors
  }
}

const SAVED_REPORTS_KEY = 'idnari_jmf_saved_reports_v1';

export function loadSavedReports(): SavedReportRecord[] {
  try {
    const raw = localStorage.getItem(SAVED_REPORTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (r): r is SavedReportRecord =>
        Boolean(r && typeof r.id === 'string' && typeof r.date1 === 'string')
    );
  } catch {
    return [];
  }
}

export function upsertSavedReport(
  report: SavedReportRecord
): SavedReportRecord[] {
  const existing = loadSavedReports();
  const key = `${report.date1}|${report.date2}|${normalizeName(report.consultora)}`;
  const filtered = existing.filter(
    (r) => `${r.date1}|${r.date2}|${normalizeName(r.consultora)}` !== key
  );
  const next = [report, ...filtered].slice(0, 120);
  try {
    localStorage.setItem(SAVED_REPORTS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

export function deleteSavedReport(id: string): SavedReportRecord[] {
  const next = loadSavedReports().filter((r) => r.id !== id);
  try {
    localStorage.setItem(SAVED_REPORTS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}
