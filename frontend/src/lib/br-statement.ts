import { roundMoney, sumMoney } from "@/lib/format";
import type { BrProduct } from "@/types/br-asset";

export type BrCharge = "incomeTax" | "iof" | "custodyFee";

export interface BrStatementLayout {
  /** The charges this product's statement shows. */
  charges: readonly BrCharge[];
  /** The balance worked out from the other one; `null` when both are typed. */
  derived: "grossBalance" | "netBalance" | null;
}

export interface BrStatementValues {
  grossBalance?: number | null;
  netBalance?: number | null;
  incomeTax?: number | null;
  iof?: number | null;
  custodyFee?: number | null;
}

const BANK: BrStatementLayout = {
  charges: ["incomeTax", "iof"],
  derived: "netBalance",
};
const EXEMPT: BrStatementLayout = { charges: [], derived: "netBalance" };
/** Priced by the market: the net is not the gross less the charges. */
const MARKET: BrStatementLayout = { charges: [], derived: null };

const LAYOUTS: Partial<Record<BrProduct, BrStatementLayout>> = {
  TESOURO_DIRETO: {
    charges: ["incomeTax", "iof", "custodyFee"],
    derived: "grossBalance",
  },
  LCI: { charges: ["iof"], derived: "netBalance" },
  LCA: EXEMPT,
  CRA: MARKET,
};

export const brStatementLayout = (product: BrProduct): BrStatementLayout =>
  LAYOUTS[product] ?? BANK;

/**
 * The balance the statement does not show. `undefined` while a figure it needs
 * is missing: the field is then typed, never worked out with a zero.
 */
export function derivedBalance(
  layout: BrStatementLayout,
  values: BrStatementValues,
  decimals: number,
): number | undefined {
  if (!layout.derived) return undefined;
  const fromNet = layout.derived === "grossBalance";
  const source = fromNet ? values.netBalance : values.grossBalance;
  const charges = layout.charges.map((charge) => values[charge]);
  if (source == null || charges.some((value) => value == null))
    return undefined;
  const total = sumMoney(charges as number[], decimals);
  return roundMoney(fromNet ? source + total : source - total, decimals);
}

/** The row with its worked-out balance filled in. */
export function withDerivedBalance<T extends BrStatementValues>(
  layout: BrStatementLayout,
  values: T,
  decimals: number,
): T {
  const derived = derivedBalance(layout, values, decimals);
  return derived === undefined
    ? values
    : { ...values, [layout.derived!]: derived };
}
