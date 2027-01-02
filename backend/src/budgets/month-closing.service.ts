import { Injectable } from "@nestjs/common";
import { DataSource } from "typeorm";
import { Account, AccountType } from "../accounts/entities/account.entity";
import { Category } from "../categories/entities/category.entity";
import {
  categoryTypeIs,
  categoryTypeOfOrUndefined,
} from "../categories/category-type.util";
import {
  rateBasisColumnsSql,
  RATE_BASIS_GROUP_BY,
  RawCategoryAggregate,
  ReportCurrencyService,
  wholeGroups,
} from "../built-in-reports/report-currency.service";
import { assetValueChangeExclusionSql } from "../common/asset-value-change-filter.util";
import { memoizedRateResolver } from "../common/converting-total";
import { withScopedDb } from "../common/db/scoped-db";
import { addDaysYMD, getMonthEndYMD, todayYMD } from "../common/date-utils";
import { FxAggregate } from "../common/fx-aggregate";
import { FxConversion } from "../common/fx-conversion";
import {
  investmentCategoryPostingsSql,
  postingFilterSql,
} from "../common/investment-category-postings";
import { investmentExclusionSql } from "../common/investment-filter.util";
import { MONEY_SCALE, sumMoney, toMoneyNumber } from "../common/round.util";
import { overdueCarryFrom } from "../common/scheduled-occurrences";
import { ExchangeRateService } from "../currencies/exchange-rate.service";
import {
  ResolvedScheduledOccurrence,
  ScheduledOccurrenceService,
} from "../scheduled-transactions/scheduled-occurrence.service";
import {
  dueDateForClosing,
  purchaseClosingDate,
} from "../transactions/installments/installment-plan.util";
import { budgetDateGroupColumns, budgetDateSql } from "./budget-card-date.sql";
import { BudgetsService } from "./budgets.service";
import { BudgetType } from "./entities/budget.entity";
import {
  buildMonthClosing,
  MONTH_CLOSING_AVERAGE_MONTHS,
  MonthClosing,
  MonthClosingGroup,
  MonthClosingItem,
} from "./month-closing.util";

const INVESTMENT_EXCLUSION = investmentExclusionSql({
  accountAlias: "a",
  transactionAlias: "t",
  splitAlias: "ts",
});

/** A transfer into one of these pays a debt: it is a bill of the month. */
const DEBT_ACCOUNT_TYPES: readonly AccountType[] = [
  AccountType.LOAN,
  AccountType.MORTGAGE,
];

/** A card purchase is paid on its statement, at most this long after. */
const CARD_PAYMENT_LAG_DAYS = 70;

interface PostedRow extends RawCategoryAggregate {
  pay_date: string;
  debt_account_id: string | null;
}

interface Categorised {
  categoryId: string | null;
  /** Signed as a ledger row: money out is negative. */
  amount: number;
}

interface Context {
  categories: Map<string, Category>;
  accounts: Map<string, Account>;
  /** Category or `debt:<account>` key to the budget line's amount. */
  limits: Map<string, number>;
  groups: Map<string, MonthClosingGroup>;
}

/**
 * The month's income against the month's bills (the dashboard's Month Closing
 * widget). Account balances are deliberately not read: the question is whether
 * what comes in this month pays what goes out this month. A row counts on the
 * day it is paid (`budgetDateSql`), transfers move nothing except a payment
 * into a loan or mortgage, and what is still scheduled is priced by the one
 * occurrence service.
 */
