import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { DataSource, EntityManager, In } from "typeorm";
import {
  Account,
  AccountSubType,
  AccountType,
} from "../accounts/entities/account.entity";
import { withScopedDb } from "../common/db/scoped-db";
import { moneyDecimalsFor, roundMoney, sumMoney } from "../common/round.util";
import { Currency } from "../currencies/entities/currency.entity";
import { tr } from "../i18n/translate";
import { InvestmentTransaction } from "../securities/entities/investment-transaction.entity";
import { replayLots } from "./br-ledger.rules";
import { assertBrazilMarketEnabled } from "./br-market.util";
import { loadBrRows } from "./br-market-value";
import {
  BrIndexRates,
  BrMonthlyIncome,
  monthlyIncome,
} from "./br-monthly-income.rules";
import {
  assertBalancesConsistent,
  assertNotInFuture,
  BrOpeningRow,
  BrOpeningTotals,
  openingTotals,
  toOpeningRows,
} from "./br-position.rules";
import { enteredValuations } from "./br-fund-balance.rules";
import { quotaBalances } from "./br-quota-balance.rules";
import {
  BrBalanceKeyDto,
  BrBalancesDto,
  BrConfirmOpeningLoadDto,
  BrOpeningLoadDto,
  BrQuotaValueDto,
} from "./dto/br-position.dto";
import { BrApplication } from "./entities/br-application.entity";
import { BrAsset } from "./entities/br-asset.entity";
import { BrEventAllocation } from "./entities/br-event-allocation.entity";
import { BrEvent } from "./entities/br-event.entity";
import { BrOpeningLoad } from "./entities/br-opening-load.entity";
import { BrValuation, BrValuationSource } from "./entities/br-valuation.entity";

export interface BrPosition {
  id: string;
  loadId: string | null;
  assetId: string;
  accountId: string;
  applicationDate: string | null;
  integralisationDate: string | null;
  amount: number | null;
  quantity: number | null;
  purchaseCosts: number | null;
  contractedRate: number | null;
  isAggregate: boolean;
  referenceDate: string | null;
  interestReceived: number | null;
  /** The newest balance, informed or automatic. */
  valuation: BrPositionBalance | null;
  /** The newest one the user informed: what a correction starts from. */
  informedValuation: BrPositionBalance | null;
}

export interface BrPositionBalance {
  valuationDate: string;
  grossBalance: number | null;
  netBalance: number | null;
  incomeTax: number | null;
  iof: number | null;
  custodyFee: number | null;
  source: BrValuationSource;
}

function balanceOf(value: BrValuation): BrPositionBalance {
  return {
    valuationDate: value.valuationDate,
    grossBalance: value.grossBalance,
    netBalance: value.netBalance,
    incomeTax: value.incomeTax,
    iof: value.iof,
    custodyFee: value.custodyFee,
    source: value.source,
  };
}

export interface BrOpeningPreview {
  rows: BrOpeningRow[];
  totals: BrOpeningTotals;
  /** Zero-based rows that look like a purchase already registered. */
  likelyDuplicates: number[];
}

/** INV-BR-004; the database trigger is the guard against a concurrent write. */
export async function assertAccountAccepts(
  m: EntityManager,
  userId: string,
  accountId: string,
  asset: BrAsset,
): Promise<void> {
  const account = await m
    .getRepository(Account)
    .findOne({ where: { id: accountId, userId } });
  if (
    !account ||
    account.isClosed ||
    account.accountType !== AccountType.INVESTMENT ||
    account.accountSubType === AccountSubType.INVESTMENT_CASH
  ) {
    throw new BadRequestException(
      tr(
        "errors.brInvestments.accountNotBrokerage",
        "Choose an open brokerage account",
      ),
    );
  }
  if (account.currencyCode !== asset.currencyCode) {
    throw new BadRequestException(
      tr(
        "errors.brInvestments.accountCurrency",
        "The account and the title must use the same currency",
      ),
    );
  }
  // includes VOID: any row at all makes the account an international one.
  const international = await m
    .getRepository(InvestmentTransaction)
    .count({ where: { userId, accountId } });
  if (international > 0) {
    throw new BadRequestException(
      tr(
        "errors.brInvestments.accountMixed",
        "An account holds Brazilian titles or international investments, never both",
      ),
    );
  }
}

