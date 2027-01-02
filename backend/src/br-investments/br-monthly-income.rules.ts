import { roundMoney, sumMoney } from "../common/round.util";
import { activeEvents, BrLot, netOf } from "./br-ledger.rules";
import { BrRows } from "./br-market-value";
import { lotsAsOf } from "./br-series";
import { BrProduct, BrRateForm } from "./br-asset.constants";

/**
 * What each title yields in one month (docs/specs/brazil-investments.md
 * section 13): realised from the balances entered, otherwise a forecast over
 * the contracted rate and the index the user expects.
 */

/** Expected yearly index rates, in percent. */
export interface BrIndexRates {
  cdi?: number;
  ipca?: number;
  selic?: number;
}

export type BrIncomeGap =
  "balance" | "rate" | "cdi" | "ipca" | "selic" | "date" | "iof" | "tax";

export interface BrMonthlyIncome {
  assetId: string;
  accountId: string;
  name: string;
  /** What the reader groups titles by; `null` when the asset row is gone. */
  product: BrProduct | null;
  currencyCode: string;
  basis: "REALIZED" | "FORECAST";
  /** Net of income tax; `null` when `missing` says why. */
  amount: number | null;
  /** What `amount` is a fraction of. */
  base: number | null;
  /** A fraction: 0.01 is 1%. */
  percent: number | null;
  missing: BrIncomeGap | null;
  /** The two balance dates of a realised figure. */
  from: string | null;
  to: string | null;
}

const PLACES = 4;
const DAY = 86_400_000;
const IOF_DAYS = 30;
const EXEMPT_UNTIL = "2026-12-31";
const AFTER_EXEMPTION_RATE = 0.05;
const REGRESSIVE = new Set<BrProduct>([
  "CDB",
  "RDB",
  "LC",
  "LF",
  "TESOURO_DIRETO",
]);
const EXEMPTIBLE = new Set<BrProduct>(["LCI", "LCA", "CRI", "CRA", "LIG"]);

/** Law 11.033/2004 art. 1. */
export function regressiveRate(days: number): number {
  if (days <= 180) return 0.225;
  if (days <= 360) return 0.2;
  return days <= 720 ? 0.175 : 0.15;
}

/** Specification 5.1; `null` when a date that decides it is unknown. */
export function exemptibleRate(
  issue: string | null,
  integralisation: string | null,
): number | null {
  const after = (date: string | null) => date !== null && date > EXEMPT_UNTIL;
  if (after(issue) || after(integralisation)) return AFTER_EXEMPTION_RATE;
  return issue === null || integralisation === null ? null : 0;
}

export function monthlyRate(
  form: BrRateForm,
  contracted: number,
  rates: BrIndexRates,
): number | { missing: "cdi" | "ipca" | "selic" } {
  const month = (yearly: number) => Math.pow(1 + yearly, 1 / 12) - 1;
  const r = contracted / 100;
  if (form === "PREFIXED") return month(r);
  const key =
    form === "IPCA_PLUS" ? "ipca" : form === "SELIC_PLUS" ? "selic" : "cdi";
  const index = rates[key];
  if (index === undefined) return { missing: key };
  if (form === "CDI_PERCENT") return month(index / 100) * r;
  return month((1 + index / 100) * (1 + r) - 1);
}

interface Title {
  assetId: string;
  accountId: string;
}

interface Figure {
  amount: number;
  base: number;
}

/** The net balance of the lots held, all dated `date`; `null` otherwise. */
function netAt(lots: readonly BrLot[], date: string): number | null {
  const held = lots.filter((lot) => !lot.closed);
  const known = held.every(
    (lot) => lot.balanceDate === date && lot.netBalance !== null,
  );
  return known
    ? sumMoney(
        held.map((lot) => lot.netBalance as number),
        PLACES,
      )
    : null;
}