@Injectable()
export class MonthClosingService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly budgets: BudgetsService,
    private readonly occurrences: ScheduledOccurrenceService,
    private readonly exchangeRates: ExchangeRateService,
    private readonly reportCurrency: ReportCurrencyService,
  ) {}

  async getMonthClosing(userId: string): Promise<MonthClosing> {
    const today = todayYMD();
    const [year, month] = today.split("-").map(Number);
    const monthStart = `${today.slice(0, 7)}-01`;
    const monthEnd = getMonthEndYMD(year, month);
    const first = new Date(year, month - 1 - MONTH_CLOSING_AVERAGE_MONTHS, 1);
    const historyStart = `${first.getFullYear()}-${String(first.getMonth() + 1).padStart(2, "0")}-01`;

    const currency = await this.reportCurrency.getDefaultCurrency(userId);
    const places = await this.reportCurrency.getReportPlaces(currency);
    const { context, budgetLimitTotal } = await this.loadContext(userId);

    const items: MonthClosingItem[] = [];
    const history = new Map<string, FxAggregate>();
    const historyMonths = new Set<string>();

    const rows = await this.readPostedRows(
      userId,
      currency,
      historyStart,
      monthEnd,
    );
    const keyOf = (row: PostedRow) =>
      `${row.category_id ?? ""}|${row.debt_account_id ?? ""}|${row.currency_code}|${row.pay_date}`;
    const convert = wholeGroups(
      rows,
      await this.reportCurrency.buildConverter(rows, currency),
      keyOf,
      (row) => [toMoneyNumber(row.total, MONEY_SCALE)],
    );
    for (const row of rows) {
      const signed = toMoneyNumber(row.total, MONEY_SCALE);
      const entry = this.classify(context, row.debt_account_id, {
        categoryId: row.category_id,
        amount: signed,
      });
      if (!entry) continue;
      const ledger = new FxAggregate();
      ledger.add(convert(signed, row), row.currency_code, currency);
      // An expense is the ledger figure negated: money out is a positive bill.
      const amount = new FxAggregate();
      if (entry.kind === "income") amount.merge(ledger);
      else amount.mergeNegated(ledger);

      if (row.pay_date >= monthStart) {
        items.push({
          ...entry,
          amount,
          date: row.pay_date,
          settled: row.pay_date <= today,
        });
      } else if (entry.kind === "expense") {
        historyMonths.add(row.pay_date.slice(0, 7));
        const total = history.get(entry.groupKey) ?? new FxAggregate();
        total.merge(amount);
        history.set(entry.groupKey, total);
      }
    }

    const unknownSchedules = await this.addScheduled(
      userId,
      context,
      { today, monthEnd, currency },
      items,
    );

    return buildMonthClosing({
      today,
      currency,
      places,
      items,
      groups: context.groups,
      history,
      historyMonths: historyMonths.size,
      budgetLimitTotal,
      unknownSchedules,
    });
  }

  private async loadContext(
    userId: string,
  ): Promise<{ context: Context; budgetLimitTotal: number | null }> {
    const { categories, accounts } = await withScopedDb(
      this.dataSource,
      async (m) => {
        const categoryRows = await m
          .getRepository(Category)
          .find({ where: { userId } });
        const accountRows = await m
          .getRepository(Account)
          .find({ where: { userId } });
        return { categories: categoryRows, accounts: accountRows };
      },
    );

    // Newest first, so this is the active budget the dashboard already shows.
    const budget = (await this.budgets.findAll(userId)).find(
      (b) => b.isActive && b.budgetType === BudgetType.MONTHLY,
    );
    const limits = new Map<string, number>();
    let budgetLimitTotal: number | null = null;
    if (budget) {
      const summary = await this.budgets.getSummary(userId, budget.id);
      budgetLimitTotal = summary.totalBudgeted;
      const destinations = new Map(
        (budget.categories ?? []).map((c) => [c.id, c.transferAccountId]),
      );
      for (const line of summary.categoryBreakdown) {
        if (line.isIncome) continue;
        const destination = destinations.get(line.budgetCategoryId);
        const key = line.isTransfer
          ? destination && `debt:${destination}`
          : line.categoryId;
        if (key) limits.set(key, line.budgeted);
      }
    }

    return {
      context: {
        categories: new Map(categories.map((c) => [c.id, c])),
        accounts: new Map(accounts.map((a) => [a.id, a])),
        limits,
        groups: new Map(),
      },
      budgetLimitTotal,
    };
  }

  /** Income or expense, and the group an expense counts on; `null`: neither. */
  private classify(
    context: Context,
    debtAccountId: string | null,
    row: Categorised,
  ): { kind: "income" | "expense"; groupKey: string } | null {
    if (debtAccountId) {
      const key = `debt:${debtAccountId}`;
      context.groups.set(key, {
        key,
        categoryId: null,
        name: context.accounts.get(debtAccountId)?.name ?? null,
        limit: context.limits.get(key) ?? null,
      });
      return { kind: "expense", groupKey: key };
    }
    const category = row.categoryId
      ? context.categories.get(row.categoryId)
      : undefined;
    const type = categoryTypeOfOrUndefined(category);
    if (type === "transfer") return null;
    if (type === "income" || (!category && row.amount > 0)) {
      return { kind: "income", groupKey: "" };
    }

    // The nearest ancestor with a budget line, else the top-level category:
    // a line includes its subcategories that have none (INV-BUDGET-004).
    let group = category;
    while (group && !context.limits.has(group.id) && group.parentId) {
      const parent = context.categories.get(group.parentId);
      if (!parent) break;
      group = parent;
    }
    const key = group?.id ?? "uncategorized";
    context.groups.set(key, {
      key,
      categoryId: group?.id ?? null,
      name: group?.name ?? null,
      limit: context.limits.get(key) ?? null,
    });
    return { kind: "expense", groupKey: key };
  }

  private async readPostedRows(
    userId: string,
    currency: string,
    from: string,
    to: string,
  ): Promise<PostedRow[]> {
    const payDate = budgetDateSql("t");
    const debtTypes = DEBT_ACCOUNT_TYPES.map((type) => `'${type}'`).join(", ");
    const window = `t.user_id = $1
        AND t.transaction_date BETWEEN $4 AND $3
        AND (t.status IS NULL OR t.status != 'VOID')`;
    const cardGroup = budgetDateGroupColumns("t").join(", ");

    const query = `
      SELECT COALESCE(ts.category_id, t.category_id) AS category_id,
        NULL::uuid AS debt_account_id,
        t.currency_code,
        ${rateBasisColumnsSql("$5")},
        TO_CHAR(${payDate}, 'YYYY-MM-DD') AS pay_date,
        SUM(COALESCE(ts.amount, t.amount)) AS total
      FROM transactions t
      LEFT JOIN transaction_splits ts ON ts.transaction_id = t.id
      LEFT JOIN accounts a ON a.id = t.account_id
      WHERE ${window}
        AND ${payDate} BETWEEN $2 AND $3
        AND COALESCE(ts.amount, t.amount) <> 0
        AND t.is_transfer = false
        AND t.parent_transaction_id IS NULL
        AND ${INVESTMENT_EXCLUSION}
        AND (ts.transfer_account_id IS NULL OR ts.id IS NULL)
        AND ${assetValueChangeExclusionSql("t", "ts")}
      GROUP BY 1, t.currency_code, ${RATE_BASIS_GROUP_BY},
        t.transaction_date, ${cardGroup}
      UNION ALL
      SELECT p.category_id, NULL::uuid, p.currency_code,
        ${rateBasisColumnsSql("$5", "p")},
        TO_CHAR(p.transaction_date, 'YYYY-MM-DD'),
        SUM(p.amount)
      FROM ${investmentCategoryPostingsSql()} p
      INNER JOIN categories c ON c.id = p.category_id AND c.user_id = p.user_id
      WHERE ${postingFilterSql("p", { user: "$1", from: "$2", to: "$3" })}
        AND ${categoryTypeIs("c", "income")}
      GROUP BY p.category_id, p.currency_code, ${RATE_BASIS_GROUP_BY},
        p.transaction_date
      UNION ALL
      SELECT NULL::uuid, d.id, t.currency_code,
        ${rateBasisColumnsSql("$5")},
        TO_CHAR(t.transaction_date, 'YYYY-MM-DD'),
        SUM(t.amount)
      FROM transactions t
      INNER JOIN transactions lt ON lt.id = t.linked_transaction_id
      INNER JOIN accounts d ON d.id = lt.account_id
      WHERE ${window}
        AND t.transaction_date >= $2
        AND t.is_transfer = true
        AND t.amount < 0
        AND d.account_type IN (${debtTypes})
      GROUP BY d.id, t.currency_code, ${RATE_BASIS_GROUP_BY}, t.transaction_date
      UNION ALL
      SELECT NULL::uuid, d.id, t.currency_code,
        ${rateBasisColumnsSql("$5")},
        TO_CHAR(t.transaction_date, 'YYYY-MM-DD'),
        SUM(ts.amount)
      FROM transaction_splits ts
      INNER JOIN transactions t ON t.id = ts.transaction_id
      INNER JOIN accounts d ON d.id = ts.transfer_account_id
      WHERE ${window}
        AND t.transaction_date >= $2
        AND ts.amount < 0
        AND d.account_type IN (${debtTypes})
      GROUP BY d.id, t.currency_code, ${RATE_BASIS_GROUP_BY}, t.transaction_date`;

    return withScopedDb(this.dataSource, (m) =>
      m.query(query, [
        userId,
        from,
        to,
        addDaysYMD(from, -CARD_PAYMENT_LAG_DAYS),
        currency,
      ]),
    );
  }

  /** Adds what is still scheduled; returns the schedules with no amount. */
  private async addScheduled(
    userId: string,
    context: Context,
    {
      today,
      monthEnd,
      currency,
    }: { today: string; monthEnd: string; currency: string },
    items: MonthClosingItem[],
  ): Promise<string[]> {
    const occurrences = await this.occurrences.findOccurrences(userId, {
      from: overdueCarryFrom(today),
      through: monthEnd,
    });
    const rateFor = memoizedRateResolver(this.exchangeRates, currency, today);
    const unknown: string[] = [];

    for (const occurrence of occurrences) {
      const { schedule } = occurrence;
      // A trade moves money between holdings and cash: neither income nor bill.
      if (schedule.isInvestment) continue;
      const due = this.paymentDate(context, occurrence);
      if (due > monthEnd) continue;
      const overdue = due < today;
      const date = overdue ? today : due;
      const isDebt = (id: string | null) => {
        const type = id ? context.accounts.get(id)?.accountType : undefined;
        return type !== undefined && DEBT_ACCOUNT_TYPES.includes(type);
      };
      if (schedule.isTransfer && !isDebt(schedule.transferAccountId)) continue;
      if (occurrence.amount === null) {
        // Unknown, so the side it belongs to has no total.
        const entry = this.classify(context, null, {
          categoryId: occurrence.categoryId,
          amount: occurrence.directionAmount ?? -1,
        });
        const amount = new FxAggregate();
        amount.addUnknown();
        if (entry)
          items.push({ ...entry, amount, date, overdue, settled: false });
        unknown.push(schedule.name);
        continue;
      }

      for (const line of this.linesOf(occurrence)) {
        if (line.transferAccountId && !isDebt(line.transferAccountId)) continue;
        const entry = this.classify(context, line.transferAccountId, line);
        if (!entry) continue;
        const signed = entry.kind === "income" ? line.amount : -line.amount;
        const amount = new FxAggregate();
        if (occurrence.currencyCode === currency) amount.addConverted(signed);
        else {
          const rate = await rateFor(occurrence.currencyCode);
          amount.add(
            rate === null ? null : FxConversion.multiply(signed, rate),
            occurrence.currencyCode,
            currency,
          );
        }
        items.push({ ...entry, amount, date, overdue, settled: false });
      }
    }
    return unknown;
  }

  /**
   * The occurrence by category: a split's own lines where they add up to what
   * the occurrence would post, else the whole of it on its category.
   */
  private linesOf(
    occurrence: ResolvedScheduledOccurrence,
  ): (Categorised & { transferAccountId: string | null })[] {
    const { schedule, amount } = occurrence;
    const whole = [
      {
        categoryId: occurrence.categoryId,
        amount: amount!,
        transferAccountId: schedule.isTransfer
          ? schedule.transferAccountId
          : null,
      },
    ];
    // A transfer schedule's amount leaves the source account.
    if (schedule.isTransfer) {
      return [{ ...whole[0], amount: -Math.abs(amount!) }];
    }
    if (!occurrence.isSplit) return whole;
    const splits = schedule.splits ?? [];
    const total = sumMoney(
      splits.map((split) => Number(split.amount)),
      occurrence.moneyDecimals,
    );
    if (total !== amount) return whole;
    return splits.map((split) => ({
      categoryId: split.categoryId,
      amount: Number(split.amount),
      transferAccountId: split.transferAccountId,
    }));
  }

  /** A purchase on a card with a statement is paid on the statement's due day. */
  private paymentDate(
    context: Context,
    occurrence: ResolvedScheduledOccurrence,
  ): string {
    const account = context.accounts.get(occurrence.settlementAccountId);
    if (
      occurrence.schedule.isTransfer ||
      account?.accountType !== AccountType.CREDIT_CARD ||
      !account.statementSettlementDay ||
      !account.statementDueDay
    ) {
      return occurrence.dueDate;
    }
    return dueDateForClosing(
      purchaseClosingDate(occurrence.dueDate, account.statementSettlementDay),
      account.statementDueDay,
    );
  }
}
