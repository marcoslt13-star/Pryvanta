import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { DataSource, EntityManager } from "typeorm";
import { withScopedDb } from "../common/db/scoped-db";
import { tr } from "../i18n/translate";
import { BrEventPlan, planEvent } from "./br-event.rules";
import { activeEvents, BrLot, replayLots } from "./br-ledger.rules";
import { assertBrazilMarketEnabled } from "./br-market.util";
import { assertAccountAccepts } from "./br-positions.service";
import { BrSummary, Flow, summarize, yearlyRate } from "./br-summary.rules";
import {
  BrConfirmEventDto,
  BrEventInputDto,
  BrReversalDto,
} from "./dto/br-event.dto";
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
  principalBack: number | null;
  profit: number | null;
  closes: number;
  duplicate: boolean;
}

interface Rows {
  applications: BrApplication[];
  events: BrEvent[];
  allocations: BrEventAllocation[];
  valuations: BrValuation[];
  loads: BrOpeningLoad[];
}

@Injectable()
export class BrEventsService {
  constructor(private readonly dataSource: DataSource) {}

  portfolio(userId: string): Promise<BrPortfolio> {
    return withScopedDb(this.dataSource, async (m) => {
      await assertBrazilMarketEnabled(m, userId);
      return this.build(await this.read(m, userId));
    });
  }

  preview(userId: string, input: BrEventInputDto): Promise<BrEventPreview> {
    return withScopedDb(this.dataSource, async (m) => {
      await assertBrazilMarketEnabled(m, userId);
      const { plan, rows } = await this.plan(m, userId, input);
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

      const { plan } = await this.plan(m, userId, input);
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
          }),
        );
        applicationId = saved.id;
      }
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
      if (plan.balanceLeft) {
        await m.getRepository(BrValuation).upsert(
          {
            userId,
            applicationId: plan.balanceLeft.applicationId,
            valuationDate: plan.tradeDate,
            grossBalance: plan.balanceLeft.grossBalance,
            netBalance: null,
            createdAt: new Date(),
          },
          ["applicationId", "valuationDate"],
        );
      }
      return this.build(await this.read(m, userId));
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
  ): Promise<{ plan: BrEventPlan; rows: Rows }> {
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
    return { plan: planEvent(input, asset.product, lots), rows };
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
    const net = plan.gross - plan.incomeTax - plan.iof - plan.fees;
    const cash =
      plan.eventType === "BUY"
        ? plan.gross + plan.fees
        : plan.eventType === "FEE"
          ? plan.fees
          : plan.eventType === "COME_COTAS"
            ? 0
            : net;
    return {
      before,
      after,
      cash,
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
    const sum = (values: number[]) =>
      values.reduce((a, b) => Math.round((a + b) * 10000) / 10000, 0);
    const complete = known.length === summaries.length;
    const invested = complete ? sum(known.map((s) => s.invested!)) : null;
    const netProfit = complete ? sum(known.map((s) => s.netProfit!)) : null;
    const gross = summaries.map((s) => s.grossProfit);
    const active = new Set(activeEvents(rows.events).map((e) => e.id));
    return {
      titles,
      events: rows.events
        .filter((e) => e.eventType !== "REVERSAL")
        .map((e) => ({
          id: e.id,
          assetId: e.assetId,
          accountId: e.accountId,
          eventType: e.eventType,
          tradeDate: e.tradeDate,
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
