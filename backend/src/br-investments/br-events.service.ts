import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { roundMoney, sumMoney } from "../common/round.util";
import { DataSource, EntityManager, In, MoreThanOrEqual } from "typeorm";
import { withScopedDb } from "../common/db/scoped-db";
import { tr } from "../i18n/translate";
import { BrCashService } from "./br-cash.service";
import { BrEventPlan, BR_UNIT_PRODUCTS, planEvent } from "./br-event.rules";
import { activeEvents, BrLot, replayLots } from "./br-ledger.rules";
import { assertBrazilMarketEnabled } from "./br-market.util";
import { assertBalancesConsistent } from "./br-position.rules";
import { assertAccountAccepts } from "./br-positions.service";
import { BrFundBalance, fundBalanceList } from "./br-fund-balance.rules";
import { quotaBalances } from "./br-quota-balance.rules";
import { BrSummary, Flow, summarize, yearlyRate } from "./br-summary.rules";
import {
  BrConfirmEventDto,
  BrEventInputDto,
  BrReversalDto,
} from "./dto/br-event.dto";
import { Transaction } from "../transactions/entities/transaction.entity";
import { BrApplication } from "./entities/br-application.entity";
import { BrAsset } from "./entities/br-asset.entity";
import { BrEventAllocation } from "./entities/br-event-allocation.entity";
import { BrEvent } from "./entities/br-event.entity";
import { BrOpeningLoad } from "./entities/br-opening-load.entity";
import { BrValuation } from "./entities/br-valuation.entity";

export interface BrPortfolioTitle {
  assetId: string;
  accountId: string;
  lots: BrLot[];
  summary: BrSummary;
}

export interface BrPortfolioEvent {
  id: string;
  assetId: string;
  accountId: string;
  eventType: string;
  tradeDate: string;
  quantity: number | null;
  gross: number;
  incomeTax: number;
  iof: number;
  fees: number;
  note: string | null;
  reversed: boolean;
}

/** A total is `null` while a title is incomplete; `known*` holds the rest. */
export interface BrPortfolioTotals {
  invested: number | null;
  grossProfit: number | null;
  netProfit: number | null;
  knownNetProfit: number;
  totalPercent: number | null;
  yearlyPercent: number | null;
  taxesAndFees: number | null;
  incompleteTitles: number;
}

export interface BrPortfolio {
  titles: BrPortfolioTitle[];
  events: BrPortfolioEvent[];
  balances: BrFundBalance[];
  totals: BrPortfolioTotals;
}

export interface BrEventEffect {
  principal: number | null;
  quantity: number | null;
  received: number;
}

export interface BrEventPreview {
  before: BrEventEffect;
  after: BrEventEffect;
  cash: number;
  incomeTax: number;
  incomeTaxEstimated: boolean;
  principalBack: number | null;
  profit: number | null;
  closes: number;
  duplicate: boolean;
}

/** What a movement moves in the account: negative leaves it. */
function cashMoved(plan: BrEventPlan): number {
  if (plan.eventType === "COME_COTAS") return 0;
  if (plan.eventType === "BUY") return -roundMoney(plan.gross + plan.fees);
  if (plan.eventType === "FEE") return -plan.fees;
  return roundMoney(plan.gross - plan.incomeTax - plan.iof - plan.fees);
}

/** The quantity or quotas a movement was about; `null` when it had none. */
function movedQuantity(event: BrEvent, rows: Rows): number | null {
  if (event.eventType === "BUY") {
    return (
      rows.applications.find((a) => a.id === event.applicationId)?.quantity ??
      null
    );
  }
  const parts = rows.allocations
    .filter((part) => part.eventId === event.id)
    .map((part) => part.quantity);
  return parts.length === 0 || parts.some((q) => q === null)
    ? null
    : sumMoney(parts as number[], 8);
}

interface Rows {
  applications: BrApplication[];
  events: BrEvent[];
  allocations: BrEventAllocation[];
  valuations: BrValuation[];
  loads: BrOpeningLoad[];
  fundAssetIds: Set<string>;
}

