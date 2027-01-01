import { roundMoney, sumMoney } from '@/lib/format';
import type { BrAsset } from '@/types/br-asset';
import type { BrFundBalance, BrMovement, BrPosition } from '@/types/br-position';

export type BrEntryAction = 'BUY' | 'INTEREST' | 'AMORTISATION' | 'REDEMPTION' | 'MATURITY' | 'FEE' | 'COME_COTAS' | 'BALANCE';

/** One line of the titles' history, in the columns of the Transactions block. */
export interface BrTitleEntry {
  id: string;
  date: string | null;
  accountId: string;
  action: BrEntryAction;
  name: string;
  currencyCode: string;
  quantity: number | null;
  price: number | null;
  charges: number | null;
  total: number | null;
  product: BrAsset['product'] | null;
  /** Entered as already held, not a recorded movement. */
  opening: boolean;
  /** The opening load the line belongs to; `null` for a movement. */
  loadId: string | null;
  /** Set on a balance entered for a fund, whose total is its gross. */
  balance?: BrFundBalance;
}

/**
 * What was entered as already held (which writes no movement), every movement
 * that was not reversed and every balance entered for a fund, newest first.
 */
export function brTitleEntries(
  positions: readonly BrPosition[],
  movements: readonly BrMovement[],
  assets: readonly BrAsset[],
  balances: readonly BrFundBalance[] = [],
): BrTitleEntry[] {
  const byId = new Map(assets.map((asset) => [asset.id, asset]));
  const title = (assetId: string) => ({
    name: byId.get(assetId)?.name ?? '',
    currencyCode: byId.get(assetId)?.currencyCode ?? 'BRL',
    product: byId.get(assetId)?.product ?? null,
  });
  const opening = positions.filter((p) => p.loadId !== null);

  const purchases: BrTitleEntry[] = opening.map((p) => ({
    id: p.id,
    // A line of today's total has no purchase date: it is dated by the statement.
    date: p.applicationDate ?? p.referenceDate,
    accountId: p.accountId,
    action: 'BUY',
    ...title(p.assetId),
    quantity: p.quantity,
    price: p.amount !== null && p.quantity ? roundMoney(p.amount / p.quantity) : null,
    charges: p.purchaseCosts,
    total: p.amount,
    opening: true,
    loadId: p.loadId,
  }));

  // Interest already received is one figure per load, so it is one line.
  const interest: BrTitleEntry[] = [...new Map(opening.map((p) => [p.loadId as string, p])).values()]
    .filter((p) => !!p.interestReceived)
    .map((p) => ({
      id: `interest-${p.loadId}`,
      date: p.referenceDate,
      accountId: p.accountId,
      action: 'INTEREST',
      ...title(p.assetId),
      quantity: null,
      price: null,
      charges: null,
      total: p.interestReceived,
      opening: true,
      loadId: p.loadId,
    }));

  const moved: BrTitleEntry[] = movements
    .filter((m) => !m.reversed)
    .map((m) => ({
      id: m.id,
      date: m.tradeDate,
      accountId: m.accountId,
      action: m.eventType,
      ...title(m.assetId),
      quantity: m.quantity,
      price: m.quantity && m.gross ? roundMoney(m.gross / m.quantity) : null,
      charges: sumMoney([m.incomeTax, m.iof, m.fees]),
      total: m.eventType === 'FEE' ? m.fees : m.gross,
      opening: false,
      loadId: null,
    }));

  const informed: BrTitleEntry[] = balances.map((balance) => ({
    id: `balance-${balance.assetId}-${balance.accountId}-${balance.valuationDate}`,
    date: balance.valuationDate,
    accountId: balance.accountId,
    action: 'BALANCE',
    ...title(balance.assetId),
    quantity: null,
    price: null,
    charges: null,
    total: balance.grossBalance,
    opening: false,
    loadId: null,
    balance,
  }));

  return [...purchases, ...interest, ...moved, ...informed].sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''));
}
