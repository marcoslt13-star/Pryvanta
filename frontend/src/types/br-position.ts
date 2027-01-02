import type { BrProduct } from './br-asset';
/** `null` is "not informed", never zero. */
export interface BrValuation {
  valuationDate: string;
  grossBalance: number | null;
  netBalance: number | null;
  incomeTax: number | null;
  iof: number | null;
  custodyFee: number | null;
  /** TREASURY: worked out from the published price; net and taxes are estimates. */
  source?: 'INFORMED' | 'TREASURY';
}

export type BrTreasurySkip = 'terms' | 'quantity' | 'notListed' | 'beforePurchase' | 'informed';

export interface BrTreasuryRow {
  applicationId: string;
  accountId: string;
  assetName: string;
  currencyCode: string;
  applicationDate: string | null;
  quantity: number | null;
  price: number | null;
  previousGross: number | null;
  previousDate: string | null;
  figures: {
    gross: number;
    incomeTax: number | null;
    iof: number | null;
    custodyFee: number | null;
    net: number | null;
  } | null;
  skipped: BrTreasurySkip | null;
}

export interface BrTreasuryPlan {
  priceDate: string | null;
  rows: BrTreasuryRow[];
  /** The price file is still arriving: ask again. */
  pending?: boolean;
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
  /** The newest balance the user informed: what a correction starts from. */
  informedValuation?: BrValuation | null;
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
  /** Funds: the quota value, and the totals copied from the statement. */
  funds?: {
    assetId: string;
    accountId: string;
    quotaValue: number;
    grossBalance?: number | null;
    netBalance?: number | null;
  }[];
}

/** A balance entered for a fund on a date, which can be changed or removed. */
export interface BrFundBalance {
  assetId: string;
  accountId: string;
  valuationDate: string;
  grossBalance: number | null;
  netBalance: number | null;
}

export type BrIncomeGap = 'balance' | 'rate' | 'cdi' | 'ipca' | 'selic' | 'date' | 'iof' | 'tax';

/** What one title yields in a month (specification 13). */
export interface BrMonthlyIncome {
  assetId: string;
  accountId: string;
  name: string;
  product: BrProduct | null;
  currencyCode: string;
  basis: 'REALIZED' | 'FORECAST';
  amount: number | null;
  base: number | null;
  /** A fraction: 0.01 is 1%. */
  percent: number | null;
  missing: BrIncomeGap | null;
  from: string | null;
  to: string | null;
}

export interface BrIndexRates {
  cdi?: number;
  ipca?: number;
  selic?: number;
}

export interface BrDatedFigure {
  value: number;
  date: string;
}

/** Each figure is `null` when its source did not answer. */
export type BrMarketRates = Record<'eur' | 'usd' | 'cdi' | 'selic' | 'ipca', BrDatedFigure | null>;
