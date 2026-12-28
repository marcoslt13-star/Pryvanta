/**
 * The plan of a credit card installment purchase
 * (docs/specs/credit-card-installments.md, sections 3 and 4): when each
 * installment is paid, which statement it is on and its amount.
 *
 * Pure and shared: the preview endpoint and the create's validation call the
 * same functions, so the preview shows what the commit will write. The client
 * never derives a date. Dates are `YYYY-MM-DD` calendar strings.
 */
import { daysInMonth } from "../../accounts/statement-cycle.util";
import { addDaysYMD } from "../../common/date-utils";
import {
  MONEY_SCALE,
  fromScaledUnits,
  moneyUnits,
  toScaledUnits,
} from "../../common/round.util";

export const INSTALLMENT_MIN_COUNT = 2;
export const INSTALLMENT_MAX_COUNT = 99;

/** The refusal codes of spec section 9 that the plan itself can decide. */
export type InstallmentPlanRefusal =
  | "installment_statement_days_missing"
  | "installment_not_a_purchase"
  | "installment_count_invalid"
  | "installment_sum_mismatch"
  | "installment_amount_invalid"
  | "installment_date_before_statement";

/** How the card charges: a monthly statement, or every N days (spec 3.3). */
export type InstallmentSchedule =
  | {
      readonly kind: "statement";
      readonly closingDay: number | null | undefined;
      readonly dueDay: number | null | undefined;
    }
  | {
      readonly kind: "interval";
      readonly intervalDays: number;
      /** F; the purchase date when not given. */
      readonly firstChargeDate?: string | null;
    };

export interface InstallmentPlanRow {
  /** k, 1..N. */
  readonly number: number;
  /** Last day of its statement's cycle; null on an interval card. */
  readonly statementCloseDate: string | null;
  /** The day the installment is paid. */
  readonly dueDate: string;
  /** Negative, a whole number of the currency's display units. */
  readonly amount: number;
}

export type InstallmentPlanResult =
  | { readonly ok: true; readonly rows: readonly InstallmentPlanRow[] }
  | { readonly ok: false; readonly code: InstallmentPlanRefusal };

export interface InstallmentPlanInput {
  /** The total actually paid, interest included; negative for a purchase. */
  readonly total: number;
  readonly count: number;
  /** P, the day the purchase was made. */
  readonly purchaseDate: string;
  readonly schedule: InstallmentSchedule;
  /** `currencies.decimal_places`: the division is in these units. */
  readonly decimalPlaces: number;
}