@Injectable()
export class BrPositionsService {
  constructor(private readonly dataSource: DataSource) {}

  monthlyIncome(
    userId: string,
    month: string,
    rates: BrIndexRates,
  ): Promise<BrMonthlyIncome[]> {
    return withScopedDb(this.dataSource, async (m) => {
      await assertBrazilMarketEnabled(m, userId);
      const held = await m
        .getRepository(BrApplication)
        .find({ where: { userId }, select: { accountId: true } });
      const accountIds = [...new Set(held.map((row) => row.accountId))];
      return monthlyIncome(
        await loadBrRows(m, userId, accountIds),
        month,
        rates,
      );
    });
  }

  findAll(userId: string): Promise<BrPosition[]> {
    return withScopedDb(this.dataSource, async (m) => {
      await assertBrazilMarketEnabled(m, userId);
      return this.list(m, userId);
    });
  }

  /** What `confirm` would write, through the same checks. */
  preview(userId: string, input: BrOpeningLoadDto): Promise<BrOpeningPreview> {
    return withScopedDb(this.dataSource, async (m) => {
      await assertBrazilMarketEnabled(m, userId);
      return this.plan(m, userId, input);
    });
  }

  confirm(
    userId: string,
    input: BrConfirmOpeningLoadDto,
  ): Promise<BrPosition[]> {
    return withScopedDb(this.dataSource, async (m) => {
      await assertBrazilMarketEnabled(m, userId);
      const loads = m.getRepository(BrOpeningLoad);
      const done = await loads.findOne({
        where: { userId, idempotencyKey: input.idempotencyKey },
      });
      if (done) return this.list(m, userId);

      const { rows } = await this.plan(m, userId, input);
      const load = await loads.save(
        loads.create({
          userId,
          assetId: input.assetId,
          accountId: input.accountId,
          idempotencyKey: input.idempotencyKey,
          referenceDate: input.referenceDate,
          isAggregate: input.isAggregate,
          interestReceived: input.interestReceived ?? null,
        }),
      );
      const applications = m.getRepository(BrApplication);
      const valuations = m.getRepository(BrValuation);
      for (const row of rows) {
        const {
          grossBalance,
          netBalance,
          incomeTax,
          iof,
          custodyFee,
          ...purchase
        } = row;
        const saved = await applications.save(
          applications.create({
            ...purchase,
            userId,
            loadId: load.id,
            assetId: input.assetId,
            accountId: input.accountId,
          }),
        );
        if (grossBalance !== null || netBalance !== null) {
          await valuations.save(
            valuations.create({
              userId,
              applicationId: saved.id,
              valuationDate: input.referenceDate,
              grossBalance,
              netBalance,
              incomeTax,
              iof,
              custodyFee,
            }),
          );
        }
      }
      return this.list(m, userId);
    });
  }

