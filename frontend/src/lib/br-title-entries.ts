import { roundMoney, sumMoney } from '@/lib/format';
import type { BrAsset } from '@/types/br-asset';
import type { BrMovement, BrPosition } from '@/types/br-position';

export type BrEntryAction = 'BUY' | 'INTEREST' | 'AMORTISATION' | 'REDEMPTION' | 'MATURITY' | 'FEE' | 'COME_COTAS';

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
}

/**
 * What was entered as already held (which writes no movement) and every
 * movement that was not reversed, newest first.
 */
export function brTitleEntries(
  positions: readonly BrPosition[],
  movements: readonly BrMovement[],
  assets: readonly BrAsset[],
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

  return [...purchases, ...interest, ...moved].sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''));
}
