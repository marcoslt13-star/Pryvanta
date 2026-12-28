/**
 * The four registration forms of the Brazilian register, as data: which fields
 * each one asks, in which section, and which depend on another. The form
 * draws this, the validation and the request body read it, so a field is
 * declared once.
 */
import {
  BR_BANK_PRODUCTS,
  BR_BROKER_FEE_KINDS,
  BR_COME_COTAS,
  BR_CONTRACT_RATE_FORMS,
  BR_DAY_COUNTS,
  BR_FGC_COVERAGES,
  BR_FUND_CATEGORIES,
  BR_FUND_STRUCTURES,
  BR_INTEREST_PAYMENTS,
  BR_IPCA_REFERENCES,
  BR_LIQUIDITIES,
  BR_PRINCIPAL_REPAYMENTS,
  BR_TAX_REGIMES,
  BrAssetData,
} from '@/types/br-asset';

export type BrFormKind = 'treasury' | 'bank' | 'cra' | 'fund';

export const BR_FORM_KINDS: readonly BrFormKind[] = ['treasury', 'bank', 'cra', 'fund'];

/** What a Tesouro title yields by, and whether it pays coupons: together, its kind. */
export const BR_YIELD_BASES = ['IPCA', 'SELIC', 'PREFIXADO', 'RENDA_MAIS', 'EDUCA_MAIS'] as const;
export type BrYieldBase = (typeof BR_YIELD_BASES)[number];
export const BR_COUPONS = ['NO', 'YES'] as const;

/** A value as the form holds it: text as typed, an ISO date, or a number. */
export type BrFieldValue = string | number | null | undefined;

export type BrFormValues = Partial<
  Record<keyof BrAssetData | 'yieldBase' | 'coupon', BrFieldValue>
> & { product: BrAssetData['product']; name: string; currencyCode: string };

export type BrFieldKey = keyof BrFormValues;

export interface BrField {
  key: BrFieldKey;
  type: 'text' | 'textarea' | 'date' | 'rate' | 'integer' | 'money' | 'select';
  /** Message key under `field`, when it is not the field's own. */
  label?: string;
  required?: boolean;
  /** Message key under `hint`. */
  hint?: string;
  /** Values offered; `''` is "to confirm". */
  options?: readonly string[];
  /** Message prefix under `option`, when it is not the field's own. */
  optionsKey?: string;
  wide?: boolean;
  signed?: boolean;
  maxLength?: number;
  check?: 'cnpj' | 'isin';
}

export interface BrSection {
  key: string;
  fields: BrField[];
}

type Extra = Omit<BrField, 'key' | 'type'>;

const field = (key: BrFieldKey, type: BrField['type'], extra: Extra = {}): BrField => ({
  key,
  type,
  ...extra,
});

const text = (key: BrFieldKey, maxLength: number, extra: Extra = {}) =>
  field(key, 'text', { maxLength, ...extra });
const date = (key: BrFieldKey, extra: Extra = {}) => field(key, 'date', extra);
const required = (key: BrFieldKey, options: readonly string[], extra: Extra = {}) =>
  field(key, 'select', { required: true, options, ...extra });
const confirmable = (key: BrFieldKey, options: readonly string[], extra: Extra = {}) =>
  field(key, 'select', { options: ['', ...options], ...extra });

const DOCUMENT = text('referenceDocument', 255);
const NOTE = field('note', 'textarea', { maxLength: 2000, wide: true });
const CNPJ = { check: 'cnpj' } as const;

const isIncome = (base: BrFieldValue): boolean => base === 'RENDA_MAIS' || base === 'EDUCA_MAIS';

/** Whether the title can be bought with semiannual coupons. */
const hasCouponChoice = (base: BrFieldValue): boolean =>
  base === 'IPCA' || base === 'PREFIXADO';

const periodic = (values: BrFormValues): boolean => values.interestPayment !== 'AT_MATURITY';

const rateField = (rateForm: BrFieldValue, signed = false): BrField =>
  field('contractedRate', 'rate', { required: true, label: `rate.${rateForm}`, signed });

function interestFields(values: BrFormValues, payments: readonly string[]): BrField[] {
  return [
    required('interestPayment', payments),
    ...(periodic(values)
      ? [date('firstInterestDate', { required: true, hint: 'firstInterest' })]
      : []),
  ];
}

const contractExtras = (values: BrFormValues): BrField[] => [
  confirmable('dayCount', BR_DAY_COUNTS),
  ...(values.rateForm === 'IPCA_PLUS'
    ? [confirmable('ipcaReference', BR_IPCA_REFERENCES)]
    : []),
];

const PAYMENTS_BANK = BR_INTEREST_PAYMENTS.filter((payment) => payment !== 'OTHER');

const FORMS: Record<
  BrFormKind,
  { main: (v: BrFormValues) => BrSection[]; more: (v: BrFormValues) => BrField[] }