  /**
   * Corrects a load in place: a purchase keeps its id and its older balances,
   * and only the balance the form showed is replaced. Repeating it writes the
   * same thing.
   */
  updateLoad(
    userId: string,
    id: string,
    input: BrOpeningLoadDto,
  ): Promise<BrPosition[]> {
    return withScopedDb(this.dataSource, async (m) => {
      await assertBrazilMarketEnabled(m, userId);
      const loads = m.getRepository(BrOpeningLoad);
      const load = await loads.findOne({
        where: { id, userId },
        lock: { mode: "pessimistic_write" },
      });
      if (!load) {
        throw new NotFoundException(
          tr("errors.brInvestments.loadNotFound", "Opening balance not found"),
        );
      }
      const applications = m.getRepository(BrApplication);
      // The lock a movement takes, so none lands between the check and here.
      const current = await applications.find({
        where: { userId, loadId: id },
        order: { id: "ASC" },
        lock: { mode: "pessimistic_write" },
      });
      await this.assertNoMovements(m, userId, id);
      const { rows } = await this.plan(m, userId, {
        ...input,
        replacesLoadId: id,
      });
      const kept = new Set<string>();
      const known = new Set(current.map((row) => row.id));
      for (const [, row] of input.rows.entries()) {
        if (!row.applicationId) continue;
        if (!known.has(row.applicationId) || kept.has(row.applicationId)) {
          throw new NotFoundException(
            tr(
              "errors.brInvestments.applicationNotFound",
              "Purchase not found",
            ),
          );
        }
        kept.add(row.applicationId);
      }

      await loads.update(
        { id, userId },
        {
          assetId: input.assetId,
          accountId: input.accountId,
          referenceDate: input.referenceDate,
          isAggregate: input.isAggregate,
          interestReceived: input.interestReceived ?? null,
        },
      );
      for (const [, row] of current.entries()) {
        if (!kept.has(row.id)) {
          await applications.delete({ id: row.id, userId });
        }
      }

      const valuations = m.getRepository(BrValuation);
      // Automatic balances follow the old quantity and cost; drop them.
      if (kept.size > 0) {
        await valuations.delete({
          userId,
          applicationId: In([...kept]),
          source: "TREASURY",
        });
      }
      const history = await valuations.find({
        where: { userId, applicationId: In([...kept]) },
        order: { valuationDate: "ASC" },
      });
      const latest = new Map(history.map((v) => [v.applicationId, v]));
      const shown = [...latest.values()]
        .map((v) => v.valuationDate)
        .sort()
        .pop();
      for (const [index, planned] of rows.entries()) {
        const {
          grossBalance,
          netBalance,
          incomeTax,
          iof,
          custodyFee,
          ...purchase
        } = planned;
        const columns = {
          ...purchase,
          assetId: input.assetId,
          accountId: input.accountId,
        };
        let applicationId = input.rows[index].applicationId;
        if (applicationId) {
          await applications.update({ id: applicationId, userId }, columns);
        } else {
          const saved = await applications.save(
            applications.create({ ...columns, userId, loadId: id }),
          );
          applicationId = saved.id;
        }
        const before = latest.get(applicationId);
        const unchanged =
          before !== undefined &&
          before.grossBalance === grossBalance &&
          before.netBalance === netBalance &&
          before.incomeTax === incomeTax &&
          before.iof === iof &&
          before.custodyFee === custodyFee &&
          (before.valuationDate === input.referenceDate ||
            before.valuationDate !== shown);
        if (unchanged) continue;
        if (before) await valuations.delete({ id: before.id, userId });
        if (grossBalance !== null || netBalance !== null) {
          await valuations.upsert(
            {
              userId,
              applicationId,
              valuationDate: input.referenceDate,
              grossBalance,
              netBalance,
              incomeTax,
              iof,
              custodyFee,
              source: "INFORMED",
              // Still the opening's balance, not one entered on its own.
              createdAt: load.createdAt,
            },
            ["applicationId", "valuationDate"],
          );
        }
      }
      return this.list(m, userId);
    });
  }

  /** A load is undone as a whole; its purchases and balances go with it. */
  removeLoad(userId: string, id: string): Promise<void> {
    return withScopedDb(this.dataSource, async (m) => {
      await assertBrazilMarketEnabled(m, userId);
      await this.assertNoMovements(m, userId, id);
      const result = await m
        .getRepository(BrOpeningLoad)
        .delete({ id, userId });
      if (!result.affected) {
        throw new NotFoundException(
          tr("errors.brInvestments.loadNotFound", "Opening balance not found"),
        );
      }
    });
  }

