import { describe, it, expect } from 'vitest';
import en from '@/i18n/messages/en/brInvestments.json';
import {
  brDiscounts,
  findLikelyDuplicates,
  initialBrValues,
  nextInterestDates,
  suggestBrName,
  titleKindOf,
  toBrAssetPayload,
  validateBrValues,
} from './br-asset-form';
import { BR_FORM_KINDS, brVisibleFields } from './br-asset-fields';
import { isValidIsin } from './isin';
import { BrAsset } from '@/types/br-asset';

const number = (value: number) => `${value.toFixed(2).replace('.', ',')}%`;

describe('the suggested name', () => {
  it('follows the Tesouro title as it is built', () => {
    const values = { ...initialBrValues('treasury'), maturityDate: '2029-05-15' };
    expect(suggestBrName(values, number)).toBe('Tesouro IPCA+ 2029');
    expect(suggestBrName({ ...values, coupon: 'YES' }, number)).toBe(
      'Tesouro IPCA+ com Juros Semestrais 2029',
    );
    // A coupon chosen for another base does not follow onto Selic.
    expect(titleKindOf({ ...values, yieldBase: 'SELIC', coupon: 'YES' })).toBe('SELIC');
  });

  it('takes the conversion year for an income title', () => {
    const values = {
      ...initialBrValues('treasury'),
      yieldBase: 'EDUCA_MAIS',
      conversionDate: '2027-01-15',
      maturityDate: '2031-12-15',
    };
    expect(suggestBrName(values, number)).toBe('Tesouro Educa+ 2027');
  });

  it('carries issuer and rate on a bank paper, and the debtor on a CRA', () => {
    expect(
      suggestBrName(
        {
          ...initialBrValues('bank'),
          issuerName: 'Banco X',
          contractedRate: 110,
          maturityDate: '2028-03-10',
        },
        number,
      ),
    ).toBe('CDB Banco X 110,00% do CDI 2028');
    expect(
      suggestBrName(
        { ...initialBrValues('cra'), issuerName: 'Sec', debtorName: 'Agro', series: '2' },
        number,
      ),
    ).toBe('CRA Agro série 2');
  });
});

describe('the request body', () => {
  it('carries only what the form shows, with blanks as null', () => {
    const body = toBrAssetPayload(
      {
        ...initialBrValues('treasury'),
        maturityDate: '2029-05-15',
        contractedRate: 7.37,
        issuerName: 'left over',
        brokerFeeKind: '',
        brokerFeeValue: 3,
      },
      ' Tesouro IPCA+ 2029 ',
    );
    expect(body).toMatchObject({
      product: 'TESOURO_DIRETO',
      titleKind: 'IPCA',
      name: 'Tesouro IPCA+ 2029',
      brokerFeeKind: null,
    });
    for (const key of ['issuerName', 'brokerFeeValue', 'yieldBase', 'coupon']) {
      expect(body).not.toHaveProperty(key);
    }
  });
});

describe('validation', () => {
  const cra = {
    ...initialBrValues('cra'),
    issuerName: 'Sec',
    issueNumber: '1',
    series: '1',
    issueDate: '2025-06-15',
    maturityDate: '2030-06-15',
    contractedRate: 7,
    firstInterestDate: '2025-12-15',
  };

  it('accepts a complete CRA', () => {
    expect(validateBrValues(cra, 'CRA')).toEqual({});
  });

  it('asks the first interest date only while interest is periodic', () => {
    const without = { ...cra, firstInterestDate: '' };
    expect(validateBrValues(without, 'CRA')).toEqual({ firstInterestDate: 'required' });
    expect(validateBrValues({ ...without, interestPayment: 'AT_MATURITY' }, 'CRA')).toEqual({});
  });

  it('refuses dates out of order and a wrong ISIN', () => {
    expect(
      validateBrValues({ ...cra, firstInterestDate: '2031-01-01', isin: 'ABC' }, 'CRA'),
    ).toEqual({ firstInterestDate: 'interestByMaturity', isin: 'isin' });
    expect(isValidIsin('BRSTNCLF1RU6')).toBe(true);
  });

  it('lists the following interest dates up to maturity, keeping month ends', () => {
    expect(
      nextInterestDates({
        ...cra,
        firstInterestDate: '2027-08-31',
        maturityDate: '2028-08-31',
      }),
    ).toEqual(['2027-08-31', '2028-02-29', '2028-08-31']);
  });
});

describe('duplicates and discounts', () => {
  const saved = {
    id: '1',
    product: 'CRA',
    issuerName: 'Sec',
    issueNumber: '1',
    series: '1',
  } as BrAsset;

  it('matches a CRA by securitiser, issue and series', () => {
    const draft = { ...initialBrValues('cra'), issuerName: 'sec ', issueNumber: '1', series: '1' };
    expect(findLikelyDuplicates([saved], draft)).toEqual([saved]);
    expect(findLikelyDuplicates([saved], draft, '1')).toEqual([]);
  });

  it('keeps the exemption undecided without the issue date', () => {
    const lci = { ...initialBrValues('bank'), product: 'LCI' as const };
    const tax = (issueDate: string) => brDiscounts({ ...lci, issueDate })[0].text;
    expect([tax(''), tax('2026-12-31'), tax('2027-01-01')]).toEqual([
      'exemptUnknown',
      'exemptIfPaid',
      'fivePercent',
    ]);
  });
});

describe('every message a form can ask for exists', () => {
  const variants = BR_FORM_KINDS.flatMap((kind) => {
    const base = initialBrValues(kind);
    return [
      base,
      { ...base, rateForm: 'IPCA_PLUS', brokerFeeKind: 'FIXED', principalRepayment: 'INSTALLMENTS' },
      { ...base, yieldBase: 'RENDA_MAIS', liquidity: 'AFTER_GRACE', fundStructure: 'CLASS' },
    ].map((values) => ({ kind, values }));
  });
  const at = (path: string) =>
    path.split('.').reduce<unknown>((node, key) => (node as Record<string, unknown>)?.[key], en);

  it.each(variants)('$kind', ({ kind, values }) => {
    for (const field of brVisibleFields(kind, values)) {
      expect(at(`field.${field.label ?? field.key}`), field.key).toBeTypeOf('string');
      if (field.hint) expect(at(`hint.${field.hint}`), field.hint).toBeTypeOf('string');
      if (field.key === 'product') continue;
      for (const option of field.options ?? []) {
        const path = option ? `option.${field.key}.${option}` : 'option.confirm';
        expect(at(path), path).toBeTypeOf('string');
      }
    }
    for (const discount of brDiscounts(values)) {
      expect(at(`discount.${discount.key}`)).toBeTypeOf('string');
      expect(at(`discountText.${discount.text}`)).toBeTypeOf('string');
    }
  });
});
