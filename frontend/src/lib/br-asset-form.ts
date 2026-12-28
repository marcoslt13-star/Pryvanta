import {
  BrAsset,
  BrAssetData,
  BrRateForm,
  BrTitleKind,
} from '@/types/br-asset';
import { isValidCnpj, normalizeCnpj } from './cnpj';
import { isValidIsin } from './isin';
import {
  BrFieldKey,
  BrFormKind,
  BrFormValues,
  BrYieldBase,
  brFormKind,
  brVisibleFields,
} from './br-asset-fields';

/** A percentage as the reader writes it, sign included (`formatPercent`). */
type PercentText = (value: number) => string;

const COUPON_KINDS: Partial<Record<BrYieldBase, BrTitleKind>> = {
  IPCA: 'IPCA_JUROS',
  PREFIXADO: 'PREFIXADO_JUROS',
};

export function titleKindOf(values: BrFormValues): BrTitleKind {
  const base = values.yieldBase as BrYieldBase;
  return (values.coupon === 'YES' && COUPON_KINDS[base]) || base;
}

export function yieldOf(kind: BrTitleKind): { yieldBase: BrYieldBase; coupon: string } {
  return kind.endsWith('_JUROS')
    ? { yieldBase: kind.replace('_JUROS', '') as BrYieldBase, coupon: 'YES' }
    : { yieldBase: kind as BrYieldBase, coupon: 'NO' };
}

/** What a required select starts with, per form. */
const STARTING: Record<BrFormKind, Partial<BrFormValues>> = {
  treasury: { product: 'TESOURO_DIRETO', yieldBase: 'IPCA', coupon: 'NO' },
  bank: {
    product: 'CDB',
    rateForm: 'CDI_PERCENT',
    interestPayment: 'AT_MATURITY',
    liquidity: 'AT_MATURITY',
  },
  cra: { product: 'CRA', rateForm: 'IPCA_PLUS', interestPayment: 'SEMIANNUAL' },
  fund: { product: 'FUND', fundCategory: 'FIXED_INCOME', fundStructure: 'NONE' },
};

export function initialBrValues(kind: BrFormKind, asset?: BrAsset): BrFormValues {
  const base = { name: '', currencyCode: 'BRL', ...STARTING[kind] } as BrFormValues;
  if (!asset) return base;
  return {
    ...base,
    ...(asset as BrFormValues),
    ...(asset.titleKind ? yieldOf(asset.titleKind) : {}),
  };
}

// Official product names of the Brazilian market: data, not interface copy.
const YIELD_NAMES: Readonly<Record<BrYieldBase, string>> = {
  IPCA: 'IPCA+',
  SELIC: 'Selic',
  PREFIXADO: 'Prefixado',
  RENDA_MAIS: 'RendA+',
  EDUCA_MAIS: 'Educa+',
};

/** The rate as a title is called by it in Brazil. */
function rateInName(form: BrRateForm, percent: string): string {
  switch (form) {
    case 'CDI_PERCENT':
      return `${percent} do CDI`;
    case 'CDI_PLUS':
      return `CDI + ${percent}`;
    case 'IPCA_PLUS':
      return `IPCA + ${percent}`;
    case 'SELIC_PLUS':
      return `Selic + ${percent}`;
    case 'PREFIXED':
      return `${percent} ao ano`;
  }
}

const joined = (parts: unknown[]): string =>
  parts
    .map((part) => String(part ?? '').trim())
    .filter(Boolean)
    .join(' ')
    .slice(0, 255);

const yearOf = (value: unknown): string => String(value ?? '').slice(0, 4);

/**
 * The suggested display name. A fund is named by the reader, so it has none. A
 * calculation never reads the name.
 */
export function suggestBrName(values: BrFormValues, percent: PercentText): string {
  const kind = brFormKind(values.product);
  if (kind === 'fund') return values.name;
  if (kind === 'treasury') {
    const base = values.yieldBase as BrYieldBase;
    // RendA+ and Educa+ are named after the conversion year.
    const income = base === 'RENDA_MAIS' || base === 'EDUCA_MAIS';
    return joined([
      'Tesouro',
      YIELD_NAMES[base],
      titleKindOf(values).endsWith('_JUROS') ? 'com Juros Semestrais' : '',
      yearOf(income ? values.conversionDate : values.maturityDate),
    ]);
  }
  if (kind === 'cra') {
    return joined([
      'CRA',
      values.debtorName || values.issuerName,
      values.series ? `série ${values.series}` : '',
      yearOf(values.maturityDate),
    ]);
  }
  const rate = typeof values.contractedRate === 'number' ? percent(values.contractedRate) : '';
  return joined([
    values.product,
    values.issuerName,
    rate ? rateInName(values.rateForm as BrRateForm, rate) : '',
    yearOf(values.maturityDate),
  ]);
}

