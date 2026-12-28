import {
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from "@nestjs/common";
import { DataSource, EntityManager, QueryFailedError } from "typeorm";
import { Account, AccountType } from "../../accounts/entities/account.entity";
import { ActionHistoryService } from "../../action-history/action-history.service";
import {
  loadCurrencyPlaces,
  loadCurrencyPlacesForRead,
} from "../../common/currency-places.util";
import { lockTransactionRows } from "../../common/db/locks";
import { withScopedDb } from "../../common/db/scoped-db";
import { decimalPlacesFor } from "../../common/format-currency.util";
import { tr } from "../../i18n/translate";
import { Transaction, TransactionStatus } from "../entities/transaction.entity";
import { TransactionsService } from "../transactions.service";
import {
  CreateInstallmentsDto,
  PreviewInstallmentsDto,
} from "./dto/installments.dto";
import {
  buildInstallmentPlan,
  InstallmentPlanInput,
  validateInstallmentList,
} from "./installment-plan.util";
import { installmentRefusal } from "./installment-refusal";

/** The unique index that makes a retried create land on the group it wrote. */
export const INSTALLMENT_GROUP_NUMBER_INDEX =
  "idx_transactions_installment_group_number";

const UNIQUE_VIOLATION = "23505";

export interface InstallmentPreview {
  readonly installments: readonly {
    readonly number: number;
    readonly date: string;
    readonly amount: number;
  }[];
}

export interface InstallmentCreateResult {
  readonly groupId: string;
  /** False when the group was already written (a retry). */
  readonly created: boolean;
  /** The group's rows, installment 1 first. */
  readonly transactions: readonly Transaction[];
}

export interface InstallmentGroupDeleteResult {
  readonly deleted: number;
  readonly keptReconciled: number;
}

interface DeferredRecompute {
  accountIds: Set<string>;
  securityIds: Set<string>;
  settledScheduleIds: Set<string>;
}

/** The ids of a group's rows, the user's own, in installment order. */
async function installmentGroupRowIds(
  m: EntityManager,
  userId: string,
  groupId: string,
): Promise<string[]> {
  const rows = await m.getRepository(Transaction).find({
    select: { id: true },
    where: { userId, installmentGroupId: groupId },
    order: { installmentNumber: "ASC" },
  });
  return rows.map((row) => row.id);
}

/** True when `error` is a second write of an installment the group holds. */
function isInstallmentGroupConflict(error: unknown): boolean {
  if (!(error instanceof QueryFailedError)) return false;
  const driver = error.driverError as
    { code?: string; constraint?: string } | undefined;
  return (
    driver?.code === UNIQUE_VIOLATION &&
    driver?.constraint === INSTALLMENT_GROUP_NUMBER_INDEX
  );
}

/**
 * Credit card purchases paid in installments
 * (docs/specs/credit-card-installments.md sections 3, 4 and 8). The preview and
 * the create divide the purchase through the same function, so the list the
 * person confirms is the one the create checks.
 */
@Injectable()
export class InstallmentsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly transactionsService: TransactionsService,
    private readonly actionHistoryService: ActionHistoryService,
  ) {}

  async preview(
    userId: string,
    dto: PreviewInstallmentsDto,
  ): Promise<InstallmentPreview> {
    return withScopedDb(this.dataSource, async (m) => {
      const account = await this.loadCard(m, userId, dto.accountId);
      const places = await loadCurrencyPlacesForRead(m, [account.currencyCode]);
      const plan = buildInstallmentPlan(planInput(dto, account, places));
      if (!plan.ok) throw installmentRefusal(plan.code);
      return {
        installments: plan.rows.map((row) => ({
          number: row.number,
          date: row.dueDate,
          amount: row.amount,
        })),
      };
    });
  }

  /**
   * Writes the rows of one purchase in one transaction, each through the
   * single-row create, or none. A create whose `groupId` the user already
   * wrote answers with that group; a retry racing past that lookup meets the
   * unique index and is answered the same way. The derived recompute and the
   * one history entry run after the commit (INV-CACHE-001).
   */
  async create(
    userId: string,
    dto: CreateInstallmentsDto,
  ): Promise<InstallmentCreateResult> {
    const deferred: DeferredRecompute = {
      accountIds: new Set<string>(),
      securityIds: new Set<string>(),
      settledScheduleIds: new Set<string>(),
    };
    let written: { created: boolean; ids: string[] };
    try {
      written = await withScopedDb(this.dataSource, async (m) => {
        const existing = await installmentGroupRowIds(m, userId, dto.groupId);
        if (existing.length > 0) return { created: false, ids: existing };
        return {
          created: true,
          ids: await this.writeGroup(m, userId, dto, deferred),
        };
      });
    } catch (error) {
      if (!isInstallmentGroupConflict(error)) throw error;
      const winner = await withScopedDb(this.dataSource, (m) =>
        installmentGroupRowIds(m, userId, dto.groupId),
      );
      // The index is global: an id another user holds is not ours to answer.
      if (winner.length === 0) throw error;
      written = { created: false, ids: winner };
    }

    if (written.created) {
      await this.transactionsService.dispatchDeferredRecompute(
        userId,
        deferred,
      );
    }
    const transactions: Transaction[] = [];
    for (const id of written.ids) {
      transactions.push(await this.transactionsService.findOne(userId, id));
    }
    // Awaited: Undo takes the newest entry, so a quick Undo must find it.
    if (written.created) {
      await this.recordGroupCreate(userId, dto, transactions);
    }
    return { groupId: dto.groupId, created: written.created, transactions };
  }

  /**
   * Spec 8, "Delete the group": every installment that is not RECONCILED is
   * removed through the single-row delete, inside one transaction that has
   * locked the group's rows first. A reconciled installment is kept. One
   * `bulk_delete` entry, so one undo puts the purchase back; the derived
   * recompute runs after the commit (INV-CACHE-001).
   */
  async deleteGroup(
    userId: string,
    groupId: string,
  ): Promise<InstallmentGroupDeleteResult> {
    const deferred: DeferredRecompute = {
      accountIds: new Set<string>(),
      securityIds: new Set<string>(),
      settledScheduleIds: new Set<string>(),
    };
    const outcome = await withScopedDb(this.dataSource, async (m) => {
      const ids = await installmentGroupRowIds(m, userId, groupId);
      if (ids.length === 0) {
        throw new NotFoundException(
          tr(
            "errors.installments.groupNotFound",
            "Purchase in installments not found",
          ),
        );
      }
      const locked = await lockTransactionRows(m, ids, userId);
      const targets = [...locked.values()]
        .filter((row) => row.status !== TransactionStatus.RECONCILED)
        .map((row) => row.id);
      const snapshots: Record<string, unknown>[] = [];
      for (const id of targets) {
        snapshots.push(
          this.transactionsService.snapshotTransaction(
            await this.transactionsService.findOne(userId, id),
          ),
        );
        await this.transactionsService.remove(userId, id, {
          recordHistory: false,
          deferDerivedRecompute: deferred,
        });
      }
      return { snapshots, keptReconciled: ids.length - targets.length };
    });

    if (outcome.snapshots.length > 0) {
      await this.transactionsService.dispatchDeferredRecompute(
        userId,
        deferred,
      );
      // Awaited: a quick Undo must find this entry, not an older one.
      await this.actionHistoryService.record(userId, {
        entityType: "bulk_transaction",
        entityId: null,
        action: "bulk_delete",
        beforeData: { transactions: outcome.snapshots },
        description: `Deleted ${outcome.snapshots.length} installments of a purchase`,
        descriptionKey: "deletedInstallmentPurchase",
        descriptionParams: { count: outcome.snapshots.length },
      });
    }
    return {
      deleted: outcome.snapshots.length,
      keptReconciled: outcome.keptReconciled,
    };
  }

  private async writeGroup(
    m: EntityManager,
    userId: string,
    dto: CreateInstallmentsDto,
    deferred: DeferredRecompute,
  ): Promise<string[]> {
    const account = await this.loadCard(m, userId, dto.accountId);
    const places = await loadCurrencyPlaces(m, [account.currencyCode]);
    for (const [index, entry] of dto.installments.entries()) {
      if (entry.number !== index + 1) {
        throw installmentRefusal("installment_count_invalid");
      }
    }
    const checked = validateInstallmentList(
      planInput(dto, account, places),
      dto.installments.map((entry) => ({
        dueDate: entry.date,
        amount: entry.amount,
      })),
    );
    if (!checked.ok) throw installmentRefusal(checked.code);

    const ids: string[] = [];
    for (const row of checked.rows) {
      const saved = await this.transactionsService.create(
        userId,
        {
          accountId: account.id,
          transactionDate: row.dueDate,
          amount: row.amount,
          currencyCode: account.currencyCode,
          ...(dto.payeeId !== undefined ? { payeeId: dto.payeeId } : {}),
          ...(dto.payeeName !== undefined ? { payeeName: dto.payeeName } : {}),
          ...(dto.categoryId !== undefined
            ? { categoryId: dto.categoryId }
            : {}),
          ...(dto.description !== undefined
            ? { description: dto.description }
            : {}),
          ...(dto.referenceNumber !== undefined
            ? { referenceNumber: dto.referenceNumber }
            : {}),
          ...(dto.tagIds !== undefined ? { tagIds: dto.tagIds } : {}),
        },
        {
          recordHistory: false,
          deferDerivedRecompute: deferred,
          installment: {
            groupId: dto.groupId,
            number: row.number,
            count: dto.count,
            purchaseDate: dto.purchaseDate,
            statementCloseDate: row.statementCloseDate,
          },
        },
      );
      ids.push(saved.id);
    }
    return ids;
  }

  /** The account, refused unless it is an open credit card of the user's. */
  private async loadCard(
    m: EntityManager,
    userId: string,
    accountId: string,
  ): Promise<Account> {
    const account = await m
      .getRepository(Account)
      .findOne({ where: { id: accountId, userId } });
    if (!account) {
      throw new NotFoundException(
        tr(
          "errors.accounts.accountWithIdNotFound",
          `Account with ID ${accountId} not found`,
          { id: accountId },
        ),
      );
    }
    if (account.accountType !== AccountType.CREDIT_CARD) {
      throw installmentRefusal("installment_account_not_card");
    }
    if (account.isClosed) {
      throw new UnprocessableEntityException(
        tr(
          "errors.accounts.modifyBalanceClosed",
          "Cannot modify balance of a closed account",
        ),
      );
    }
    return account;
  }

  /**
   * One entry for the whole purchase, so one undo removes it. The English
   * fallback names no amount: the client formats `amountValue` in the
   * reader's own number locale.
   */
  private async recordGroupCreate(
    userId: string,
    dto: CreateInstallmentsDto,
    transactions: readonly Transaction[],
  ): Promise<void> {
    const first = transactions[0];
    const payee = first?.payeeName ?? "";
    await this.actionHistoryService.record(userId, {
      entityType: "bulk_transaction",
      entityId: dto.groupId,
      action: "bulk_create",
      afterData: {
        installmentGroupId: dto.groupId,
        transactionIds: transactions.map((t) => t.id),
      },
      description: `Created a purchase in ${transactions.length} installments: ${payee}`,
      descriptionKey: "createdInstallmentPurchase",
      descriptionParams: {
        payee,
        amountValue: dto.amount,
        amountCurrency: first?.currencyCode ?? "",
        count: transactions.length,
      },
    });
  }
}

function planInput(
  dto: PreviewInstallmentsDto,
  account: Account,
  places: ReadonlyMap<string, number>,
): InstallmentPlanInput {
  return {
    total: dto.amount,
    count: dto.count,
    purchaseDate: dto.purchaseDate,
    schedule: account.installmentIntervalDays
      ? {
          kind: "interval",
          intervalDays: account.installmentIntervalDays,
          firstChargeDate: dto.firstChargeDate,
        }
      : {
          kind: "statement",
          closingDay: account.statementSettlementDay,
          dueDay: account.statementDueDay,
        },
    decimalPlaces: decimalPlacesFor(account.currencyCode, places),
  };
}
