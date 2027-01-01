import {
  ConflictException,
  Injectable,
  Logger,
  Optional,
  ServiceUnavailableException,
} from "@nestjs/common";
import { Cron } from "@nestjs/schedule";
import { DataSource, EntityManager, In } from "typeorm";
import { withScopedDb } from "../common/db/scoped-db";
import { withSystemContext, withUserContext } from "../common/db/with-context";
import { sumMoney } from "../common/round.util";
import {
  afterWakeSettles,
  WakeSettleService,
} from "../common/jobs/wake-settle.service";
import { tr } from "../i18n/translate";
import { BrDerivedState } from "./br-derived-state";
import { replayLots } from "./br-ledger.rules";
import { assertBrazilMarketEnabled } from "./br-market.util";
import { BrTreasuryPrices } from "./br-treasury-file";
import { BrTreasuryPricesService } from "./br-treasury-prices.service";
import {
  BrTreasuryFigures,
  TREASURY_FILE_NAMES,
  treasuryFigures,
  treasuryGross,
  treasuryKey,
} from "./br-treasury.rules";
import { BrApplication } from "./entities/br-application.entity";
import { BrAsset } from "./entities/br-asset.entity";
import { BrEventAllocation } from "./entities/br-event-allocation.entity";
import { BrEvent } from "./entities/br-event.entity";
import { BrValuation } from "./entities/br-valuation.entity";

/** Why a purchase is left as it is. */
export type BrTreasurySkip =
  "terms" | "quantity" | "notListed" | "beforePurchase" | "informed";

export interface BrTreasuryRow {
  applicationId: string;
  accountId: string;
  assetName: string;
  currencyCode: string;
  applicationDate: string | null;
  quantity: number | null;
  price: number | null;
  previousGross: number | null;
  previousDate: string | null;
  figures: BrTreasuryFigures | null;
  skipped: BrTreasurySkip | null;
}

export interface BrTreasuryPlan {
  /** `null` when there is no Tesouro Direto purchase to price. */
  priceDate: string | null;
  rows: BrTreasuryRow[];
  /** The price file is still arriving: ask again. */
  pending?: boolean;
}

/**
 * The one statement that writes an automatic balance. The `WHERE` on the
 * conflict is what keeps an informed balance (INV-BR-009).
 */
const WRITE_BALANCE = `
  INSERT INTO br_valuations
    (user_id, application_id, valuation_date, gross_balance, net_balance,
     income_tax, iof, custody_fee, source, created_at)
  VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'TREASURY', now())
  ON CONFLICT (application_id, valuation_date) DO UPDATE SET
    gross_balance = EXCLUDED.gross_balance,
    net_balance = EXCLUDED.net_balance,
    income_tax = EXCLUDED.income_tax,
    iof = EXCLUDED.iof,
    custody_fee = EXCLUDED.custody_fee,
    created_at = now()
  WHERE br_valuations.source = 'TREASURY'`;

const HOLDERS = `
  SELECT DISTINCT a.user_id AS "userId"
    FROM br_applications a
    JOIN br_assets s ON s.id = a.asset_id
    JOIN user_preferences p ON p.user_id = a.user_id
   WHERE s.product = 'TESOURO_DIRETO' AND p.brazil_market_enabled`;

@Injectable()
export class BrTreasuryService {
  private readonly logger = new Logger(BrTreasuryService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly prices: BrTreasuryPricesService,
    private readonly derived: BrDerivedState,
    @Optional() private readonly wakeSettle?: WakeSettleService,
  ) {}

  /** What `apply` would write, through the same planning. Writes nothing. */
  async preview(userId: string): Promise<BrTreasuryPlan> {
    if (!(await this.holds(userId))) return { priceDate: null, rows: [] };
    const prices = await this.pricesOrThrow();
    if (prices === "pending") {
      return { priceDate: null, rows: [], pending: true };
    }
    return withScopedDb(this.dataSource, async (m) => {
      await assertBrazilMarketEnabled(m, userId);
      return this.plan(m, userId, prices);
    });
  }

  /** Writes what the preview of `priceDate` showed. Repeating it is harmless. */
  async apply(userId: string, priceDate: string): Promise<BrTreasuryPlan> {
    const prices = await this.pricesOrThrow();
    if (prices === "pending" || prices.priceDate !== priceDate) {
      throw new ConflictException(
        tr(
          "errors.brInvestments.treasuryPriceChanged",
          "The Treasury prices changed. Open the update again.",
        ),
      );
    }
    return this.write(userId, prices);
  }

  @Cron("0 13 * * 1-5", { timeZone: "America/Sao_Paulo" })
  async scheduledUpdate(): Promise<void> {
    await afterWakeSettles(this.wakeSettle, "Tesouro Direto balances", () =>
      this.updateEveryHolder(),
    );
  }

  /** Public so a test can run the job without the clock. */
  async updateEveryHolder(): Promise<void> {
    try {
      const holders = await withSystemContext(() =>
        withScopedDb(
          this.dataSource,
          (m) => m.query(HOLDERS) as Promise<{ userId: string }[]>,
        ),
      );
      if (holders.length === 0) return;
      const prices = await this.prices.latest();
      if (!prices) return;
      for (const { userId } of holders) {
        try {
          await withUserContext(userId, () => this.write(userId, prices));
        } catch (error) {
          this.logger.error(
            `Tesouro Direto balances failed for user ${userId}: ${messageOf(error)}`,
          );
        }
      }
    } catch (error) {
      this.logger.error(
        `Tesouro Direto balances could not run: ${messageOf(error)}`,
      );
    }
  }