const isFilled = (value: unknown): boolean =>
  value !== undefined && value !== null && String(value).trim() !== '';

/** The request body: only the fields this form shows, blanks as `null`. */
export function toBrAssetPayload(values: BrFormValues, name: string): BrAssetData {
  const kind = brFormKind(values.product);
  const shown = brVisibleFields(kind, values)
    .map((entry) => entry.key)
    .filter((key) => key !== 'yieldBase' && key !== 'coupon');
  const body = Object.fromEntries(
    shown.map((key) => [key, isFilled(values[key]) ? values[key] : null]),
  );
  return {
    ...body,
    product: values.product,
    name: name.trim(),
    currencyCode: values.currencyCode,
    ...(kind === 'treasury' ? { titleKind: titleKindOf(values) } : {}),
  } as BrAssetData;
}

/** Message keys under `validation`, by field. */
export type BrErrors = Partial<Record<BrFieldKey, string>>;

/** `[earlier, later, message, same day allowed]`; a same-day rule marks the earlier field. */
const ORDER: readonly [BrFieldKey, BrFieldKey, string, boolean][] = [
  ['issueDate', 'maturityDate', 'maturityAfterIssue', false],
  ['conversionDate', 'maturityDate', 'maturityAfterConversion', false],
  ['issueDate', 'firstInterestDate', 'interestAfterIssue', false],
  ['firstInterestDate', 'maturityDate', 'interestByMaturity', true],
  ['graceEndDate', 'maturityDate', 'graceByMaturity', true],
];

export function validateBrValues(values: BrFormValues, name: string): BrErrors {
  const fields = brVisibleFields(brFormKind(values.product), values);
  const errors: BrErrors = {};
  for (const entry of fields) {
    const value = entry.key === 'name' ? name : values[entry.key];
    if (!isFilled(value)) {
      if (entry.required) errors[entry.key] = 'required';
      continue;
    }
    if (entry.check === 'cnpj' && !isValidCnpj(String(value))) errors[entry.key] = 'cnpj';
    if (entry.check === 'isin' && !isValidIsin(String(value))) errors[entry.key] = 'isin';
  }
  if (!isFilled(name)) errors.name = 'required';
  const shown = new Set(fields.map((entry) => entry.key));
  for (const [earlier, later, message, sameDay] of ORDER) {
    const a = String(values[earlier] ?? '');
    const b = String(values[later] ?? '');
    if (!shown.has(earlier) || !shown.has(later) || !a || !b) continue;
    if (sameDay ? a > b : a >= b) errors[sameDay ? earlier : later] ??= message;
  }
  return errors;
}

const MONTHS_PER_PAYMENT: Record<string, number> = {
  MONTHLY: 1,
  QUARTERLY: 3,
  SEMIANNUAL: 6,
  ANNUAL: 12,
};

/** The next interest dates counted from the first one, up to maturity. */
export function nextInterestDates(values: BrFormValues, limit = 4): string[] {
  const step = MONTHS_PER_PAYMENT[String(values.interestPayment)];
  const first = String(values.firstInterestDate ?? '');
  if (!step || !/^\d{4}-\d{2}-\d{2}$/.test(first)) return [];
  const [year, month, day] = first.split('-').map(Number);
  const maturity = String(values.maturityDate ?? '');
  const dates: string[] = [];
  for (let i = 0; i < limit; i += 1) {
    const index = month - 1 + i * step;
    const y = year + Math.floor(index / 12);
    const m = (index % 12) + 1;
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const next = `${y}-${String(m).padStart(2, '0')}-${String(Math.min(day, last)).padStart(2, '0')}`;
    if (maturity && next > maturity) break;
    dates.push(next);
  }
  return dates;
}

const same = (a: unknown, b: unknown): boolean =>
  String(a ?? '').trim().toLocaleLowerCase() === String(b ?? '').trim().toLocaleLowerCase();

