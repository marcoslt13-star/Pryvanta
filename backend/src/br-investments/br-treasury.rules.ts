/**
 * Tesouro Direto balances from the official prices
 * (docs/specs/brazil-investments.md section 15). Pure: nothing here reads or
 * writes. Net, taxes and custody are estimates; `null` is unknown, never zero.
 */
import { daysBetweenYMD } from "../common/date-utils";
import { roundMoney, sumMoney } from "../common/round.util";
import { BrTitleKind } from "./br-asset.constants";
import { regressiveRate } from "./br-monthly-income.rules";

/** The file's name of each kind of title. */
export const TREASURY_FILE_NAMES: Readonly<Record<BrTitleKind, string>> = {
  SELIC: "Tesouro Selic",
  PREFIXADO: "Tesouro Prefixado",
  PREFIXADO_JUROS: "Tesouro Prefixado com Juros Semestrais",
  IPCA: "Tesouro IPCA+",
  IPCA_JUROS: "Tesouro IPCA+ com Juros Semestrais",
  RENDA_MAIS: "Tesouro Renda+ Aposentadoria Extra",
  EDUCA_MAIS: "Tesouro Educa+",
};

/** Decree 6.306/2007, annex: share of the gain taken on day 1 to day 30. */
export const IOF_PERCENT_BY_DAY: readonly number[] = [
  96, 93, 90, 86, 83, 80, 76, 73, 70, 66, 63, 60, 56, 53, 50, 46, 43, 40, 36,
  33, 30, 26, 23, 20, 16, 13, 10, 6, 3, 0,
];

const CUSTODY_YEARLY = 0.002;
/** Tesouro Selic pays custody only above this total, per person. */
export const SELIC_CUSTODY_FREE = 10_000;
/** Their custody depends on the income paid, which is not worked out. */
const CUSTODY_UNKNOWN: readonly BrTitleKind[] = ["RENDA_MAIS", "EDUCA_MAIS"];

export const treasuryKey = (fileName: string, maturityDate: string): string =>
  `${fileName}|${maturityDate}`;

export interface BrTreasuryFigures {
  gross: number;
  incomeTax: number | null;
  iof: number | null;
  custodyFee: number | null;
  net: number | null;
}

export interface BrTreasuryLot {
  titleKind: BrTitleKind;
  quantity: number;
  price: number;
  principal: number | null;
  applicationDate: string | null;
  priceDate: string;
  /** Gross of every Selic purchase of the reader; `null` when one is unknown. */
  selicTotal: number | null;
}

export const treasuryGross = (quantity: number, price: number): number =>
  roundMoney(quantity * price, 2);

function custody(
  lot: BrTreasuryLot,
  gross: number,
  days: number,
): number | null {
  if (CUSTODY_UNKNOWN.includes(lot.titleKind)) return null;
  let base = gross;
  if (lot.titleKind === "SELIC") {
    if (lot.selicTotal === null) return null;
    const excess = Math.max(0, lot.selicTotal - SELIC_CUSTODY_FREE);
    base = lot.selicTotal > 0 ? (gross * excess) / lot.selicTotal : 0;
  }
  return roundMoney((base * CUSTODY_YEARLY * days) / 365, 2);
}

export function treasuryFigures(lot: BrTreasuryLot): BrTreasuryFigures {
  const gross = treasuryGross(lot.quantity, lot.price);
  const days =
    lot.applicationDate === null
      ? null
      : daysBetweenYMD(lot.applicationDate, lot.priceDate);
  let iof: number | null = null;
  let incomeTax: number | null = null;
  if (days !== null && lot.principal !== null) {
    const gain = Math.max(0, roundMoney(gross - lot.principal));
    const iofPercent =
      days >= 30 ? 0 : IOF_PERCENT_BY_DAY[Math.max(days, 1) - 1];
    iof = roundMoney((gain * iofPercent) / 100, 2);
    incomeTax = roundMoney(roundMoney(gain - iof) * regressiveRate(days), 2);
  }
  const custodyFee = days === null ? null : custody(lot, gross, days);
  const net =
    iof === null || incomeTax === null || custodyFee === null
      ? null
      : roundMoney(gross - sumMoney([iof, incomeTax, custodyFee]));
  return { gross, incomeTax, iof, custodyFee, net };
}