  updateBalances(userId: string, input: BrBalancesDto): Promise<BrPosition[]> {
    return withScopedDb(this.dataSource, async (m) => {
      await assertBrazilMarketEnabled(m, userId);
      assertNotInFuture(input.valuationDate);
      const funds = input.funds ?? [];
      if (input.rows.length === 0 && funds.length === 0) {
        throw new BadRequestException(
          tr(
            "errors.brInvestments.balanceRequired",
            "Inform the gross or the net balance",
          ),
        );
      }
      const ids = input.rows.map((row) => row.applicationId);
      const found = await m
        .getRepository(BrApplication)
        .find({ where: { userId, id: In(ids) } });
      const byId = new Map(found.map((row) => [row.id, row]));
      const assets = await m.getRepository(BrAsset).find({
        where: { userId, id: In(found.map((row) => row.assetId)) },
      });
      const productOf = new Map(assets.map((a) => [a.id, a.product]));
      const writes: Partial<BrValuation>[] = [];
      // Every row is checked before any is written.
      for (const [, row] of input.rows.entries()) {
        const application = byId.get(row.applicationId);
        if (!application) {
          throw new NotFoundException(
            tr(
              "errors.brInvestments.applicationNotFound",
              "Purchase not found",
            ),
          );
        }
        if (
          application.applicationDate !== null &&
          application.applicationDate > input.valuationDate
        ) {
          throw new BadRequestException(
            tr(
              "errors.brInvestments.dateAfterReference",
              "A purchase cannot be later than the date of the balance",
            ),
          );
        }
        const gross =
          row.grossBalance == null ? null : roundMoney(row.grossBalance);
        const net = row.netBalance == null ? null : roundMoney(row.netBalance);
        if (gross === null && net === null) continue;
        assertBalancesConsistent(
          gross,
          net,
          productOf.get(application.assetId)!,
        );
        const charge = (value: number | null | undefined) =>
          value == null ? null : roundMoney(value);
        writes.push({
          userId,
          applicationId: application.id,
          valuationDate: input.valuationDate,
          grossBalance: gross,
          netBalance: net,
          incomeTax: charge(row.incomeTax),
          iof: charge(row.iof),
          custodyFee: charge(row.custodyFee),
          source: "INFORMED",
          createdAt: new Date(),
        });
      }
      // A fund informed by its quota value: every open purchase follows it.
      for (const [, fund] of funds.entries()) {
        writes.push(...(await this.fundBalances(m, userId, fund, input)));
      }
      if (writes.length > 0) {
        await m
          .getRepository(BrValuation)
          .upsert(writes, ["applicationId", "valuationDate"]);
      }
      return this.list(m, userId);
    });
  }

  /**
   * Removes the balance entered for a fund on a date; the one before it applies
   * again. Balances written by a movement or an opening load are not touched.
   */
  removeBalance(userId: string, key: BrBalanceKeyDto): Promise<void> {
    return withScopedDb(this.dataSource, async (m) => {
      await assertBrazilMarketEnabled(m, userId);
      const where = {
        userId,
        assetId: key.assetId,
        accountId: key.accountId,
      };
      const applications = await m.getRepository(BrApplication).find({ where });
      const valuations = m.getRepository(BrValuation);
      const entered = enteredValuations({
        applications,
        valuations: await valuations.find({
          where: {
            userId,
            valuationDate: key.valuationDate,
            applicationId: In(applications.map((a) => a.id)),
          },
        }),
        events: await m.getRepository(BrEvent).find({ where }),
        loads: await m.getRepository(BrOpeningLoad).find({ where }),
      });
      if (entered.length === 0) {
        throw new NotFoundException(
          tr("errors.brInvestments.balanceNotFound", "Balance not found"),
        );
      }
      await valuations.delete({ userId, id: In(entered.map((v) => v.id)) });
    });
  }

  private async fundBalances(
    m: EntityManager,
    userId: string,
    fund: BrQuotaValueDto,
    input: BrBalancesDto,
  ): Promise<Partial<BrValuation>[]> {
    const where = {
      userId,
      assetId: fund.assetId,
      accountId: fund.accountId,
    };
    const asset = await m
      .getRepository(BrAsset)
      .findOne({ where: { id: fund.assetId, userId } });
    const applications = await m
      .getRepository(BrApplication)
      .find({ where, order: { applicationDate: "ASC", id: "ASC" } });
    if (!asset || asset.product !== "FUND" || applications.length === 0) {
      throw new NotFoundException(
        tr("errors.brInvestments.assetNotFound", "Asset not found"),
      );
    }
    const events = await m.getRepository(BrEvent).find({ where });
    const allocations = await m.getRepository(BrEventAllocation).find({
      where: { userId, applicationId: In(applications.map((a) => a.id)) },
    });
    const open = replayLots(applications, events, allocations, []).filter(
      (lot) => !lot.closed,
    );
    if (
      open.some(
        (lot) =>
          lot.applicationDate !== null &&
          lot.applicationDate > input.valuationDate,
      )
    ) {
      throw new BadRequestException(
        tr(
          "errors.brInvestments.dateAfterReference",
          "A purchase cannot be later than the date of the balance",
        ),
      );
    }
    const balances = quotaBalances(
      open,
      asset,
      fund.quotaValue,
      input.valuationDate,
      { gross: fund.grossBalance, net: fund.netBalance },
    );
    if (balances === null) {
      throw new BadRequestException(
        tr(
          "errors.brInvestments.quantityUnknown",
          "A purchase has no quantity; undo its opening balance and enter it again",
        ),
      );
    }
    const gross = sumMoney(balances.map((balance) => balance.grossBalance));
    assertBalancesConsistent(
      gross,
      fund.netBalance == null ? null : roundMoney(fund.netBalance),
      asset.product,
    );
    return balances.map((balance) => ({
      ...balance,
      userId,
      valuationDate: input.valuationDate,
      iof: null,
      custodyFee: null,
      source: "INFORMED" as const,
      createdAt: new Date(),
    }));
  }