/** Saved titles that look like the one being registered. A warning only. */
export function findLikelyDuplicates(
  assets: readonly BrAsset[],
  values: BrFormValues,
  editingId?: string,
): BrAsset[] {
  const others = assets.filter((asset) => asset.id !== editingId);
  const kind = brFormKind(values.product);
  if (kind === 'fund') {
    const registry = normalizeCnpj(String(values.fundRegistryNumber ?? ''));
    if (!registry) return [];
    return others.filter(
      (asset) =>
        asset.fundRegistryNumber === registry && same(asset.fundClass, values.fundClass),
    );
  }
  if (kind === 'cra') {
    if (!values.issuerName || !values.issueNumber || !values.series) return [];
    return others.filter(
      (asset) =>
        asset.product === 'CRA' &&
        same(asset.issuerName, values.issuerName) &&
        same(asset.issueNumber, values.issueNumber) &&
        same(asset.series, values.series),
    );
  }
  if (!values.maturityDate || !isFilled(values.contractedRate)) return [];
  return others.filter(
    (asset) =>
      asset.product === values.product &&
      asset.maturityDate === values.maturityDate &&
      asset.contractedRate === values.contractedRate &&
      (kind === 'treasury'
        ? asset.titleKind === titleKindOf(values)
        : asset.rateForm === values.rateForm && same(asset.issuerName, values.issuerName)),
  );
}

/** Who the list shows beside a title. */
export const brIssuerOf = (asset: BrAssetData): string =>
  asset.issuerName || asset.manager || asset.administrator || '';

/** Whether a saved title matches what the reader typed in the list's search box. */
export function matchesBrAsset(asset: BrAsset, query: string, extra: string[]): boolean {
  const needle = query.trim().toLocaleLowerCase();
  if (!needle) return true;
  return [asset.name, brIssuerOf(asset), asset.code, asset.isin, ...extra].some((value) =>
    value?.toLocaleLowerCase().includes(needle),
  );
}

/** A contracted rate as it is read: two places, more only when the paper has them. */
export function brRatePlaces(rate: number): number {
  return Math.min(4, Math.max(2, String(rate).split('.')[1]?.length ?? 0));
}

export type BrDiscount = { key: string; text: string; values?: Record<string, string> };

/**
 * Which discounts will apply to the net gain, as message keys. A rate is never
 * typed and nothing is computed here; the specification's section 5 has the rules.
 */
export function brDiscounts(values: BrFormValues): BrDiscount[] {
  const kind = brFormKind(values.product);
  const item = (key: string, text: string): BrDiscount => ({ key, text });
  const coupon = values.interestPayment !== 'AT_MATURITY';
  const byIssue = !values.issueDate
    ? 'exemptUnknown'
    : String(values.issueDate) > '2026-12-31'
      ? 'fivePercent'
      : 'exemptIfPaid';
  if (kind === 'treasury') {
    const base = values.yieldBase;
    const withCoupon = titleKindOf(values).endsWith('_JUROS');
    const custody =
      base === 'SELIC'
        ? 'custodySelic'
        : base === 'RENDA_MAIS' || base === 'EDUCA_MAIS'
          ? 'custodyIncome'
          : 'custody';
    return [
      item('incomeTax', withCoupon ? 'regressiveCoupon' : 'regressive'),
      item('iof', 'iofEarly'),
      item('custodyFee', custody),
      item(
        'broker',
        !values.brokerFeeKind
          ? 'toConfirm'
          : values.brokerFeeKind === 'NONE'
            ? 'brokerNone'
            : 'brokerCharges',
      ),
    ];
  }
  if (kind === 'bank') {
    return [
      item(
        'incomeTax',
        values.product === 'CDB' ? (coupon ? 'regressiveCoupon' : 'regressive') : byIssue,
      ),
      item('iof', values.product === 'LCA' ? 'iofZero' : 'iofEarly'),
      item('otherFees', 'none'),
    ];
  }
  if (kind === 'cra') {
    return [
      item('incomeTax', byIssue),
      item('iof', 'iofZero'),
      item('principal', 'notGain'),
      item('otherFees', 'none'),
    ];
  }
  const regime = values.taxRegime;
  const comeCotas =
    values.comeCotas === 'SUBJECT'
      ? regime === 'LONG_TERM'
        ? 'comeCotasLong'
        : regime === 'SHORT_TERM'
          ? 'comeCotasShort'
          : 'comeCotas'
      : values.comeCotas
        ? 'noAdvance'
        : 'toConfirm';
  return [
    item(
      'incomeTax',
      regime === 'LONG_TERM'
        ? 'fundLong'
        : regime === 'SHORT_TERM'
          ? 'fundShort'
          : regime === 'EQUITY'
            ? 'fundEquity'
            : regime === 'EXEMPT'
              ? 'fundExempt'
              : 'toConfirm',
    ),
    item('comeCotasTax', comeCotas),
    item('iof', regime === 'EQUITY' ? 'iofZero' : 'iofEarly'),
    item('fundFees', 'alreadyInQuota'),
  ];
}
