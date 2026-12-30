/** `null` is "not informed", never zero. */
export interface BrValuation {
  valuationDate: string;
  grossBalance: number | null;
  netBalance: number | null;
  incomeTax: number | null;
  iof: number | null;
  custodyFee: number | null;
}

export interface BrPosition {
  id: string;
  loadId: string | null;
  assetId: string;
  accountId: string;
  applicationDate: string | null;
  integralisationDate: string | null;
  amount: number | null;
  quantity: number | null;
  purchaseCosts: number | null;
  contractedRate: number | null;
  isAggregate: boolean;
  referenceDate: string | null;
  interestReceived: number | null;
  valuation: BrValuation | null;
}

export interface BrOpeningRowData {
  applicationId?: string;
  applicationDate?: string | null;
  integralisationDate?: string | null;
  amount?: number | null;
  quantity?: number | null;
  purchaseCosts?: number | null;
  grossBalance?: number | null;
  netBalance?: number | null;
  incomeTax?: number | null;
  iof?: number | null;
  custodyFee?: number | null;
  contractedRate?: number | null;
}

export interface BrOpeningLoadData {
  replacesLoadId?: string;
  assetId: string;
  accountId: string;
  referenceDate: string;
  isAggregate: boolean;
  interestReceived: number | null;
  rows: BrOpeningRowData[];
}

export interface BrOpeningPreview {
  rows: Required<BrOpeningRowData>[];
  totals: {
    count: number;
    amount: number | null;
    grossBalance: number | null;
    netBalance: number | null;
  };
  likelyDuplicates: number[];
}

export interface BrMovement {
  id: string;
  assetId: string;
  accountId: string;
  eventType: 'BUY' | 'INTEREST' | 'AMORTISATION' | 'REDEMPTION' | 'MATURITY' | 'FEE' | 'COME_COTAS';
  tradeDate: string;
  gross: number;
  incomeTax: number;
  iof: number;
  fees: number;
  quantity: number | null;
  reversed: boolean;
}

export type BrMovementType = BrMovement['eventType'];

export interface BrMovementData {
  assetId: string;
  accountId: string;
  eventType: BrMovementType;
  tradeDate: string;
  gross?: number;
  incomeTax?: number;
  iof?: number;
  fees?: number;
  principal?: number;
  quantity?: number;
  quotaValue?: number;
  balanceLeft?: number;
  redeemedAll?: boolean;
  applicationId?: string;
  integralisationDate?: string;
  contractedRate?: number;
  balanceGross?: number;
  balanceNet?: number;
  /** Absent records history only: no account money moves. */
  cashAccountId?: string;
  note?: string;
}

export interface BrMovementEffect {
  principal: number | null;
  quantity: number | null;
  received: number;
}

export interface BrMovementPreview {
  before: BrMovementEffect;
  after: BrMovementEffect;
  cash: number;
  incomeTax: number;
  incomeTaxEstimated: boolean;
  duplicate: boolean;
}

/** One title in one account, as the server computed it. */
export interface BrPortfolioTitle {
  assetId: string;
  accountId: string;
  lots: { id: string; quantity: number | null; closed: boolean }[];
  /** `null` while a purchase has no current balance. */
  summary: { grossBalance: number | null };
}

export interface BrBalancesData {
  valuationDate: string;
  rows: {
    applicationId: string;
    grossBalance: number | null;
    netBalance: number | null;
    incomeTax: number | null;
    iof: number | null;
    custodyFee: number | null;
  }[];
  /** Funds informed by their quota value alone. */
  funds?: { assetId: string; accountId: string; quotaValue: number }[];
}