@Injectable()
export class BrEventsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly cash: BrCashService,
  ) {}

  portfolio(userId: string): Promise<BrPortfolio> {
    return withScopedDb(this.dataSource, async (m) => {
      await assertBrazilMarketEnabled(m, userId);
      return this.build(await this.read(m, userId));
    });
  }

  preview(userId: string, input: BrEventInputDto): Promise<BrEventPreview> {
    return withScopedDb(this.dataSource, async (m) => {
      await assertBrazilMarketEnabled(m, userId);
      const { plan, rows, asset } = await this.plan(m, userId, input);
      if (input.cashAccountId && cashMoved(plan) !== 0) {
        await this.cash.assertAccount(m, userId, input.cashAccountId, asset);
      }
      return this.effect(input, plan, rows);
    });
  }

  confirm(userId: string, input: BrConfirmEventDto): Promise<BrPortfolio> {
    return withScopedDb(this.dataSource, async (m) => {
      await assertBrazilMarketEnabled(m, userId);
      const events = m.getRepository(BrEvent);
      const done = await events.findOne({
        where: { userId, idempotencyKey: input.idempotencyKey },
      });
      if (done) return this.build(await this.read(m, userId));

      const { plan, asset } = await this.plan(m, userId, input);
      let applicationId: string | null = null;
      if (plan.eventType === "BUY") {
        const applications = m.getRepository(BrApplication);
        const saved = await applications.save(
          applications.create({
            userId,
            loadId: null,
            assetId: input.assetId,
            accountId: input.accountId,
            applicationDate: plan.tradeDate,
            integralisationDate: input.integralisationDate ?? null,
            amount: plan.gross,
            quantity: input.quantity ?? null,
            purchaseCosts: plan.fees || null,
            contractedRate: input.contractedRate ?? null,
          }),
        );
        applicationId = saved.id;
      }
      const moved = cashMoved(plan);
      const cashTransactionId =
        input.cashAccountId && moved !== 0
          ? await this.cash.post(m, userId, asset, {
              accountId: input.cashAccountId,
              amount: moved,
              date: plan.tradeDate,
              eventType: plan.eventType,
            })
          : null;
      const buy = plan.eventType === "BUY";
      const event = await events.save(
        events.create({
          userId,
          assetId: input.assetId,
          accountId: input.accountId,
          applicationId,
          reversedEventId: null,
          idempotencyKey: input.idempotencyKey,
          eventType: plan.eventType,
          tradeDate: plan.tradeDate,
          gross: plan.gross,
          incomeTax: plan.incomeTax,
          iof: plan.iof,
          // The costs of a purchase live on the purchase, not twice.
          fees: buy ? 0 : plan.fees,
          note: input.note ?? null,
          cashTransactionId,
        }),
      );
      if (plan.allocations.length > 0) {
        await m.getRepository(BrEventAllocation).insert(
          plan.allocations.map((part) => ({
            ...part,
            userId,
            eventId: event.id,
          })),
        );
      }
      await this.dropTreasuryBalances(m, userId, input, plan.tradeDate);
      await this.writeBalances(m, userId, input, plan, asset, event);
      return this.build(await this.read(m, userId));
    });
  }

  /**
   * An automatic balance on or after a change describes the old quantity; the
   * next Treasury update works it out again.
   */
  private async dropTreasuryBalances(
    m: EntityManager,
    userId: string,
    title: { assetId: string; accountId: string },
    from: string,
  ): Promise<void> {
    const held = await m.getRepository(BrApplication).find({
      where: {
        userId,
        assetId: title.assetId,
        accountId: title.accountId,
      },
    });
    if (held.length === 0) return;
    await m.getRepository(BrValuation).delete({
      userId,
      applicationId: In(held.map((row) => row.id)),
      valuationDate: MoreThanOrEqual(from),
      source: "TREASURY",
    });
  }

  /**
   * The balances a movement brings with it: the gross left on a purchase
   * redeemed by value, a fund's quota value, or what the statement shows.
   * Stamped with the movement's own time, so a reversal finds them and they
   * are not older than it.
   */
  private async writeBalances(
    m: EntityManager,
    userId: string,
    input: BrEventInputDto,
    plan: BrEventPlan,
    asset: BrAsset,
    event: BrEvent,
  ): Promise<void> {
    const write = async (
      values: {
        applicationId: string;
        grossBalance: number | null;
        netBalance: number | null;
        incomeTax?: number | null;
      }[],
    ) => {
      if (values.length === 0) return;
      await m.getRepository(BrValuation).upsert(
        values.map((value) => ({
          incomeTax: null,
          iof: null,
          custodyFee: null,
          ...value,
          userId,
          valuationDate: plan.tradeDate,
          source: "INFORMED" as const,
          createdAt: event.createdAt,
        })),
        ["applicationId", "valuationDate"],
      );
    };
    const given = (value: number | null | undefined) =>
      value == null ? null : roundMoney(value);
    if (plan.balanceLeft) {
      await write([
        { ...plan.balanceLeft, netBalance: given(input.balanceNet) },
      ]);
      return;
    }
    const byQuota =
      asset.product === "FUND" &&
      !!input.quotaValue &&
      (plan.eventType === "BUY" || plan.eventType === "REDEMPTION");
    const gross = given(input.balanceGross);
    const net = given(input.balanceNet);
    if (!byQuota && gross === null && net === null) return;

    const rows = await this.read(m, userId);
    const mine = (row: { assetId: string; accountId: string }) =>
      row.assetId === input.assetId && row.accountId === input.accountId;
    const open = replayLots(
      rows.applications.filter(mine),
      rows.events.filter(mine),
      rows.allocations,
      rows.valuations,
    ).filter((lot) => !lot.closed);
    if (open.length === 0) return;

    if (byQuota) {
      await write(
        quotaBalances(open, asset, input.quotaValue!, plan.tradeDate) ?? [],
      );
      return;
    }
    assertBalancesConsistent(gross, net, asset.product);
    // One figure for the title, shared by what each purchase still holds.
    const weights = open.map((lot) =>
      BR_UNIT_PRODUCTS.includes(asset.product) ? lot.quantity : lot.principal,
    );
    const known = weights.every((w) => w !== null);
    const total = known ? sumMoney(weights as number[], 8) : 0;
    if (open.length > 1 && !total) return;
    const share = (value: number | null, index: number) =>
      value === null || open.length === 1
        ? value
        : roundMoney((value * (weights[index] as number)) / total);
    await write(
      open.map((lot, index) => ({
        applicationId: lot.id,
        grossBalance: share(gross, index),
        netBalance: share(net, index),
      })),
    );
  }

  /** The account a movement posted to, for the recompute after a reversal. */
  cashAccountOf(userId: string, eventId: string): Promise<string | null> {
    return withScopedDb(this.dataSource, async (m) => {
      const event = await m
        .getRepository(BrEvent)
        .findOne({ where: { id: eventId, userId } });
      if (!event?.cashTransactionId) return null;
      const row = await m.getRepository(Transaction).findOne({
        where: { id: event.cashTransactionId, userId },
      });
      return row?.accountId ?? null;
    });
  }

  /** A correction reverses; the original row stays (INV-BR-001). */
  reverse(
    userId: string,
    id: string,
    input: BrReversalDto,
  ): Promise<BrPortfolio> {
    return withScopedDb(this.dataSource, async (m) => {
      await assertBrazilMarketEnabled(m, userId);
      const events = m.getRepository(BrEvent);
      const target = await events.findOne({ where: { id, userId } });
      if (!target) {
        throw new NotFoundException(
          tr("errors.brInvestments.eventNotFound", "Movement not found"),
        );
      }
      await this.lockPurchases(m, userId, target.assetId, target.accountId);
      const rows = await this.read(m, userId);
      const active = activeEvents(rows.events);
      if (!active.some((event) => event.id === id)) {
        return this.build(rows);
      }
      const used = (eventId: string) =>
        rows.allocations
          .filter((part) => part.eventId === eventId)
          .map((part) => part.applicationId);
      const mine = new Set(
        target.applicationId ? [target.applicationId] : used(id),
      );
      const dependent = active.some(
        (other) =>
          other.id !== id &&
          (target.applicationId !== null ||
            other.createdAt > target.createdAt) &&
          used(other.id).some((applicationId) => mine.has(applicationId)),
      );
      if (dependent) {
        throw new BadRequestException(
          tr(
            "errors.brInvestments.reverseLaterFirst",
            "Reverse the later movement first",
          ),
        );
      }
      if (target.cashTransactionId) {
        await this.cash.remove(m, userId, target.cashTransactionId);
      }
      // The balances the movement wrote describe a position it no longer made.
      const written = rows.valuations.filter(
        (value) =>
          value.valuationDate === target.tradeDate &&
          value.createdAt.getTime() === target.createdAt.getTime(),
      );
      for (const value of written) {
        await m.getRepository(BrValuation).delete({ id: value.id, userId });
      }
      await this.dropTreasuryBalances(m, userId, target, target.tradeDate);
      await events.save(
        events.create({
          userId,
          assetId: target.assetId,
          accountId: target.accountId,
          applicationId: null,
          reversedEventId: target.id,
          idempotencyKey: input.idempotencyKey,
          eventType: "REVERSAL",
          tradeDate: target.tradeDate,
          gross: 0,
          incomeTax: 0,
          iof: 0,
          fees: 0,
          note: input.reason,
        }),
      );
      return this.build(await this.read(m, userId));
    });
  }

  /** INV-BR-002: the purchases are locked, in id order, before being read. */
  private async lockPurchases(
    m: EntityManager,
    userId: string,
    assetId: string,
    accountId: string,
  ): Promise<void> {
    await m.getRepository(BrApplication).find({
      where: { userId, assetId, accountId },
      order: { id: "ASC" },
      lock: { mode: "pessimistic_write" },
    });
  }

  private async plan(
    m: EntityManager,
    userId: string,
    input: BrEventInputDto,
  ): Promise<{ plan: BrEventPlan; rows: Rows; asset: BrAsset }> {
    const asset = await m
      .getRepository(BrAsset)
      .findOne({ where: { id: input.assetId, userId } });
    if (!asset) {
      throw new NotFoundException(
        tr("errors.brInvestments.assetNotFound", "Asset not found"),
      );
    }
    await assertAccountAccepts(m, userId, input.accountId, asset);
    await this.lockPurchases(m, userId, asset.id, input.accountId);
    const all = await this.read(m, userId);
    const mine = <T extends { assetId: string; accountId: string }>(row: T) =>
      row.assetId === asset.id && row.accountId === input.accountId;
    const rows: Rows = {
      ...all,
      applications: all.applications.filter(mine),
      events: all.events.filter(mine),
      loads: all.loads.filter(mine),
    };
    const lots = replayLots(
      rows.applications,
      rows.events,
      rows.allocations,
      rows.valuations,
    );
    return { plan: planEvent(input, asset, lots), rows, asset };
  }

  private effect(
    input: BrEventInputDto,
    plan: BrEventPlan,
    rows: Rows,
  ): BrEventPreview {
    const state = (value: Rows) => {
      const lots = replayLots(
        value.applications,
        value.events,
        value.allocations,
        value.valuations,
      );
      const open = lots.filter((lot) => !lot.closed);
      const quantities = open.map((lot) => lot.quantity);
      return {
        principal: summarize(lots, value.events, value.loads).summary.principal,
        quantity: quantities.some((q) => q === null)
          ? null
          : quantities.reduce<number>((sum, q) => sum + (q as number), 0),
        received: summarize(lots, value.events, value.loads).summary.received!,
      };
    };
    const before = state(rows);
    const id = "preview";
    const event = {
      ...plan,
      id,
      reversedEventId: null,
      applicationId: plan.eventType === "BUY" ? id : null,
      createdAt: new Date(),
      fees: plan.eventType === "BUY" ? 0 : plan.fees,
    } as unknown as BrEvent;
    const after = state({
      ...rows,
      applications:
        plan.eventType === "BUY"
          ? [
              ...rows.applications,
              {
                id,
                loadId: null,
                amount: plan.gross,
                quantity: input.quantity ?? null,
                applicationDate: plan.tradeDate,
                createdAt: new Date(),
              } as BrApplication,
            ]
          : rows.applications,
      events: [...rows.events, event],
      allocations: [
        ...rows.allocations,
        ...plan.allocations.map(
          (part) => ({ ...part, eventId: id }) as BrEventAllocation,
        ),
      ],
    });
    const out = plan.eventType === "BUY" || plan.eventType === "FEE";
    const parts = plan.allocations.map((part) => part.principal);
    const principalBack = parts.some((p) => p === null)
      ? null
      : parts.reduce<number>((sum, p) => sum + (p as number), 0);
    const net = roundMoney(plan.gross - plan.incomeTax - plan.iof - plan.fees);
    return {
      before,
      after,
      cash: Math.abs(cashMoved(plan)),
      incomeTax: plan.incomeTax,
      incomeTaxEstimated: plan.incomeTaxEstimated,
      principalBack,
      profit:
        out || principalBack === null || plan.eventType === "COME_COTAS"
          ? null
          : net - principalBack,
      closes: plan.allocations.filter((part) => part.closes).length,
      duplicate: activeEvents(rows.events).some(
        (other) =>
          other.eventType === plan.eventType &&
          other.tradeDate === plan.tradeDate &&
          other.gross === plan.gross,
      ),
    };
  }

  private async read(m: EntityManager, userId: string): Promise<Rows> {
    const where = { userId };
    return {
      applications: await m.getRepository(BrApplication).find({
        where,
        order: { applicationDate: "ASC", createdAt: "ASC", id: "ASC" },
      }),
      events: await m.getRepository(BrEvent).find({
        where,
        order: { tradeDate: "DESC", createdAt: "DESC", id: "ASC" },
      }),
      allocations: await m.getRepository(BrEventAllocation).find({ where }),
      valuations: await m.getRepository(BrValuation).find({ where }),
      loads: await m.getRepository(BrOpeningLoad).find({ where }),
      fundAssetIds: new Set(
        (
          await m
            .getRepository(BrAsset)
            .find({ where: { userId, product: "FUND" } })
        ).map((asset) => asset.id),
      ),
    };
  }

  private build(rows: Rows): BrPortfolio {
    const keys = new Map(
      rows.applications.map((a) => [`${a.assetId}:${a.accountId}`, a]),
    );
    const flows: (Flow[] | null)[] = [];
    const titles = [...keys.values()].flatMap(({ assetId, accountId }) => {
      const mine = <T extends { assetId: string; accountId: string }>(row: T) =>
        row.assetId === assetId && row.accountId === accountId;
      const events = rows.events.filter(mine);
      const lots = replayLots(
        rows.applications.filter(mine),
        events,
        rows.allocations,
        rows.valuations,
      );
      // Every purchase was reversed: nothing is held and nothing was.
      if (lots.length === 0) return [];
      const result = summarize(lots, events, rows.loads.filter(mine));
      flows.push(result.flows);
      return [{ assetId, accountId, lots, summary: result.summary }];
    });
    const summaries = titles.map((title) => title.summary);
    const known = summaries.filter((s) => s.netProfit !== null);
    const sum = (values: number[]) => sumMoney(values, 4);
    const complete = known.length === summaries.length;
    const invested = complete ? sum(known.map((s) => s.invested!)) : null;
    const netProfit = complete ? sum(known.map((s) => s.netProfit!)) : null;
    const gross = summaries.map((s) => s.grossProfit);
    const active = new Set(activeEvents(rows.events).map((e) => e.id));
    return {
      titles,
      balances: fundBalanceList(rows, rows.fundAssetIds),
      events: rows.events
        .filter((e) => e.eventType !== "REVERSAL")
        .map((e) => ({
          id: e.id,
          assetId: e.assetId,
          accountId: e.accountId,
          eventType: e.eventType,
          tradeDate: e.tradeDate,
          quantity: movedQuantity(e, rows),
          gross: e.gross,
          incomeTax: e.incomeTax,
          iof: e.iof,
          fees: e.fees,
          note: e.note,
          reversed: !active.has(e.id),
        })),
      totals: {
        invested,
        netProfit,
        knownNetProfit: sum(known.map((s) => s.netProfit!)),
        grossProfit: gross.some((g) => g === null)
          ? null
          : sum(gross as number[]),
        taxesAndFees: summaries.some((s) => s.onRedemption === null)
          ? null
          : sum(summaries.flatMap((s) => [s.taxes, s.fees, s.onRedemption!])),
        totalPercent:
          netProfit === null || !invested ? null : netProfit / invested,
        yearlyPercent: flows.some((f) => f === null)
          ? null
          : yearlyRate(flows.flatMap((f) => f as Flow[])),
        incompleteTitles: summaries.length - known.length,
      },
    };
  }
}