  private async assertNoMovements(
    m: EntityManager,
    userId: string,
    loadId: string,
  ): Promise<void> {
    const touched = await m
      .getRepository(BrEventAllocation)
      .count({ where: { userId, application: { loadId } } });
    if (touched > 0) {
      throw new BadRequestException(
        tr(
          "errors.brInvestments.loadHasMovements",
          "Its purchases have movements, so it cannot be undone",
        ),
      );
    }
  }

  private async plan(
    m: EntityManager,
    userId: string,
    input: BrOpeningLoadDto,
  ): Promise<BrOpeningPreview> {
    const asset = await m
      .getRepository(BrAsset)
      .findOne({ where: { id: input.assetId, userId } });
    if (!asset) {
      throw new NotFoundException(
        tr("errors.brInvestments.assetNotFound", "Asset not found"),
      );
    }
    await assertAccountAccepts(m, userId, input.accountId, asset);
    const currency = await m
      .getRepository(Currency)
      .findOne({ where: { code: asset.currencyCode } });
    const decimals = moneyDecimalsFor(currency?.decimalPlaces);
    const rows = toOpeningRows(input, asset.product, decimals);

    const existing = await m.getRepository(BrApplication).find({
      where: { userId, assetId: asset.id, accountId: input.accountId },
    });
    const others = existing.filter(
      (row) => !input.replacesLoadId || row.loadId !== input.replacesLoadId,
    );
    const likelyDuplicates = rows.flatMap((row, index) =>
      others.some(
        (other) =>
          other.applicationDate === row.applicationDate &&
          other.amount === row.amount,
      )
        ? [index]
        : [],
    );
    return { rows, totals: openingTotals(rows, decimals), likelyDuplicates };
  }

  private async list(m: EntityManager, userId: string): Promise<BrPosition[]> {
    const applications = await m.getRepository(BrApplication).find({
      where: { userId },
      order: { applicationDate: "ASC", createdAt: "ASC", id: "ASC" },
    });
    const loads = await m
      .getRepository(BrOpeningLoad)
      .find({ where: { userId } });
    const valuations = await m.getRepository(BrValuation).find({
      where: { userId },
      order: { valuationDate: "ASC" },
    });
    const loadById = new Map(loads.map((load) => [load.id, load]));
    // Ascending order, so the last write of each key is its newest balance.
    const latest = new Map(valuations.map((v) => [v.applicationId, v]));
    const informed = new Map(
      valuations
        .filter((v) => v.source !== "TREASURY")
        .map((v) => [v.applicationId, v]),
    );
    return applications.map((row) => {
      const load = row.loadId ? loadById.get(row.loadId) : undefined;
      const value = latest.get(row.id);
      const typed = informed.get(row.id);
      return {
        id: row.id,
        loadId: row.loadId,
        assetId: row.assetId,
        accountId: row.accountId,
        applicationDate: row.applicationDate,
        integralisationDate: row.integralisationDate,
        amount: row.amount,
        quantity: row.quantity,
        purchaseCosts: row.purchaseCosts,
        contractedRate: row.contractedRate,
        isAggregate: load?.isAggregate ?? false,
        referenceDate: load?.referenceDate ?? null,
        interestReceived: load?.interestReceived ?? null,
        valuation: value ? balanceOf(value) : null,
        informedValuation: typed ? balanceOf(typed) : null,
      };
    });
  }
}
