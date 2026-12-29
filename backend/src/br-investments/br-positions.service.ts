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
import { moneyDecimalsFor, roundMoney } from "../common/round.util";
import { Currency } from "../currencies/entities/currency.entity";
import { tr } from "../i18n/translate";
import { InvestmentTransaction } from "../securities/entities/investment-transaction.entity";
import { assertBrazilMarketEnabled } from "./br-market.util";
import {
  assertBalancesConsistent,
  assertNotInFuture,
  BrOpeningRow,
  BrOpeningTotals,
  openingTotals,
  toOpeningRows,
} from "./br-position.rules";
import {
  BrBalancesDto,
  BrConfirmOpeningLoadDto,
  BrOpeningLoadDto,
} from "./dto/br-position.dto";
import { BrApplication } from "./entities/br-application.entity";
import { BrAsset } from "./entities/br-asset.entity";
import { BrEventAllocation } from "./entities/br-event-allocation.entity";
import { BrOpeningLoad } from "./entities/br-opening-load.entity";
import { BrValuation } from "./entities/br-valuation.entity";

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
  isAggregate: boolean;
  interestReceived: number | null;
  valuation: {
    valuationDate: string;
    grossBalance: number | null;
    netBalance: number | null;
  } | null;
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
        const { grossBalance, netBalance, ...purchase } = row;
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
            }),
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
      const touched = await m
        .getRepository(BrEventAllocation)
        .count({ where: { userId, application: { loadId: id } } });
      if (touched > 0) {
        throw new BadRequestException(
          tr(
            "errors.brInvestments.loadHasMovements",
            "Its purchases have movements, so it cannot be undone",
          ),
        );
      }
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
      const ids = input.rows.map((row) => row.applicationId);
      const found = await m
        .getRepository(BrApplication)
        .find({ where: { userId, id: In(ids) } });
      const byId = new Map(found.map((row) => [row.id, row]));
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
        assertBalancesConsistent(gross, net);
        writes.push({
          userId,
          applicationId: application.id,
          valuationDate: input.valuationDate,
          grossBalance: gross,
          netBalance: net,
          createdAt: new Date(),
        });
      }
      if (writes.length > 0) {
        await m
          .getRepository(BrValuation)
          .upsert(writes, ["applicationId", "valuationDate"]);
      }
      return this.list(m, userId);
    });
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
    const likelyDuplicates = rows.flatMap((row, index) =>
      existing.some(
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
    return applications.map((row) => {
      const load = row.loadId ? loadById.get(row.loadId) : undefined;
      const value = latest.get(row.id);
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
        isAggregate: load?.isAggregate ?? false,
        interestReceived: load?.interestReceived ?? null,
        valuation: value
          ? {
              valuationDate: value.valuationDate,
              grossBalance: value.grossBalance,
              netBalance: value.netBalance,
            }
          : null,
      };
    });
  }
}