interface YearMonth {
  readonly year: number;
  /** 0-based. */
  readonly month0: number;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function parts(date: string): { year: number; month0: number; day: number } {
  const [year, month, day] = date.split("-").map(Number);
  return { year, month0: month - 1, day };
}

function shiftMonth(ym: YearMonth, months: number): YearMonth {
  const index = ym.year * 12 + ym.month0 + months;
  return { year: Math.floor(index / 12), month0: ((index % 12) + 12) % 12 };
}

/** `day` in that month, or the month's last day. */
function clampedDate(ym: YearMonth, day: number): string {
  const d = Math.min(day, daysInMonth(ym.year, ym.month0));
  return `${ym.year}-${pad2(ym.month0 + 1)}-${pad2(d)}`;
}

function isStatementDay(day: number | null | undefined): day is number {
  return Number.isInteger(day) && (day as number) >= 1 && (day as number) <= 31;
}

/**
 * closing(P): the closing date of the statement a purchase is on. A purchase on
 * the closing day itself is on the next statement.
 */
export function purchaseClosingDate(
  purchaseDate: string,
  closingDay: number,
): string {
  const p = parts(purchaseDate);
  const sameMonth = clampedDate(p, closingDay);
  return purchaseDate < sameMonth
    ? sameMonth
    : clampedDate(shiftMonth(p, 1), closingDay);
}

/** The first date strictly after `closingDate` whose day is the due day. */
export function dueDateForClosing(closingDate: string, dueDay: number): string {
  const c = parts(closingDate);
  const sameMonth = clampedDate(c, dueDay);
  return sameMonth > closingDate
    ? sameMonth
    : clampedDate(shiftMonth(c, 1), dueDay);
}

/**
 * The statement date a row paid on `date` stores, for a date the person edited:
 * the day before the latest closing date strictly before `date`.
 */
export function statementDateForDueDate(
  date: string,
  closingDay: number,
): string {
  const d = parts(date);
  const sameMonth = clampedDate(d, closingDay);
  const closing =
    sameMonth < date ? sameMonth : clampedDate(shiftMonth(d, -1), closingDay);
  return addDaysYMD(closing, -1);
}

/** True when `value` has at most `decimalPlaces` decimal places. */
function hasAtMostPlaces(value: number, decimalPlaces: number): boolean {
  const places = Math.min(decimalPlaces, MONEY_SCALE);
  return (
    toScaledUnits(value, MONEY_SCALE) ===
    toScaledUnits(value, places) * 10n ** BigInt(MONEY_SCALE - places)
  );
}

function refuse(code: InstallmentPlanRefusal): InstallmentPlanResult {
  return { ok: false, code };
}

type DateRow = Pick<InstallmentPlanRow, "statementCloseDate" | "dueDate">;

function scheduleDates(input: InstallmentPlanInput): DateRow[] | null {
  const { schedule, purchaseDate, count } = input;
  const indexes = Array.from({ length: count }, (_, index) => index);
  if (schedule.kind === "interval") {
    const first = schedule.firstChargeDate || purchaseDate;
    return indexes.map((index) => ({
      statementCloseDate: null,
      dueDate: addDaysYMD(first, schedule.intervalDays * index),
    }));
  }
  const { closingDay, dueDay } = schedule;
  if (!isStatementDay(closingDay) || !isStatementDay(dueDay)) return null;
  const firstClosing = parts(purchaseClosingDate(purchaseDate, closingDay));
  return indexes.map((index) => {
    const closing = clampedDate(shiftMonth(firstClosing, index), closingDay);
    return {
      statementCloseDate: addDaysYMD(closing, -1),
      dueDate: dueDateForClosing(closing, dueDay),
    };
  });
}

/**
 * Spec 3 and 4. The total is divided in whole display units with the remainder
 * on the last installment, so the installments sum to the total exactly.
 */
export function buildInstallmentPlan(
  input: InstallmentPlanInput,
): InstallmentPlanResult {
  const { total, count, purchaseDate, schedule, decimalPlaces } = input;
  if (
    schedule.kind === "statement" &&
    (!isStatementDay(schedule.closingDay) || !isStatementDay(schedule.dueDay))
  ) {
    return refuse("installment_statement_days_missing");
  }
  if (!Number.isFinite(total) || total >= 0) {
    return refuse("installment_not_a_purchase");
  }
  if (
    !Number.isInteger(count) ||
    count < INSTALLMENT_MIN_COUNT ||
    count > INSTALLMENT_MAX_COUNT
  ) {
    return refuse("installment_count_invalid");
  }
  if (!hasAtMostPlaces(total, decimalPlaces)) {
    return refuse("installment_amount_invalid");
  }
  if (
    schedule.kind === "interval" &&
    schedule.firstChargeDate &&
    schedule.firstChargeDate < purchaseDate
  ) {
    return refuse("installment_date_before_statement");
  }

  const units = moneyUnits(total, decimalPlaces);
  const base = Math.trunc(units / count);
  if (base === 0) return refuse("installment_amount_invalid");
  const last = units - base * (count - 1);

  const dates = scheduleDates(input) as DateRow[];
  return {
    ok: true,
    rows: dates.map((date, index) => ({
      number: index + 1,
      ...date,
      amount: fromScaledUnits(
        BigInt(index === count - 1 ? last : base),
        decimalPlaces,
      ),
    })),
  };
}

export interface InstallmentListEntry {
  readonly dueDate: string;
  readonly amount: number;
}

/**
 * The earliest date an installment may carry: after the closing of the
 * purchase's own statement, or from the purchase on an interval card.
 */
export function isInstallmentDateAllowed(
  date: string,
  purchaseDate: string,
  schedule: InstallmentSchedule,
): boolean {
  if (schedule.kind === "interval") return date >= purchaseDate;
  if (!isStatementDay(schedule.closingDay)) return false;
  return date > purchaseClosingDate(purchaseDate, schedule.closingDay);
}

/**
 * Spec 4: the list the person confirmed, possibly edited, checked against the
 * plan. On success each row carries the statement it is on: the plan's where
 * the date is the plan's, otherwise `statementDateForDueDate` of the edit.
 */
export function validateInstallmentList(
  input: InstallmentPlanInput,
  entries: readonly InstallmentListEntry[],
): InstallmentPlanResult {
  const plan = buildInstallmentPlan(input);
  if (!plan.ok) return plan;
  if (entries.length !== input.count) {
    return refuse("installment_count_invalid");
  }
  const { decimalPlaces, schedule, purchaseDate } = input;
  let sumUnits = 0n;
  for (const entry of entries) {
    if (
      !Number.isFinite(entry.amount) ||
      entry.amount >= 0 ||
      !hasAtMostPlaces(entry.amount, decimalPlaces)
    ) {
      return refuse("installment_amount_invalid");
    }
    sumUnits += toScaledUnits(entry.amount, decimalPlaces);
  }
  if (sumUnits !== toScaledUnits(input.total, decimalPlaces)) {
    return refuse("installment_sum_mismatch");
  }
  if (
    entries.some(
      (entry) =>
        !isInstallmentDateAllowed(entry.dueDate, purchaseDate, schedule),
    )
  ) {
    return refuse("installment_date_before_statement");
  }
  return {
    ok: true,
    rows: entries.map((entry, index) => {
      const planned = plan.rows[index];
      const statementCloseDate =
        schedule.kind === "interval"
          ? null
          : entry.dueDate === planned.dueDate
            ? planned.statementCloseDate
            : statementDateForDueDate(
                entry.dueDate,
                schedule.closingDay as number,
              );
      return {
        number: index + 1,
        statementCloseDate,
        dueDate: entry.dueDate,
        amount: entry.amount,
      };
    }),
  };
}