> = {
  treasury: {
    main: (v) => [
      {
        key: 'title',
        fields: [
          required('yieldBase', BR_YIELD_BASES),
          ...(hasCouponChoice(v.yieldBase) ? [required('coupon', BR_COUPONS)] : []),
          ...(isIncome(v.yieldBase)
            ? [date('conversionDate', { required: true, hint: 'conversion' })]
            : []),
          date('maturityDate', { required: true }),
          rateField(
            v.yieldBase === 'SELIC'
              ? 'SELIC_PLUS'
              : v.yieldBase === 'PREFIXADO'
                ? 'PREFIXED'
                : 'IPCA_PLUS',
            v.yieldBase === 'SELIC',
          ),
        ],
      },
      {
        key: 'costs',
        fields: [
          confirmable('brokerFeeKind', BR_BROKER_FEE_KINDS),
          ...(v.brokerFeeKind && v.brokerFeeKind !== 'NONE'
            ? [
                field('brokerFeeValue', 'rate', {
                  required: true,
                  label: v.brokerFeeKind === 'FIXED' ? 'brokerFeeAmount' : 'brokerFeePercent',
                }),
              ]
            : []),
        ],
      },
    ],
    more: () => [
      text('distributor', 255),
      text('isin', 12, { check: 'isin' }),
      date('issueDate'),
      field('nominalValue', 'money'),
      DOCUMENT,
      NOTE,
    ],
  },
  bank: {
    main: (v) => [
      {
        key: 'title',
        fields: [
          required('product', BR_BANK_PRODUCTS),
          text('issuerName', 255, { required: true, label: 'bankIssuer', hint: 'bankIssuer' }),
          ...(v.product !== 'CDB' ? [date('issueDate', { required: true, hint: 'exemption' })] : []),
          date('maturityDate', { required: true }),
        ],
      },
      {
        key: 'yield',
        fields: [
          required('rateForm', BR_CONTRACT_RATE_FORMS),
          rateField(v.rateForm),
          ...interestFields(v, PAYMENTS_BANK),
          required('liquidity', BR_LIQUIDITIES),
          ...(v.liquidity === 'AFTER_GRACE' ? [date('graceEndDate', { required: true })] : []),
        ],
      },
    ],
    more: (v) => [
      text('distributor', 255),
      text('issuerRegistryNumber', 18, CNPJ),
      text('code', 40),
      ...(v.product === 'CDB' ? [date('issueDate')] : []),
      ...contractExtras(v),
      confirmable('fgcCoverage', BR_FGC_COVERAGES, { hint: 'fgc' }),
      text('guarantee', 255),
      DOCUMENT,
      NOTE,
    ],
  },
  cra: {
    main: (v) => [
      {
        key: 'issue',
        fields: [
          text('issuerName', 255, { required: true, label: 'securitiser', hint: 'securitiser' }),
          text('debtorName', 255, { hint: 'debtor' }),
          text('issueNumber', 40, { required: true }),
          text('series', 40, { required: true }),
          date('issueDate', { required: true, hint: 'exemption' }),
          date('maturityDate', { required: true }),
        ],
      },
      {
        key: 'yield',
        fields: [
          required('rateForm', ['IPCA_PLUS', 'CDI_PLUS', 'CDI_PERCENT', 'PREFIXED']),
          rateField(v.rateForm),
          ...interestFields(v, [
            'SEMIANNUAL',
            'MONTHLY',
            'QUARTERLY',
            'ANNUAL',
            'AT_MATURITY',
            'OTHER',
          ]),
          confirmable('principalRepayment', BR_PRINCIPAL_REPAYMENTS),
          ...(v.principalRepayment === 'INSTALLMENTS'
            ? [text('paymentSchedule', 1000, { required: true, wide: true })]
            : []),
        ],
      },
    ],
    more: (v) => [
      text('code', 40, { label: 'craCode' }),
      text('isin', 12, { check: 'isin' }),
      text('distributor', 255),
      field('nominalValue', 'money'),
      ...contractExtras(v),
      text('guarantee', 255),
      text('trustee', 255),
      text('issuerRegistryNumber', 18, { ...CNPJ, label: 'securitiserRegistry' }),
      DOCUMENT,
      NOTE,
    ],
  },
  fund: {
    main: (v) => [
      {
        key: 'fund',
        fields: [
          text('name', 255, { required: true, label: 'fundName', hint: 'fundName', wide: true }),
          text('fundRegistryNumber', 18, { required: true, ...CNPJ }),
          required('fundCategory', BR_FUND_CATEGORIES),
          required('fundStructure', BR_FUND_STRUCTURES),
          ...(v.fundStructure !== 'NONE'
            ? [text('fundClass', 100, { required: true })]
            : []),
        ],
      },
      {
        key: 'tax',
        fields: [
          confirmable('taxRegime', BR_TAX_REGIMES, { hint: 'taxRegime' }),
          confirmable('comeCotas', BR_COME_COTAS),
        ],
      },
      {
        key: 'redemption',
        fields: [
          field('quotationDays', 'integer', { required: true, hint: 'quotation' }),
          field('settlementDays', 'integer', { required: true, hint: 'settlement' }),
        ],
      },
    ],
    more: () => [
      text('administrator', 255),
      text('manager', 255),
      text('distributor', 255),
      text('anbimaCode', 20),
      text('benchmark', 60),
      text('riskRating', 40),
      field('adminFeePercent', 'rate', { hint: 'quotaFee' }),
      text('performanceFee', 255, { hint: 'quotaFee' }),
      date('startDate'),
      field('currencyCode', 'select'),
      DOCUMENT,
      NOTE,
    ],
  },
};

export const brSections = (kind: BrFormKind, values: BrFormValues): BrSection[] =>
  FORMS[kind].main(values);

export const brDetailFields = (kind: BrFormKind, values: BrFormValues): BrField[] =>
  FORMS[kind].more(values);

/** Every field the form shows for these values, in reading order. */
export const brVisibleFields = (kind: BrFormKind, values: BrFormValues): BrField[] => [
  ...brSections(kind, values).flatMap((section) => section.fields),
  ...brDetailFields(kind, values),
];

export function brFormKind(product: BrAssetData['product']): BrFormKind {
  if (product === 'TESOURO_DIRETO') return 'treasury';
  if (product === 'CRA') return 'cra';
  if (product === 'FUND') return 'fund';
  return 'bank';
}
