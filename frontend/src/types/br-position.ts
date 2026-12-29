/** `null` is "not informed", never zero. */
export interface BrValuation {
  valuationDate: string;
  grossBalance: number | null;
  netBalance: number | null;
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
  isAggregate: boolean;
  interestReceived: number | null;
  valuation: BrValuation | null;
}

export interface BrOpeningRowData {
  applicationDate?: string | null;
  integralisationDate?: string | null;
  amount?: number | null;
  quantity?: number | null;
  purchaseCosts?: number | null;
  grossBalance?: number | null;
  netBalance?: number | null;
}

export interface BrOpeningLoadData {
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

export interface BrBalancesData {
  valuationDate: string;
  rows: { applicationId: string; grossBalance: number | null; netBalance: number | null }[];
}

/** A purchase replayed from its movements. */
export interface BrLot {
  id: string;
  loadId: string | null;
  applicationDate: string | null;
  cost: number | null;
  principal: number | null;
  quantity: number | null;
  closed: boolean;
  grossBalance: number | null;
  netBalance: number | null;
  balanceDate: string | null;
  /** A later movement changed the position the balance describes. */
  stale: boolean;
}

export interface BrSummary {
  invested: number | null;
  principal: number | null;
  netBalance: number | null;
  grossBalance: number | null;
  received: number | null;
  taxes: number;
  fees: number;
  onRedemption: number | null;
  grossProfit: number | null;
  netProfit: number | null;
  totalPercent: number | null;
  yearlyPercent: number | null;
  missing: 'amount' | 'netBalance' | null;
}

export interface BrPortfolioTitle {
  assetId: string;
  accountId: string;
  lots: BrLot[];
  summary: BrSummary;
}

export const BR_MOVEMENT_TYPES = [
  'BUY',
  'INTEREST',
  'AMORTISATION',
  'REDEMPTION',
  'MATURITY',
  'FEE',
  'COME_COTAS',
] as const;
export type BrMovementType = (typeof BR_MOVEMENT_TYPES)[number];

export interface BrPortfolioEvent {
  id: string;
  assetId: string;
  accountId: string;
  eventType: BrMovementType;
  tradeDate: string;
  gross: number;
  incomeTax: number;
  iof: number;
  fees: number;
  note: string | null;
  reversed: boolean;
}

export interface BrPortfolio {
  titles: BrPortfolioTitle[];
  events: BrPortfolioEvent[];
  totals: {
    invested: number | null;
    grossProfit: number | null;
    netProfit: number | null;
    knownNetProfit: number;
    totalPercent: number | null;
    yearlyPercent: number | null;
    taxesAndFees: number | null;
    incompleteTitles: number;
  };
}

export interface BrEventData {
  assetId: string;
  accountId: string;
  eventType: BrMovementType;
  tradeDate: string;
  gross?: number | null;
  incomeTax?: number | null;
  iof?: number | null;
  fees?: number | null;
  principal?: number | null;
  quantity?: number | null;
  balanceLeft?: number | null;
  redeemedAll?: boolean;
  applicationId?: string | null;
  integralisationDate?: string | null;
}

export interface BrEventEffect {
  principal: number | null;
  quantity: number | null;
  received: number;
}

export interface BrEventPreview {
  before: BrEventEffect;
  after: BrEventEffect;
  cash: number;
  principalBack: number | null;
  profit: number | null;
  closes: number;
  duplicate: boolean;
}
