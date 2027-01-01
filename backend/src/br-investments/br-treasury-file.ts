/**
 * The Tesouro Nacional price file: semicolon separated, decimal comma,
 * dd/mm/yyyy dates, every day since 2004 in no guaranteed order. Only the rows
 * of the newest price date are kept.
 */
import { isCalendarDate } from "../common/validators/is-calendar-date.validator";
import { treasuryKey } from "./br-treasury.rules";

export interface BrTreasuryPrices {
  priceDate: string;
  /** Redemption price by `treasuryKey(file name, maturity)`. */
  prices: ReadonlyMap<string, number>;
}

const COLUMNS = [
  "Tipo Titulo",
  "Data Vencimento",
  "Data Base",
  "PU Venda Manha",
] as const;

function toYmd(text: string): string | null {
  const [day, month, year] = text.split("/");
  const date = `${year}-${month}-${day}`;
  return isCalendarDate(date) ? date : null;
}

/** `null` when the header is not the expected one or no row can be read. */
export async function readLatestPrices(
  lines: AsyncIterable<string>,
): Promise<BrTreasuryPrices | null> {
  let columns: number[] | null = null;
  let priceDate = "";
  const prices = new Map<string, number>();
  for await (const line of lines) {
    const cells = line
      .replace(/^\uFEFF/, "")
      .trim()
      .split(";");
    if (columns === null) {
      columns = COLUMNS.map((name) => cells.indexOf(name));
      if (columns.includes(-1)) return null;
      continue;
    }
    const [kind, maturity, base, price] = columns.map((i) => cells[i] ?? "");
    const date = toYmd(base);
    const matures = toYmd(maturity);
    const value = Number(price.replace(",", "."));
    if (!date || !matures || !(value > 0) || date < priceDate) continue;
    if (date > priceDate) {
      priceDate = date;
      prices.clear();
    }
    prices.set(treasuryKey(kind, matures), value);
  }
  return priceDate === "" ? null : { priceDate, prices };
}
