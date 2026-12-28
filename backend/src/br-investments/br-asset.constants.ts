/**
 * The vocabulary of a Brazilian asset (docs/specs/brazil-investments.md
 * sections 1 and 2.1). Each list is also a CHECK constraint on `br_assets`;
 * `br-asset.constants.spec.ts` holds the two together.
 */
export const BR_PRODUCTS = [
  "CDB",
  "RDB",
  "LC",
  "LF",
  "LCI",
  "LCA",
  "LCD",
  "LIG",
  "TESOURO_DIRETO",
  "CRI",
  "CRA",
  "DEBENTURE",
  "CPR",
  "FUND",
  "FIDC",
  "FIP",
  "SAVINGS",
  "PENSION",
  "COE",
  "CRYPTO",
] as const;
export type BrProduct = (typeof BR_PRODUCTS)[number];

/** The products the first delivery enables; the server refuses the others. */
export const BR_ENABLED_PRODUCTS = [
  "CDB",
  "LCI",
  "LCA",
  "TESOURO_DIRETO",
  "CRA",
  "FUND",
] as const satisfies readonly BrProduct[];
export type BrEnabledProduct = (typeof BR_ENABLED_PRODUCTS)[number];

export const BR_REMUNERATION_KINDS = ["FIXED", "FLOATING", "HYBRID"] as const;
export type BrRemunerationKind = (typeof BR_REMUNERATION_KINDS)[number];

/** `PREFIXED` means a fixed rate; the rate itself is `contractedRate`. */
export const BR_INDEXERS = [
  "PREFIXED",
  "CDI",
  "SELIC",
  "IPCA",
  "IGPM",
  "TR",
] as const;
export type BrIndexer = (typeof BR_INDEXERS)[number];

export const BR_INTEREST_PAYMENTS = [
  "AT_MATURITY",
  "MONTHLY",
  "QUARTERLY",
  "SEMIANNUAL",
  "ANNUAL",
  "OTHER",
] as const;
export type BrInterestPayment = (typeof BR_INTEREST_PAYMENTS)[number];

export const BR_TITLE_KINDS = [
  "SELIC",
  "PREFIXADO",
  "PREFIXADO_JUROS",
  "IPCA",
  "IPCA_JUROS",
  "RENDA_MAIS",
  "EDUCA_MAIS",
] as const;
export type BrTitleKind = (typeof BR_TITLE_KINDS)[number];

export const BR_TAX_REGIMES = [
  "LONG_TERM",
  "SHORT_TERM",
  "EQUITY",
  "EXEMPT",
] as const;
export type BrTaxRegime = (typeof BR_TAX_REGIMES)[number];

/** What `contractedRate` is a percentage of. */
export const BR_RATE_FORMS = [
  "CDI_PERCENT",
  "CDI_PLUS",
  "IPCA_PLUS",
  "SELIC_PLUS",
  "PREFIXED",
] as const;
export type BrRateForm = (typeof BR_RATE_FORMS)[number];

/** The forms a bank paper or a CRA is contracted in. */
export const BR_CONTRACT_RATE_FORMS = [
  "CDI_PERCENT",
  "CDI_PLUS",
  "IPCA_PLUS",
  "PREFIXED",
] as const satisfies readonly BrRateForm[];

/** Kind of remuneration and indexer follow from the rate form. */
export const BR_RATE_TERMS: Readonly<
  Record<
    BrRateForm,
    { remunerationKind: BrRemunerationKind; indexer: BrIndexer }
  >
> = {
  CDI_PERCENT: { remunerationKind: "FLOATING", indexer: "CDI" },
  CDI_PLUS: { remunerationKind: "HYBRID", indexer: "CDI" },
  IPCA_PLUS: { remunerationKind: "HYBRID", indexer: "IPCA" },
  SELIC_PLUS: { remunerationKind: "FLOATING", indexer: "SELIC" },
  PREFIXED: { remunerationKind: "FIXED", indexer: "PREFIXED" },
};

export const BR_LIQUIDITIES = ["AT_MATURITY", "DAILY", "AFTER_GRACE"] as const;
export type BrLiquidity = (typeof BR_LIQUIDITIES)[number];

export const BR_DAY_COUNTS = ["BUS_252", "CAL_360", "CAL_365"] as const;
export type BrDayCount = (typeof BR_DAY_COUNTS)[number];

export const BR_IPCA_REFERENCES = [
  "PREVIOUS_MONTH",
  "TWO_MONTHS_BEFORE",
] as const;
export type BrIpcaReference = (typeof BR_IPCA_REFERENCES)[number];

export const BR_FGC_COVERAGES = ["ELIGIBLE", "NOT_ELIGIBLE"] as const;
export type BrFgcCoverage = (typeof BR_FGC_COVERAGES)[number];

export const BR_BROKER_FEE_KINDS = [
  "NONE",
  "PERCENT_YEAR",
  "PERCENT_TRADE",
  "FIXED",
] as const;
export type BrBrokerFeeKind = (typeof BR_BROKER_FEE_KINDS)[number];

export const BR_PRINCIPAL_REPAYMENTS = ["AT_MATURITY", "INSTALLMENTS"] as const;
export type BrPrincipalRepayment = (typeof BR_PRINCIPAL_REPAYMENTS)[number];

export const BR_FUND_CATEGORIES = [
  "FIXED_INCOME",
  "MULTIMARKET",
  "EQUITY",
  "FX",
  "OTHER",
] as const;
export type BrFundCategory = (typeof BR_FUND_CATEGORIES)[number];

export const BR_FUND_STRUCTURES = ["NONE", "CLASS", "SUBCLASS"] as const;
export type BrFundStructure = (typeof BR_FUND_STRUCTURES)[number];

export const BR_COME_COTAS = [
  "SUBJECT",
  "NOT_SUBJECT",
  "NOT_APPLICABLE",
] as const;
export type BrComeCotas = (typeof BR_COME_COTAS)[number];

/** The issuer of every Tesouro Direto title. */
export const BR_TREASURY_ISSUER = "Tesouro Nacional";

/** Title kinds that pay an income from a conversion date on. */
export const BR_CONVERSION_TITLE_KINDS: readonly BrTitleKind[] = [
  "RENDA_MAIS",
  "EDUCA_MAIS",
];

/** A Tesouro Direto title's rate form and coupon follow from its kind. */
export const BR_TITLE_TERMS: Readonly<
  Record<
    BrTitleKind,
    {
      rateForm: BrRateForm;
      interestPayment: BrInterestPayment | null;
    }
  >
> = {
  SELIC: { rateForm: "SELIC_PLUS", interestPayment: "AT_MATURITY" },
  PREFIXADO: { rateForm: "PREFIXED", interestPayment: "AT_MATURITY" },
  PREFIXADO_JUROS: { rateForm: "PREFIXED", interestPayment: "SEMIANNUAL" },
  IPCA: { rateForm: "IPCA_PLUS", interestPayment: "AT_MATURITY" },
  IPCA_JUROS: { rateForm: "IPCA_PLUS", interestPayment: "SEMIANNUAL" },
  RENDA_MAIS: { rateForm: "IPCA_PLUS", interestPayment: null },
  EDUCA_MAIS: { rateForm: "IPCA_PLUS", interestPayment: null },
};
