import { isEquityFund, isUnitProduct } from '@/lib/br-movement';
import { entryDecimalPlaces, roundMoney } from '@/lib/format';
import type { Account } from '@/types/account';
import type { BrAsset } from '@/types/br-asset';
import type { BrMovementData, BrPosition } from '@/types/br-position';

export interface BrMovementValues {
  quantity?: number;
  quotaValue?: number;
  gross?: number;
  principal?: number;
  incomeTax?: number;
  iof?: number;
  fees?: number;
  balanceLeft?: number;
  redeemedAll?: boolean;
  applicationId?: string;
  integralisationDate?: string;
  contractedRate?: number;
  balanceGross?: number;
  balanceNet?: number;
  /** `''` records history only; `undefined` takes the suggested account. */
  cashAccountId?: string;
  note?: string;
}

/** The cash side of the brokerage account, or one of the same institution. */
export function defaultCashAccount(
  brokerage: Account | undefined,
  candidates: readonly Account[],
): string {
  if (!brokerage) return '';
  const linked = candidates.find((account) => account.id === brokerage.linkedAccountId);
  const sameBank = candidates.find(
    (account) =>
      !!brokerage.institutionId &&
      account.institutionId === brokerage.institutionId &&
      account.accountType === 'CHEQUING',
  );
  return (linked ?? sameBank)?.id ?? '';
}

/** A fund's amount is quotas times quota value unless the statement's is typed. */
export function movementGross(asset: BrAsset, values: BrMovementValues): number | undefined {
  if (values.gross !== undefined) return values.gross;
  if (asset.product !== 'FUND') return undefined;
  if (values.quantity === undefined || values.quotaValue === undefined) return undefined;
  return roundMoney(values.quantity * values.quotaValue, entryDecimalPlaces(asset.currencyCode));
}

/** What the server is sent; `null` while a figure it needs is missing. */
export function toMovementData(
  base: Pick<BrMovementData, 'assetId' | 'accountId' | 'eventType' | 'tradeDate'>,
  asset: BrAsset,
  values: BrMovementValues,
  positions: readonly BrPosition[],
): BrMovementData | null {
  const type = base.eventType;
  if (!base.tradeDate) return null;
  const units = isUnitProduct(asset.product);
  const gross = movementGross(asset, values);
  const cash = values.cashAccountId || undefined;
  const common = { ...base, note: values.note || undefined };
  const balances = { balanceGross: values.balanceGross, balanceNet: values.balanceNet };

  if (type === 'FEE') {
    return values.fees ? { ...common, fees: values.fees, cashAccountId: cash } : null;
  }
  if (type === 'COME_COTAS') {
    return values.quantity && values.incomeTax
      ? { ...common, quantity: values.quantity, incomeTax: values.incomeTax }
      : null;
  }
  if (type === 'BUY') {
    if (!gross || (units && !values.quantity)) return null;
    return {
      ...common,
      gross,
      quantity: units ? values.quantity : undefined,
      quotaValue: asset.product === 'FUND' ? values.quotaValue : undefined,
      fees: values.fees,
      contractedRate: values.contractedRate,
      integralisationDate: values.integralisationDate,
      cashAccountId: cash,
    };
  }
  const paid = {
    ...common,
    incomeTax: values.incomeTax ?? (isEquityFund(asset) ? undefined : 0),
    iof: values.iof,
    fees: values.fees,
    cashAccountId: cash,
  };
  if (type === 'AMORTISATION') {
    return values.principal
      ? { ...paid, ...balances, principal: values.principal, gross: values.gross }
      : null;
  }
  if (!gross) return null;
  if (type === 'MATURITY') return { ...paid, gross };
  if (type === 'INTEREST') return { ...paid, ...balances, gross };
  if (units) {
    return values.quantity
      ? { ...paid, gross, quantity: values.quantity, quotaValue: values.quotaValue }
      : null;
  }
  const applicationId =
    values.applicationId ?? (positions.length === 1 ? positions[0].id : undefined);
  if (!applicationId || (!values.redeemedAll && !values.balanceLeft)) return null;
  return {
    ...paid,
    gross,
    applicationId,
    redeemedAll: !!values.redeemedAll,
    balanceLeft: values.redeemedAll ? undefined : values.balanceLeft,
    balanceNet: values.redeemedAll ? undefined : values.balanceNet,
  };
}