function realised(
  rows: BrRows,
  title: Title,
  month: string,
): (Figure & { from: string; to: string }) | null {
  const mine = rows.applications.filter(
    (a) => a.assetId === title.assetId && a.accountId === title.accountId,
  );
  const ids = new Set(mine.map((a) => a.id));
  const dates = rows.valuations
    .filter((v) => ids.has(v.applicationId))
    .map((v) => v.valuationDate)
    .sort();
  const [year, number] = month.split("-").map(Number);
  const previous = new Date(Date.UTC(year, number - 2, 1))
    .toISOString()
    .slice(0, 7);
  const from = dates.filter((d) => d.startsWith(previous)).pop();
  const to = dates.filter((d) => d.startsWith(month)).pop();
  if (!from || !to) return null;

  const own = { ...rows, applications: mine };
  const start = netAt(lotsAsOf(own, from), from);
  const end = netAt(lotsAsOf(own, to), to);
  if (start === null || end === null) return null;

  const between = (date: string) => date > from && date <= to;
  const bought = mine.filter(
    (a) => a.applicationDate !== null && between(a.applicationDate),
  );
  if (bought.some((a) => a.amount === null)) return null;
  const applied = sumMoney(
    bought.map((a) => (a.amount as number) + (a.purchaseCosts ?? 0)),
    PLACES,
  );
  const received = sumMoney(
    activeEvents(rows.events)
      .filter(
        (e) =>
          e.assetId === title.assetId &&
          e.accountId === title.accountId &&
          e.eventType !== "BUY" &&
          e.eventType !== "COME_COTAS" &&
          between(e.tradeDate),
      )
      .map((e) => netOf(e)),
    PLACES,
  );
  const base = sumMoney([start, applied], PLACES);
  if (base <= 0) return null;
  return {
    amount: roundMoney(end - start - applied + received, PLACES),
    base,
    from,
    to,
  };
}

function forecast(
  rows: BrRows,
  title: Title,
  monthEnd: string,
  rates: BrIndexRates,
): Figure | { missing: BrIncomeGap } {
  const asset = rows.assets.get(title.assetId);
  const byId = new Map(rows.applications.map((a) => [a.id, a]));
  const held = lotsAsOf(rows, monthEnd).filter((lot) => {
    const application = byId.get(lot.id);
    return (
      !lot.closed &&
      application?.assetId === title.assetId &&
      application.accountId === title.accountId
    );
  });
  const amounts: number[] = [];
  const balances: number[] = [];
  for (const lot of held) {
    if (lot.grossBalance === null || lot.stale) return { missing: "balance" };
    const contracted =
      byId.get(lot.id)?.contractedRate ?? asset?.contractedRate ?? null;
    if (!asset?.rateForm || contracted === null) return { missing: "rate" };
    const rate = monthlyRate(asset.rateForm, contracted, rates);
    if (typeof rate !== "number") return rate;

    let tax: number | null;
    if (lot.applicationDate === null) return { missing: "date" };
    const days = Math.round(
      (Date.parse(monthEnd) - Date.parse(lot.applicationDate)) / DAY,
    );
    if (days < IOF_DAYS) return { missing: "iof" };
    if (REGRESSIVE.has(asset.product)) tax = regressiveRate(days);
    else if (EXEMPTIBLE.has(asset.product)) {
      tax = exemptibleRate(asset.issueDate, lot.integralisationDate);
      if (tax === null) return { missing: "date" };
    } else return { missing: "tax" };

    const gross = roundMoney(lot.grossBalance * rate, PLACES);
    amounts.push(roundMoney(gross - gross * tax, PLACES));
    balances.push(lot.grossBalance);
  }
  return {
    amount: sumMoney(amounts, PLACES),
    base: sumMoney(balances, PLACES),
  };
}

/** `month` is `YYYY-MM`; one line per title still held at its end. */
export function monthlyIncome(
  rows: BrRows,
  month: string,
  rates: BrIndexRates,
): BrMonthlyIncome[] {
  const [year, number] = month.split("-").map(Number);
  const monthEnd = new Date(Date.UTC(year, number, 0))
    .toISOString()
    .slice(0, 10);
  const byId = new Map(rows.applications.map((a) => [a.id, a]));
  const titles = new Map<string, Title>();
  for (const lot of lotsAsOf(rows, monthEnd)) {
    const application = byId.get(lot.id);
    if (lot.closed || !application) continue;
    const { assetId, accountId } = application;
    titles.set(`${assetId}|${accountId}`, { assetId, accountId });
  }

  return [...titles.values()]
    .map((title): BrMonthlyIncome => {
      const asset = rows.assets.get(title.assetId);
      const head = {
        ...title,
        name: asset?.name ?? "",
        product: asset?.product ?? null,
        currencyCode: asset?.currencyCode ?? "BRL",
      };
      const done = realised(rows, title, month);
      const figure = done ?? forecast(rows, title, monthEnd, rates);
      const basis = done ? "REALIZED" : "FORECAST";
      const period = { from: done?.from ?? null, to: done?.to ?? null };
      if ("missing" in figure) {
        return {
          ...head,
          basis,
          ...period,
          amount: null,
          base: null,
          percent: null,
          missing: figure.missing,
        };
      }
      return {
        ...head,
        basis,
        ...period,
        amount: figure.amount,
        base: figure.base,
        percent: figure.base > 0 ? figure.amount / figure.base : null,
        missing: null,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}
