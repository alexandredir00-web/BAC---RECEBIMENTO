export type PaymentMethod =
  | 'Dinheiro'
  | 'PIX'
  | 'Cartão de Débito'
  | 'Cartão de Crédito';

export const PAYMENT_METHODS: PaymentMethod[] = [
  'Dinheiro',
  'PIX',
  'Cartão de Débito',
  'Cartão de Crédito',
];

export type ReceiptOrigin = 'Nota já Vendida' | 'Venda Feita no Dia';

export const RECEIPT_ORIGINS: ReceiptOrigin[] = [
  'Nota já Vendida',
  'Venda Feita no Dia',
];

export type SettlementStatus = 'Quitando Tudo' | 'Haver';

export const SETTLEMENT_STATUSES: SettlementStatus[] = [
  'Quitando Tudo',
  'Haver',
];

export interface RouteClientItem {
  id: string;
  dataRota: string;
  consultora: string;
  codigoCliente: string;
  nomeCliente: string;
  createdByUid?: string;
}

export interface RouteEntry {
  id: string;
  dataRota: string; // YYYY-MM-DD
  consultora: string;
  codigoCliente: string;
  duplicata: string;
  nomeCliente: string; // Cliente titular para baixa do título
  pagoPorTerceiro: boolean;
  nomePagador: string; // Nome de quem efetivamente pagou (quando terceiro)
  tipoRecebimento: ReceiptOrigin;
  situacaoTitulo: SettlementStatus;
  avaria?: boolean; // Título de avaria que não será faturado
  formaPagamento: PaymentMethod;
  valor: number;
  observacao: string;
  createdByUid?: string;
  criadoEm: string;
  hasPendingWrites?: boolean;
}

export type NewRouteEntryPayload = Omit<
  RouteEntry,
  'id' | 'criadoEm' | 'createdByUid' | 'hasPendingWrites'
>;

export interface ClosedDayInfo {
  dataRota: string;
  fechadoEm: string;
  closedByUid?: string;
}

export interface SavedReportRecord {
  id: string;
  date1: string; // YYYY-MM-DD
  date2: string; // YYYY-MM-DD (igual a date1 se relatório de 1 dia)
  consultora: string;
  entryCount: number;
  totalAmount: number;
  createdAt: string;
  printedAt?: string;
}

export interface SimilarEntryMatch {
  entry: RouteEntry;
  reason: string;
}

export type UserProfileRole = 'jose' | 'gestao';
export type AppView = 'consultora' | 'gestor';
