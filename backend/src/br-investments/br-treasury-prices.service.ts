import { Injectable, Logger } from "@nestjs/common";
import { ProviderHealthService } from "../provider-health/provider-health.service";
import { BrTreasuryPrices, readLatestPrices } from "./br-treasury-file";

const PROVIDER = "tesouro_transparente";
export const TREASURY_PRICE_URL =
  "https://www.tesourotransparente.gov.br/ckan/dataset/df56aa42-484a-4a59-8184-7676580c81e3/resource/796d2059-14e9-44e3-80c9-2d9e30b405c1/download/precotaxatesourodireto.csv";
/** The file is about 15 MB and the server is slow. */
const TIMEOUT_MS = 180_000;
const MAX_BYTES = 64 * 1024 * 1024;
/** A confirmation reads the prices its preview showed. */
const CACHE_MS = 60 * 60_000;
/** A failed download is not asked for again by the reader still waiting on it. */
const FAILED_MS = 30_000;
/** Under the web proxy's limit on one request. */
export const TREASURY_WAIT_MS = 20_000;

/** The lines of a response as they arrive; nothing is written to disk. */
export async function* linesOf(
  body: AsyncIterable<Uint8Array>,
  maxBytes: number = MAX_BYTES,
): AsyncGenerator<string> {
  const decoder = new TextDecoder();
  let rest = "";
  let read = 0;
  for await (const chunk of body) {
    read += chunk.byteLength;
    if (read > maxBytes) throw new Error("The price file is too large");
    const parts = (rest + decoder.decode(chunk, { stream: true })).split("\n");
    rest = parts.pop() ?? "";
    yield* parts;
  }
  if (rest !== "") yield rest;
}

/** The newest published prices, or `null`: never a stand-in value. */
@Injectable()
export class BrTreasuryPricesService {
  private readonly logger = new Logger(BrTreasuryPricesService.name);
  private cached: { at: number; value: BrTreasuryPrices } | null = null;
  private pending: Promise<BrTreasuryPrices | null> | null = null;
  private failedAt = 0;

  constructor(private readonly health: ProviderHealthService) {}

  latest(): Promise<BrTreasuryPrices | null> {
    if (this.cached && Date.now() - this.cached.at < CACHE_MS) {
      return Promise.resolve(this.cached.value);
    }
    this.pending ??= this.download()
      .then((value) => {
        if (!value) this.failedAt = Date.now();
        return value;
      })
      .finally(() => {
        this.pending = null;
      });
    return this.pending;
  }

  /**
   * `latest` for a request that cannot wait out the download: "pending" while
   * it goes on, so the reader asks again.
   */
  async latestWithin(
    waitMs: number = TREASURY_WAIT_MS,
  ): Promise<BrTreasuryPrices | null | "pending"> {
    if (!this.pending && Date.now() - this.failedAt < FAILED_MS) return null;
    let timer: NodeJS.Timeout | undefined;
    const wait = new Promise<"pending">((resolve) => {
      timer = setTimeout(() => resolve("pending"), waitMs);
    });
    try {
      return await Promise.race([this.latest(), wait]);
    } finally {
      clearTimeout(timer);
    }
  }

  private async download(): Promise<BrTreasuryPrices | null> {
    const context = "Tesouro Direto price file";
    let admission;
    try {
      admission = this.health.assertAvailable(PROVIDER);
    } catch (error) {
      this.health.logFailure(this.logger, PROVIDER, context, error);
      return null;
    }
    const startedAt = Date.now();
    this.logger.log(`${context}: downloading`);
    try {
      const response = await fetch(TREASURY_PRICE_URL, {
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      const value =
        response.ok && response.body
          ? await readLatestPrices(
              linesOf(response.body as unknown as AsyncIterable<Uint8Array>),
            )
          : null;
      this.health.recordSuccess(PROVIDER);
      this.logger.log(`${context}: ${Date.now() - startedAt} ms`);
      if (value) this.cached = { at: Date.now(), value };
      else this.logger.warn(`${context} could not be read`);
      return value;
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
