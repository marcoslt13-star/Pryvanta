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
