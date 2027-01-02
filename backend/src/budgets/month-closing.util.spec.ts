import { FxAggregate } from "../common/fx-aggregate";
import {
  buildMonthClosing,
  MonthClosingGroup,
  MonthClosingInput,
  MonthClosingItem,
} from "./month-closing.util";

const item = (
  kind: "income" | "expense",
  day: string,
  value: number | null,
  groupKey = "",
  settled = true,
): MonthClosingItem => {
  const amount = new FxAggregate();
  if (value === null) amount.addUnknown();
  else amount.addConverted(value);
  return { kind, date: `2027-01-${day}`, amount, groupKey, settled };
};

const group = (
  key: string,
  limit: number | null = null,
): MonthClosingGroup => ({
  key,
  categoryId: key,
  name: key,
  limit,
});

const input = (over: Partial<MonthClosingInput>): MonthClosingInput => ({
  today: "2027-01-12",
  currency: "BRL",
  places: 2,
  items: [],
  groups: new Map([
    ["food", group("food", 250)],
    ["home", group("home")],
  ]),
  history: new Map(),
  historyMonths: 0,
  budgetLimitTotal: null,
  unknownSchedules: [],
  ...over,
});

describe("buildMonthClosing", () => {
  it("answers income less bills and the day the money runs out", () => {
    const closing = buildMonthClosing(
      input({
        items: [
          item("income", "05", 1000),
          item("expense", "08", 600, "home"),
          item("expense", "25", 500, "food", false),
        ],
      }),
    );

    expect(closing.result).toBe(-100);
    expect(closing.runOutDay).toBe(25);
    expect(closing.expense).toEqual({
      total: 1100,
      known: 1100,
      paid: 600,
      pending: 500,
      overdue: 0,
    });
    expect(closing.timeline).toEqual([
      { day: 8, total: 600 },
      { day: 25, total: 1100 },
    ]);
  });

  it("has no result while a bill has no amount", () => {
    const closing = buildMonthClosing(
      input({
        items: [
          item("income", "05", 1000),
          item("expense", "08", 600, "home"),
          item("expense", "20", null, "food", false),
        ],
        unknownSchedules: ["Power", "Power"],
      }),
    );

    expect(closing.result).toBeNull();
    expect(closing.runOutDay).toBeNull();
    expect(closing.expense.total).toBeNull();
    expect(closing.expense.known).toBe(600);
    expect(closing.missing.schedules).toEqual(["Power"]);
    expect(closing.categories.find((c) => c.key === "food")?.total).toBeNull();
  });

  it("limits a category by its budget line, else by its usual spend", () => {
    const usual = new FxAggregate();
    usual.addConverted(900);
    const closing = buildMonthClosing(
      input({
        items: [
          item("expense", "08", 300, "food"),
          item("expense", "09", 100, "home"),
        ],
        history: new Map([["home", usual]]),
        historyMonths: 3,
      }),
    );

    expect(
      closing.categories.map((c) => [c.key, c.limit, c.limitKind]),
    ).toEqual([
      ["food", 250, "budget"],
      ["home", 300, "average"],
    ]);
  });
});
