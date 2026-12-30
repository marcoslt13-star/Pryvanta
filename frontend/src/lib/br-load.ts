import type { BrTitleEntry } from '@/lib/br-title-entries';
import type { BrOpeningLoadData, BrPosition } from '@/types/br-position';

export type BrEntryDeletion =
  | { kind: 'remove'; loadId: string }
  | { kind: 'update'; loadId: string; data: BrOpeningLoadData };

/** A saved load as the body that writes it again, unchanged. */
function loadData(rows: readonly BrPosition[]): BrOpeningLoadData {
  const [first] = rows;
  const shown = rows.flatMap((row) => row.valuation?.valuationDate ?? []).sort();
  return {
    replacesLoadId: first.loadId ?? undefined,
    assetId: first.assetId,
    accountId: first.accountId,
    referenceDate: shown[shown.length - 1] ?? (first.referenceDate as string),
    isAggregate: first.isAggregate,
    interestReceived: first.interestReceived,
    rows: rows.map((row) => ({
      applicationId: row.id,
      applicationDate: row.applicationDate,
      integralisationDate: row.integralisationDate,
      amount: row.amount,
      quantity: row.quantity,
      purchaseCosts: row.purchaseCosts,
      grossBalance: row.valuation?.grossBalance ?? null,
      netBalance: row.valuation?.netBalance ?? null,
      incomeTax: row.valuation?.incomeTax ?? null,
      iof: row.valuation?.iof ?? null,
      custodyFee: row.valuation?.custodyFee ?? null,
      contractedRate: row.contractedRate,
    })),
  };
}

/**
 * What takes one line of an opening load away: the other purchases stay, and
 * a load left with no purchase goes whole. `null` if the line no longer exists.
 */
export function brEntryDeletion(
  positions: readonly BrPosition[],
  entry: Pick<BrTitleEntry, 'id' | 'loadId' | 'action'>,
): BrEntryDeletion | null {
  const { loadId } = entry;
  if (!loadId) return null;
  const load = positions.filter((position) => position.loadId === loadId);
  if (load.length === 0) return null;
  if (entry.action === 'INTEREST') {
    return { kind: 'update', loadId, data: { ...loadData(load), interestReceived: null } };
  }
  const rest = load.filter((position) => position.id !== entry.id);
  if (rest.length === load.length) return null;
  if (rest.length === 0) return { kind: 'remove', loadId };
  return { kind: 'update', loadId, data: loadData(rest) };
}
