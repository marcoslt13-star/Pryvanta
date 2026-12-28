/** Mirrors `backend/src/br-investments`; `lib/br-assets.contract.test.ts` holds the lists. */
export const BR_PRODUCTS = ['CDB', 'LCI', 'LCA', 'TESOURO_DIRETO', 'CRA', 'FUND'] as const;
export type BrProduct = (typeof BR_PRODUCTS)[number];

export const BR_BANK_PRODUCTS = ['CDB', 'LCI', 'LCA'] as const;

export const BR_REMUNERATION_KINDS = ['FIXED', 'FLOATING', 'HYBRID'] as const;
export type BrRemunerationKind = (typeof BR_REMUNERATION_KINDS)[number];

export const BR_INDEXERS = ['PREFIXED', 'CDI', 'SELIC', 'IPCA', 'IGPM', 'TR'] as const;
export type BrIndexer = (typeof BR_INDEXERS)[number];

export const BR_RATE_FORMS = [
  'CDI_PERCENT',
  'CDI_PLUS',
  'IPCA_PLUS',
  'SELIC_PLUS',
  'PREFIXED',
] as const;
export type BrRateForm = (typeof BR_RATE_FORMS)[number];

export const BR_CONTRACT_RATE_FORMS = [
  'CDI_PERCENT',
  'CDI_PLUS',
  'IPCA_PLUS',
  'PREFIXED',
] as const;

export const BR_INTEREST_PAYMENTS = [
  'AT_MATURITY',
  'MONTHLY',
  'QUARTERLY',
  'SEMIANNUAL',
  'ANNUAL',
  'OTHER',
] as const;
export type BrInterestPayment = (typeof BR_INTEREST_PAYMENTS)[number];

export const BR_TITLE_KINDS = [
  'SELIC',
  'PREFIXADO',
  'PREFIXADO_JUROS',
  'IPCA',
  'IPCA_JUROS',
  'RENDA_MAIS',
  'EDUCA_MAIS',
] as const;
export type BrTitleKind = (typeof BR_TITLE_KINDS)[number];

export const BR_LIQUIDITIES = ['AT_MATURITY', 'DAILY', 'AFTER_GRACE'] as const;
export const BR_DAY_COUNTS = ['BUS_252', 'CAL_360', 'CAL_365'] as const;
export const BR_IPCA_REFERENCES = ['PREVIOUS_MONTH', 'TWO_MONTHS_BEFORE'] as const;
export const BR_FGC_COVERAGES = ['ELIGIBLE', 'NOT_ELIGIBLE'] as const;
export const BR_BROKER_FEE_KINDS = ['NONE', 'PERCENT_YEAR', 'PERCENT_TRADE', 'FIXED'] as const;
export const BR_PRINCIPAL_REPAYMENTS = ['AT_MATURITY', 'INSTALLMENTS'] as const;
export const BR_FUND_CATEGORIES = [
  'FIXED_INCOME',
  'MULTIMARKET',
  'EQUITY',
  'FX',
  'OTHER',
] as const;
export const BR_FUND_STRUCTURES = ['NONE', 'CLASS', 'SUBCLASS'] as const;
export const BR_TAX_REGIMES = ['LONG_TERM', 'SHORT_TERM', 'EQUITY', 'EXEMPT'] as const;
export const BR_COME_COTAS = ['SUBJECT', 'NOT_SUBJECT', 'NOT_APPLICABLE'] as const;

/**
 * The body the API takes. `product` and `currencyCode` are always sent; every
 * other field belongs to some products only, and `null` means "to confirm" or
 * not filled in.
 */
export interface BrAssetData {
  product: BrProduct;
  name: string;
  currencyCode: string;
  issuerName?: string | null;
  issuerRegistryNumber?: string | null;
  code?: string | null;
  isin?: string | null;
  distributor?: string | null;
  referenceDocument?: string | null;
  note?: string | null;
  rateForm?: BrRateForm | null;
  contractedRate?: number | null;
  remunerationKind?: BrRemunerationKind | null;
  indexer?: BrIndexer | null;
  titleKind?: BrTitleKind | null;
  conversionDate?: string | null;
  issueDate?: string | null;
  maturityDate?: string | null;
  interestPayment?: BrInterestPayment | null;
  firstInterestDate?: string | null;
  liquidity?: (typeof BR_LIQUIDITIES)[number] | null;
  graceEndDate?: string | null;
  dayCount?: (typeof BR_DAY_COUNTS)[number] | null;
  ipcaReference?: (typeof BR_IPCA_REFERENCES)[number] | null;
  fgcCoverage?: (typeof BR_FGC_COVERAGES)[number] | null;
  guarantee?: string | null;
  nominalValue?: number | null;
  brokerFeeKind?: (typeof BR_BROKER_FEE_KINDS)[number] | null;
  brokerFeeValue?: number | null;
  debtorName?: string | null;
  issueNumber?: string | null;
  series?: string | null;
  principalRepayment?: (typeof BR_PRINCIPAL_REPAYMENTS)[number] | null;
  paymentSchedule?: string | null;
  trustee?: string | null;
  fundRegistryNumber?: string | null;
  fundCategory?: (typeof BR_FUND_CATEGORIES)[number] | null;
  fundStructure?: (typeof BR_FUND_STRUCTURES)[number] | null;
  fundClass?: string | null;
  taxRegime?: (typeof BR_TAX_REGIMES)[number] | null;
  comeCotas?: (typeof BR_COME_COTAS)[number] | null;
  quotationDays?: number | null;
  settlementDays?: number | null;
  administrator?: string | null;
  manager?: string | null;
  anbimaCode?: string | null;
  benchmark?: string | null;
  riskRating?: string | null;
  adminFeePercent?: number | null;
  performanceFee?: string | null;
  startDate?: string | null;
}

export type BrAsset = BrAssetData & {
  id: string;
  createdAt: string;
  updatedAt: string;
};
