import { BadRequestException, Injectable } from "@nestjs/common";
import { EntityManager } from "typeorm";
import { AccountsService } from "../accounts/accounts.service";
import { Account, AccountSubType } from "../accounts/entities/account.entity";
import { isTransactionInFuture } from "../common/date-utils";
import { lockTransactionRow } from "../common/db/locks";
import { deletionBalanceEffect } from "../common/deletion-balance.util";
import { tr } from "../i18n/translate";
import { assertReconciledRowsMutable } from "../transactions/reconciled-lock.util";
import {
  Transaction,
  TransactionStatus,
} from "../transactions/entities/transaction.entity";
import { BrAsset } from "./entities/br-asset.entity";
import { BrEventType } from "./entities/br-event.entity";

const LABELS: Partial<Record<BrEventType, readonly [string, string]>> = {
  BUY: ["cashBuy", "Purchase"],
  INTEREST: ["cashInterest", "Interest"],
  AMORTISATION: ["cashAmortisation", "Return of capital"],
  REDEMPTION: ["cashRedemption", "Redemption"],
  MATURITY: ["cashMaturity", "Maturity"],
  FEE: ["cashFee", "Fee"],
};

export interface BrCashEntry {
  accountId: string;
  /** Signed: negative leaves the account. */
  amount: number;
  date: string;
  eventType: BrEventType;
}

/**
 * The account side of a movement. The row is an investment's cash leg: neither
 * income nor expense (INV-BR-005), and only the movement changes or removes it.
 */
@Injectable()
export class BrCashService {
  constructor(private readonly accountsService: AccountsService) {}

  /** The account the money moves in, or a refusal. */
  async assertAccount(
    m: EntityManager,
    userId: string,
    accountId: string,
    asset: BrAsset,
  ): Promise<Account> {
    const account = await m
      .getRepository(Account)
      .findOne({ where: { id: accountId, userId } });
    if (
      !account ||
      account.isClosed ||
      account.accountSubType === AccountSubType.INVESTMENT_BROKERAGE ||
      account.currencyCode !== asset.currencyCode
    ) {
      throw new BadRequestException(
        tr(
          "errors.brInvestments.cashAccount",
          "Choose an open account in the title's currency",
        ),
      );
    }
    return account;
  }

  async post(
    m: EntityManager,
    userId: string,
    asset: BrAsset,
    entry: BrCashEntry,
  ): Promise<string> {
    const account = await this.assertAccount(m, userId, entry.accountId, asset);
    const [key, fallback] = LABELS[entry.eventType]!;
    const saved = await m.save(
      m.create(Transaction, {
        userId,
        accountId: account.id,
        transactionDate: entry.date,
        amount: entry.amount,
        currencyCode: account.currencyCode,
        exchangeRate: 1,
        payeeName: asset.name,
        payeeId: null,
        description: `${tr(`errors.brInvestments.${key}`, fallback)}: ${asset.name}`,
        status: TransactionStatus.UNRECONCILED,
      }),
    );
    // A future date is rolled in by the due-transaction cron.
    if (!isTransactionInFuture(entry.date)) {
      await this.accountsService.updateBalance(account.id, entry.amount);
    }
    return saved.id;
  }

  /** Takes back what the entry moved; a missing row moved nothing to undo. */
  async remove(
    m: EntityManager,
    userId: string,
    transactionId: string,
  ): Promise<string | null> {
    const row = await lockTransactionRow(m, transactionId, userId);
    if (!row) return null;
    await assertReconciledRowsMutable(m, userId, [row]);
    const removed = await m.delete(Transaction, { id: transactionId, userId });
    if ((removed.affected ?? 0) === 0) return null;
    const effect = deletionBalanceEffect(row);
    if (effect.delta !== 0) {
      await this.accountsService.updateBalance(row.accountId, effect.delta);
    }
    if (effect.needsRecalc) {
      await this.accountsService.recalculateCurrentBalance(
        userId,
        row.accountId,
      );
    }
    return row.accountId;
  }
}