  private async write(
    userId: string,
    prices: BrTreasuryPrices,
  ): Promise<BrTreasuryPlan> {
    const plan = await withScopedDb(this.dataSource, async (m) => {
      await assertBrazilMarketEnabled(m, userId);
      // The lock a movement takes, so none lands between plan and write.
      await m.getRepository(BrApplication).find({
        where: { userId },
        order: { id: "ASC" },
        lock: { mode: "pessimistic_write" },
      });
      const planned = await this.plan(m, userId, prices);
      for (const row of planned.rows) {
        if (!row.figures) continue;
        const { gross, net, incomeTax, iof, custodyFee } = row.figures;
        await m.query(WRITE_BALANCE, [
          userId,
          row.applicationId,
          prices.priceDate,
          gross,
          net,
          incomeTax,
          iof,
          custodyFee,
        ]);
      }
      return planned;
    });
    const accounts = plan.rows
      .filter((row) => row.figures)
      .map((row) => row.accountId);
    if (accounts.length > 0) this.derived.changed(userId, accounts);
    return plan;
  }

  private holds(userId: string): Promise<boolean> {
    return withScopedDb(this.dataSource, async (m) => {
      await assertBrazilMarketEnabled(m, userId);
      const assets = await m
        .getRepository(BrAsset)
        .find({ where: { userId, product: "TESOURO_DIRETO" } });
      if (assets.length === 0) return false;
      const held = await m.getRepository(BrApplication).count({
        where: { userId, assetId: In(assets.map((asset) => asset.id)) },
      });
      return held > 0;
    });
  }

  private async pricesOrThrow(): Promise<BrTreasuryPrices | "pending"> {
    const prices = await this.prices.latestWithin();
    if (!prices) {
      throw new ServiceUnavailableException(
        tr(
          "errors.brInvestments.treasuryUnavailable",
          "Tesouro Transparente did not answer. The balances were not changed.",
        ),
      );
    }
    return prices;
  }

  private async plan(
    m: EntityManager,
    userId: string,
    { priceDate, prices }: BrTreasuryPrices,
  ): Promise<BrTreasuryPlan> {
    const assets = new Map(
      (
        await m
          .getRepository(BrAsset)
          .find({ where: { userId, product: "TESOURO_DIRETO" } })
      ).map((asset) => [asset.id, asset]),
    );
    const applications = await m.getRepository(BrApplication).find({
      where: { userId, assetId: In([...assets.keys()]) },
      order: { applicationDate: "ASC", createdAt: "ASC", id: "ASC" },
    });
    if (applications.length === 0) return { priceDate: null, rows: [] };
    const ids = applications.map((row) => row.id);
    const events = await m.getRepository(BrEvent).find({ where: { userId } });
    const allocations = await m
      .getRepository(BrEventAllocation)
      .find({ where: { userId, applicationId: In(ids) } });
    const valuations = await m.getRepository(BrValuation).find({
      where: { userId, applicationId: In(ids) },
      order: { valuationDate: "ASC" },
    });
    const latest = new Map(valuations.map((v) => [v.applicationId, v]));
    const informed = new Set(
      valuations
        .filter((v) => v.valuationDate === priceDate && v.source === "INFORMED")
        .map((v) => v.applicationId),
    );
    // The position as it was on the price date.
    const lots = replayLots(
      applications,
      events.filter((event) => event.tradeDate <= priceDate),
      allocations,
      [],
    ).filter((lot) => !lot.closed);
    const byId = new Map(applications.map((row) => [row.id, row]));

    const entries = lots.map((lot) => {
      const application = byId.get(lot.id)!;
      const asset = assets.get(application.assetId)!;
      const { titleKind, maturityDate } = asset;
      const price =
        titleKind && maturityDate
          ? (prices.get(
              treasuryKey(TREASURY_FILE_NAMES[titleKind], maturityDate),
            ) ?? null)
          : null;
      const skipped: BrTreasurySkip | null =
        !titleKind || !maturityDate
          ? "terms"
          : lot.applicationDate !== null && lot.applicationDate > priceDate
            ? "beforePurchase"
            : lot.quantity === null
              ? "quantity"
              : price === null
                ? "notListed"
                : informed.has(lot.id)
                  ? "informed"
                  : null;
      return { lot, application, asset, price, skipped };
    });

    // Custody of Tesouro Selic depends on the total of all Selic purchases.
    const selic = entries.filter(
      (e) => e.asset.titleKind === "SELIC" && e.skipped !== "beforePurchase",
    );
    const selicTotal = selic.some(
      (e) => e.lot.quantity === null || e.price === null,
    )
      ? null
      : sumMoney(
          selic.map((e) => treasuryGross(e.lot.quantity!, e.price!)),
          2,
        );

    const rows = entries.map(
      ({ lot, application, asset, price, skipped }): BrTreasuryRow => {
        const before = latest.get(lot.id);
        return {
          applicationId: lot.id,
          accountId: application.accountId,
          assetName: asset.name,
          currencyCode: asset.currencyCode,
          applicationDate: lot.applicationDate,
          quantity: lot.quantity,
          price,
          previousGross: before?.grossBalance ?? null,
          previousDate: before?.valuationDate ?? null,
          figures: skipped
            ? null
            : treasuryFigures({
                titleKind: asset.titleKind!,
                quantity: lot.quantity!,
                price: price!,
                principal: lot.principal,
                applicationDate: lot.applicationDate,
                priceDate,
                selicTotal,
              }),
          skipped,
        };
      },
    );
    return { priceDate, rows };
  }
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
