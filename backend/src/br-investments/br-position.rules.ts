import { BadRequestException } from "@nestjs/common";
import { addDaysYMD, todayYMD } from "../common/date-utils";
import { roundMoney, sumMoney } from "../common/round.util";
import { tr } from "../i18n/translate";
import { BrProduct } from "./br-asset.constants";
import { BrOpeningLoadDto, BrOpeningRowDto } from "./dto/br-position.dto";

/** The products whose exemption depends on the integralisation date (spec 5.1). */
const INTEGRALISATION_PRODUCTS: readonly BrProduct[] = ["LCI", "LCA", "CRA"];

export interface BrOpeningRow {
  applicationDate: string | null;
  integralisationDate: string | null;
  amount: number | null;
  quantity: number | null;
  purchaseCosts: number | null;
  grossBalance: number | null;
  netBalance: number | null;
  incomeTax: number | null;
  iof: number | null;
  custodyFee: number | null;
  contractedRate: number | null;
}

/** A total is `null` as soon as one row does not know the figure. */
export interface BrOpeningTotals {
  count: number;
  amount: number | null;
  grossBalance: number | null;
  netBalance: number | null;
}

function refuse(key: string, fallback: string): never {
  throw new BadRequestException(tr(`errors.brInvestments.${key}`, fallback));
}

/** A day of slack: the server's day is not the reader's. */
export function assertNotInFuture(date: string): void {
  if (date > addDaysYMD(todayYMD(), 1)) {
    refuse("futureDate", "A date cannot be in the future");
  }
}

/**
 * Priced by the market: the net is what a sale would fetch today and the gross
 * is the contracted curve, so either may be the larger.
 */
const MARKET_PRICED_PRODUCTS: readonly BrProduct[] = ["CRA", "CRI"];

export function assertBalancesConsistent(
  gross: number | null,
  net: number | null,
  product: BrProduct,
): void {
  if (MARKET_PRICED_PRODUCTS.includes(product)) return;
  if (gross !== null && net !== null && net > gross) {
    refuse(
      "netAboveGross",
      "The net balance cannot be larger than the gross balance",
    );
  }
}

function normalizeRow(row: BrOpeningRowDto, decimals: number): BrOpeningRow {
  const money = (value: number | null | undefined) =>
    value == null ? null : roundMoney(value, decimals);
  return {
    applicationDate: row.applicationDate ?? null,
    integralisationDate: row.integralisationDate ?? null,
    amount: money(row.amount),
    quantity: row.quantity ?? null,
    purchaseCosts: money(row.purchaseCosts),
    grossBalance: money(row.grossBalance),
    netBalance: money(row.netBalance),
    incomeTax: money(row.incomeTax),
    iof: money(row.iof),
    custodyFee: money(row.custodyFee),
    contractedRate: row.contractedRate ?? null,
  };
}

/** Refuses a load that says something impossible; never fills an unknown. */
export function toOpeningRows(
  input: BrOpeningLoadDto,
  product: BrProduct,
  decimals: number,
): BrOpeningRow[] {
  assertNotInFuture(input.referenceDate);
  if (input.isAggregate && input.rows.length !== 1) {
    refuse("aggregateOneRow", "An aggregate position has a single row");
  }
  return input.rows.map((source) => {
    const row = normalizeRow(source, decimals);
    if (input.isAggregate) {
      if (row.applicationDate !== null) {
        refuse("aggregateNoDate", "An aggregate position has no purchase date");
      }
      if (row.grossBalance === null && row.netBalance === null) {
        refuse("balanceRequired", "Inform the gross or the net balance");
      }
    } else if (row.applicationDate === null || row.amount === null) {
      refuse(
        "dateAndAmountRequired",
        "Each purchase needs a date and an amount",
      );
    }
    if (
      row.integralisationDate !== null &&
      !INTEGRALISATION_PRODUCTS.includes(product)
    ) {
      refuse("noIntegralisation", "This product has no integralisation date");
    }
    for (const date of [row.applicationDate, row.integralisationDate]) {
      if (date !== null && date > input.referenceDate) {
        refuse(
          "dateAfterReference",
          "A purchase cannot be later than the date of the balance",
        );
      }
    }
    assertBalancesConsistent(row.grossBalance, row.netBalance, product);
    return row;
  });
}

export function openingTotals(
  rows: readonly BrOpeningRow[],
  decimals: number,
): BrOpeningTotals {
  const total = (pick: (row: BrOpeningRow) => number | null) => {
    const known = rows.map(pick).filter((value) => value !== null);
    return known.length === rows.length ? sumMoney(known, decimals) : null;
  };
  return {
    count: rows.length,
    amount: total((row) => row.amount),
    grossBalance: total((row) => row.grossBalance),
    netBalance: total((row) => row.netBalance),
  };
}
