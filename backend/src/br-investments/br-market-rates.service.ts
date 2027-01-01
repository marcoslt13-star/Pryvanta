import { Injectable, Logger } from "@nestjs/common";
import { todayYMD } from "../common/date-utils";
import { isRecord } from "../common/helpers/is-record";
import { isCalendarDate } from "../common/validators/is-calendar-date.validator";
import { ExchangeRateService } from "../currencies/exchange-rate.service";
import { ProviderHealthService } from "../provider-health/provider-health.service";

const PROVIDER = "bcb";
const BASE_URL = "https://api.bcb.gov.br/dados/serie";
const TIMEOUT_MS = 10_000;

/** The central bank's series (SGS) behind each index, all in percent. */
const SERIES = {
  /** CDI, yearly, 252-day base. */
  cdi: 4389,
  /** The Selic in force (not the target), yearly, 252-day base. */
  selic: 1178,
  /** IPCA accumulated over the last 12 months. */
  ipca: 13522,
} as const;

export type BrIndexName = keyof typeof SERIES;

export interface BrDatedFigure {
  value: number;
  /** The day (yyyy-MM-dd) the figure is for. */
  date: string;
}

export type BrMarketRates = Record<
  BrIndexName | "eur" | "usd",
  BrDatedFigure | null
>;

/** `[{ data: "31/12/2026", valor: "11.15" }]`, newest last; null when unreadable. */
export function parseSeries(body: unknown): BrDatedFigure | null {
  const row: unknown = Array.isArray(body) ? body[body.length - 1] : null;
  if (!isRecord(row)) return null;
  const { data, valor } = row;
  if (typeof data !== "string" || typeof valor !== "string") return null;
  const [day, month, year] = data.split("/");
  const date = `${year}-${month}-${day}`;
  const value = Number(valor);
  if (valor.trim() === "" || !Number.isFinite(value)) return null;
  return isCalendarDate(date) ? { value, date } : null;
}

/**
 * The indexes and currency rates shown on the dashboard. A figure that could
 * not be obtained is `null`, never a default.
 */
@Injectable()
export class BrMarketRatesService {
  private readonly logger = new Logger(BrMarketRatesService.name);
  constructor(
    private readonly health: ProviderHealthService,
    private readonly exchangeRates: ExchangeRateService,
  ) {}

  async latest(): Promise<BrMarketRates> {
    const [cdi, selic, ipca, eur, usd] = await Promise.all([
      this.index("cdi"),
      this.index("selic"),
      this.index("ipca"),
      this.currency("EUR"),
      this.currency("USD"),
    ]);
    return { cdi, selic, ipca, eur, usd };
  }

  index(name: BrIndexName): Promise<BrDatedFigure | null> {
    return this.fetchSeries(SERIES[name]);
  }

  /** What one unit of `from` is worth in BRL, through the system's own rates. */
  private async currency(from: string): Promise<BrDatedFigure | null> {
    const today = todayYMD();
    try {
      // Fills the stored span from the exchange rate provider when it is empty.
      await this.exchangeRates.getRateForDate(from, "BRL", today);
      const found = await this.exchangeRates.resolveStoredRate(
        from,
        "BRL",
        today,
      );
      return found.rate === null || found.observedOn === null
        ? null
        : { value: found.rate, date: found.observedOn };
    } catch (error) {
      this.logger.warn(
        `Could not read ${from}/BRL: ${error instanceof Error ? error.message : String(error)}`,
      );
      return null;
    }
  }

  private async fetchSeries(series: number): Promise<BrDatedFigure | null> {
    const context = `SGS series ${series}`;
    let admission;
    try {
      admission = this.health.assertAvailable(PROVIDER);
    } catch (error) {
      this.health.logFailure(this.logger, PROVIDER, context, error);
      return null;
    }
    try {
      const response = await fetch(
        `${BASE_URL}/bcdata.sgs.${series}/dados/ultimos/1?formato=json`,
        {
          headers: { Accept: "application/json" },
          signal: AbortSignal.timeout(TIMEOUT_MS),
        },
      );
      const body: unknown = response.ok ? await response.json() : null;
      this.health.recordSuccess(PROVIDER);
      return parseSeries(body);
    } catch (error) {
      const counted = this.health.recordFailure(PROVIDER, error);
      if (!counted && admission === "probe") {
        this.health.releaseProbe(PROVIDER);
      }
      this.health.logFailure(this.logger, PROVIDER, context, error);
      return null;
    }
  }
}
