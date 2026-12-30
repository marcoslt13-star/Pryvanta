import type { BrAsset, BrProduct } from '@/types/br-asset';
import type { BrMovementType } from '@/types/br-position';

/** Mirrors `BR_PRODUCT_EVENTS` in the backend, which is what refuses. */
const PRODUCT_EVENTS: Record<BrProduct, readonly BrMovementType[]> = {
  TESOURO_DIRETO: ['BUY', 'INTEREST', 'REDEMPTION', 'MATURITY', 'FEE'],
  CDB: ['BUY', 'INTEREST', 'REDEMPTION', 'MATURITY', 'FEE'],
  LCI: ['BUY', 'INTEREST', 'REDEMPTION', 'MATURITY', 'FEE'],
  LCA: ['BUY', 'INTEREST', 'REDEMPTION', 'MATURITY', 'FEE'],
  CRA: ['BUY', 'INTEREST', 'AMORTISATION', 'REDEMPTION', 'MATURITY', 'FEE'],
  FUND: ['BUY', 'INTEREST', 'REDEMPTION', 'COME_COTAS', 'FEE'],
};

/** The movements the title's registration admits, on a day. */
export function brMovementTypes(asset: BrAsset, date: string): BrMovementType[] {
  return PRODUCT_EVENTS[asset.product].filter((type) => {
    if (type === 'INTEREST') {
      // Only a title that pays along the way has interest to record.
      if (asset.interestPayment === 'AT_MATURITY') return false;
      return asset.product === 'CRA' || !!asset.interestPayment;
    }
    if (type === 'COME_COTAS') {
      return asset.comeCotas !== 'NOT_SUBJECT' && asset.comeCotas !== 'NOT_APPLICABLE';
    }
    if (type === 'REDEMPTION') {
      if (asset.liquidity === 'AT_MATURITY') return false;
      return !(asset.liquidity === 'AFTER_GRACE' && asset.graceEndDate && date < asset.graceEndDate);
    }
    return true;
  });
}

/** Redeemed by quantity; the others by value. */
export const isUnitProduct = (product: BrProduct) =>
  product === 'TESOURO_DIRETO' || product === 'FUND';

/** A stock fund without come-cotas: the server estimates a blank income tax. */
export const isEquityFund = (asset: BrAsset) =>
  asset.product === 'FUND' && asset.taxRegime === 'EQUITY' && asset.comeCotas !== 'SUBJECT';

/** The tax fields a redemption or a payment of this product shows. */
export function brTaxFields(product: BrProduct): { incomeTax: boolean; iof: boolean } {
  if (product === 'CRA' || product === 'LCA') return { incomeTax: false, iof: false };
  return { incomeTax: product !== 'LCI', iof: true };
}
