import { sumMoney } from "../../common/round.util";
import {
  buildInstallmentPlan,
  InstallmentPlanInput,
  InstallmentSchedule,
  statementDateForDueDate,
  validateInstallmentList,
} from "./installment-plan.util";

const statement = (
  closingDay: number,
  dueDay: number,
): InstallmentSchedule => ({ kind: "statement", closingDay, dueDay });

const input = (
  over: Partial<InstallmentPlanInput> = {},
): InstallmentPlanInput => ({
  total: -300,
  count: 3,
  purchaseDate: "2027-04-04",
  schedule: statement(5, 15),
  decimalPlaces: 2,
  ...over,
});

const rowsOf = (over: Partial<InstallmentPlanInput> = {}) => {
  const plan = buildInstallmentPlan(input(over));
  if (!plan.ok) throw new Error(plan.code);
  return plan.rows;
};

describe("buildInstallmentPlan on a statement card (spec 3.1)", () => {
  it.each([
    [5, 15, "2027-04-04", ["2027-04-15", "2027-05-15", "2027-06-15"]],
    [5, 15, "2027-04-05", ["2027-05-15", "2027-06-15", "2027-07-15"]],
    [4, 14, "2026-10-04", ["2026-11-14", "2026-12-14", "2027-01-14"]],
    [4, 14, "2026-10-01", ["2026-10-14", "2026-11-14", "2026-12-14"]],
    [25, 5, "2026-10-20", ["2026-11-05", "2026-12-05", "2027-01-05"]],
    [25, 5, "2026-10-26", ["2026-12-05", "2027-01-05", "2027-02-05"]],
    [10, 10, "2026-10-10", ["2026-12-10", "2027-01-10", "2027-02-10"]],
    [31, 10, "2027-02-15", ["2027-03-10", "2027-04-10", "2027-05-10"]],
    [31, 10, "2027-03-31", ["2027-05-10", "2027-06-10", "2027-07-10"]],
    [20, 31, "2027-01-05", ["2027-01-31", "2027-02-28", "2027-03-31"]],
    [30, 15, "2028-02-29", ["2028-04-15", "2028-05-15", "2028-06-15"]],
  ])("C=%i D=%i bought %s", (closingDay, dueDay, purchaseDate, dates) => {
    const rows = rowsOf({
      purchaseDate,
      schedule: statement(closingDay, dueDay),
    });
    expect(rows.map((row) => row.dueDate)).toEqual(dates);
  });

  it("stores the last day of each statement's cycle", () => {
    expect(rowsOf().map((row) => row.statementCloseDate)).toEqual([
      "2027-04-04",
      "2027-05-04",
      "2027-06-04",
    ]);
  });
});

describe("buildInstallmentPlan on an interval card (spec 3.3)", () => {
  const every30 = (firstChargeDate?: string): InstallmentSchedule => ({
    kind: "interval",
    intervalDays: 30,
    firstChargeDate,
  });

  it("charges on the purchase date and every 30 days after it", () => {
    const rows = rowsOf({
      total: -400,
      count: 4,
      purchaseDate: "2027-04-10",
      schedule: every30(),
    });
    expect(rows.map((row) => row.dueDate)).toEqual([
      "2027-04-10",
      "2027-05-10",
      "2027-06-09",
      "2027-07-09",
    ]);
    expect(rows.every((row) => row.statementCloseDate === null)).toBe(true);
  });

  it("starts on the first charge date when given", () => {
    const rows = rowsOf({
      purchaseDate: "2027-01-31",
      schedule: every30("2027-02-02"),
    });
    expect(rows.map((row) => row.dueDate)).toEqual([
      "2027-02-02",
      "2027-03-04",
      "2027-04-03",
    ]);
  });

  it("refuses a first charge before the purchase", () => {
    expect(
      buildInstallmentPlan(input({ schedule: every30("2027-04-03") })),
    ).toEqual({ ok: false, code: "installment_date_before_statement" });
  });
});

describe("amount division (spec 4)", () => {
  it.each([
    [-100, 3, [-33.33, -33.33, -33.34]],
    [-1000, 5, [-200, -200, -200, -200, -200]],
    [-99.99, 2, [-49.99, -50]],
    [-0.05, 3, [-0.01, -0.01, -0.03]],
  ])("%f in %i", (total, count, amounts) => {
    const rows = rowsOf({ total, count });
    expect(rows.map((row) => row.amount)).toEqual(amounts);
    expect(
      sumMoney(
        rows.map((row) => row.amount),
        2,
      ),
    ).toBe(total);
  });

  it.each([
    [{ total: -0.02 }, "installment_amount_invalid"],
    [{ total: 100 }, "installment_not_a_purchase"],
    [{ count: 1 }, "installment_count_invalid"],
    [{ count: 100 }, "installment_count_invalid"],
    [{ total: -10.001 }, "installment_amount_invalid"],
    [
      { schedule: { kind: "statement", closingDay: null, dueDay: 10 } },
      "installment_statement_days_missing",
    ],
  ] as const)("refuses %o", (over, code) => {
    expect(buildInstallmentPlan(input(over))).toEqual({ ok: false, code });
  });
});

describe("validateInstallmentList", () => {
  const entries = [
    { dueDate: "2027-04-15", amount: -100 },
    { dueDate: "2027-05-20", amount: -150 },
    { dueDate: "2027-06-15", amount: -50 },
  ];

  it("keeps the plan's statement and recomputes an edited date's", () => {
    const result = validateInstallmentList(input(), entries);
    expect(result.ok && result.rows.map((r) => r.statementCloseDate)).toEqual([
      "2027-04-04",
      "2027-05-04",
      "2027-06-04",
    ]);
    expect(statementDateForDueDate("2027-05-05", 5)).toBe("2027-04-04");
  });

  it("refuses a sum that differs from the total", () => {
    expect(validateInstallmentList(input({ total: -301 }), entries)).toEqual({
      ok: false,
      code: "installment_sum_mismatch",
    });
  });

  it("refuses a date on or before the purchase's closing", () => {
    expect(
      validateInstallmentList(input(), [
        { dueDate: "2027-04-05", amount: -100 },
        entries[1],
        entries[2],
      ]),
    ).toEqual({ ok: false, code: "installment_date_before_statement" });
  });
});
