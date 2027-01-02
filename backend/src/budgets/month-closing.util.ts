import { FxAggregate } from "../common/fx-aggregate";

/** How many months before this one the "usual spend" of a category reads. */
export const MONTH_CLOSING_AVERAGE_MONTHS = 3;

/** One piece of money in the month, already converted (or unknown). */
export interface MonthClosingItem {
  kind: "income" | "expense";
  /** The day it is paid or received, `YYYY-MM-DD`, inside the month. */
  date: string;
  /** `false`: still to be paid or received. */
  settled: boolean;
  /** A scheduled bill or income whose date has already passed. */
  overdue?: boolean;
  /** Positive in the item's own direction; a refund is a negative expense. */
  amount: FxAggregate;
  /** The category group an expense counts on. */
  groupKey: string;
}

export interface MonthClosingGroup {
  key: string;
  categoryId: string | null;
  /** `null` for spending with no category: the client names it. */
  name: string | null;
  limit: number | null;
}

export interface MonthClosingCategory {
  key: string;
  categoryId: string | null;
  name: string | null;
  /** Each is `null` when a row of it could not be converted or priced. */
  paid: number | null;
  pending: number | null;
  total: number | null;
  /** The part of `total` that did convert. */
  knownTotal: number;
  limit: number | null;
  limitKind: "budget" | "average" | null;
}

export interface MonthClosing {
  month: string;
  today: string;
  daysInMonth: number;
  currency: string;
  income: {
    total: number | null;
    known: number;
    received: number | null;
    expected: number | null;
  };
  expense: {
    total: number | null;
    known: number;
    paid: number | null;
    pending: number | null;
    /** The part of `pending` that is past its date. */
    overdue: number | null;
  };
  /** `null` while either side is incomplete: never a partial figure. */
  result: number | null;
  /** The first day the month's spending passes the month's income. */
  runOutDay: number | null;
  /** Spending added up through each day with movement. */
  timeline: { day: number; total: number }[];
  categories: MonthClosingCategory[];
  /** What the budget's lines add up to; `null` without a monthly budget. */
  budgetLimitTotal: number | null;
  missing: { schedules: string[]; currencies: string[] };
}

export interface MonthClosingInput {
  today: string;
  currency: string;
  places: number;
  items: readonly MonthClosingItem[];
  groups: ReadonlyMap<string, MonthClosingGroup>;
  /** Spending of the earlier months, by group, and how many months had any. */
  history: ReadonlyMap<string, FxAggregate>;
  historyMonths: number;
  budgetLimitTotal: number | null;
  /** Schedules whose amount is unknown, by name. */
  unknownSchedules: readonly string[];
}

function sum(items: readonly MonthClosingItem[]): FxAggregate {
  return FxAggregate.sum(items.map((item) => item.amount));
}

export function buildMonthClosing(input: MonthClosingInput): MonthClosing {
  const { today, currency, places, items } = input;
  const month = today.slice(0, 7);
  const [year, number] = month.split("-").map(Number);
  const daysInMonth = new Date(year, number, 0).getDate();

  const incomes = items.filter((item) => item.kind === "income");
  const expenses = items.filter((item) => item.kind === "expense");
  const income = sum(incomes);
  const expense = sum(expenses);
  const incomeTotal = income.totalAt(places);
  const expenseTotal = expense.totalAt(places);

  const days = [...new Set(expenses.map((e) => Number(e.date.slice(8))))].sort(
    (a, b) => a - b,
  );
  const timeline = days.map((day) => ({
    day,
    total: sum(
      expenses.filter((e) => Number(e.date.slice(8)) <= day),
    ).knownSubtotalAt(places),
  }));
  // An incomplete side makes the crossing day a guess.
  const runOutDay =
    incomeTotal === null || expenseTotal === null
      ? null
      : (timeline.find((point) => point.total > incomeTotal)?.day ?? null);

  const categories = [...new Set(expenses.map((e) => e.groupKey))]
    .map((key): MonthClosingCategory => {
      const own = expenses.filter((e) => e.groupKey === key);
      const group = input.groups.get(key)!;
      const total = sum(own);
      const usual = input.history.get(key);
      const average =
        input.historyMonths > 0 && usual && usual.isComplete
          ? Number(
              (usual.unroundedSubtotal / input.historyMonths).toFixed(places),
            )
          : null;
      const limit = group.limit ?? average;
      return {
        key,
        categoryId: group.categoryId,
        name: group.name,
        paid: sum(own.filter((e) => e.settled)).totalAt(places),
        pending: sum(own.filter((e) => !e.settled)).totalAt(places),
        total: total.totalAt(places),
        knownTotal: total.knownSubtotalAt(places),
        limit,
        limitKind:
          group.limit !== null ? "budget" : average !== null ? "average" : null,
      };
    })
    .filter((category) => category.total === null || category.total > 0)
    .sort((a, b) => b.knownTotal - a.knownTotal);

  return {
    month,
    today,
    daysInMonth,
    currency,
    income: {
      total: incomeTotal,
      known: income.knownSubtotalAt(places),
      received: sum(incomes.filter((i) => i.settled)).totalAt(places),
      expected: sum(incomes.filter((i) => !i.settled)).totalAt(places),
    },
    expense: {
      total: expenseTotal,
      known: expense.knownSubtotalAt(places),
      paid: sum(expenses.filter((e) => e.settled)).totalAt(places),
      pending: sum(expenses.filter((e) => !e.settled)).totalAt(places),
      overdue: sum(expenses.filter((e) => e.overdue)).totalAt(places),
    },
    result:
      incomeTotal === null || expenseTotal === null
        ? null
        : Number((incomeTotal - expenseTotal).toFixed(places)),
    runOutDay,
    timeline,
    categories,
    budgetLimitTotal: input.budgetLimitTotal,
    missing: {
      schedules: [...new Set(input.unknownSchedules)],
      currencies: [
        ...new Set([...income.missingPairs, ...expense.missingPairs]),
      ],
    },
  };
}
