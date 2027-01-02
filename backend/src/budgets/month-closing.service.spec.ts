import { AccountType } from "../accounts/entities/account.entity";
import { Category } from "../categories/entities/category.entity";
import { BudgetType } from "./entities/budget.entity";
import { MonthClosingService } from "./month-closing.service";

jest.mock("../common/db/scoped-db", () =>
  jest.requireActual("../test-helpers/scoped-db-testing").scopedDbMockModule(),
);

const categories = [
  { id: "salary", name: "Salary", parentId: null, categoryType: "income" },
  { id: "food", name: "Food", parentId: null, categoryType: "expense" },
  { id: "market", name: "Market", parentId: "food", categoryType: "expense" },
  { id: "moves", name: "Moves", parentId: null, categoryType: "transfer" },
];
const accounts = [
  { id: "bank", name: "Bank", accountType: AccountType.CHEQUING },
  { id: "loan", name: "Car loan", accountType: AccountType.LOAN },
  {
    id: "card",
    name: "Card",
    accountType: AccountType.CREDIT_CARD,
    statementSettlementDay: 5,
    statementDueDay: 15,
  },
];

const posted = (over: Record<string, unknown>) => ({
  category_id: null,
  debt_account_id: null,
  currency_code: "BRL",
  pay_date: "2027-01-05",
  total: "0",
  ...over,
});

const scheduled = (
  over: Record<string, unknown>,
  schedule: Record<string, unknown> = {},
) => ({
  dueDate: "2027-01-20",
  amount: -100,
  currencyCode: "BRL",
  categoryId: "food",
  isSplit: false,
  moneyDecimals: 4,
  directionAmount: -1,
  settlementAccountId: "bank",
  schedule: {
    name: "Bill",
    isInvestment: false,
    isTransfer: false,
    transferAccountId: null,
    splits: [],
    ...schedule,
  },
  ...over,
});

describe("MonthClosingService", () => {
  const manager = {
    query: jest.fn(),
    getRepository: jest.fn((entity) => ({
      find: jest.fn(async () => (entity === Category ? categories : accounts)),
    })),
  };
  const dataSource = {
    transaction: jest.fn(async (work) => work(manager)),
  };
  const budgets = { findAll: jest.fn(), getSummary: jest.fn() };
  const occurrences = { findOccurrences: jest.fn() };
  const service = new MonthClosingService(
    dataSource as never,
    budgets as never,
    occurrences as never,
    { getRateForDate: jest.fn(async () => null) } as never,
    {
      getDefaultCurrency: jest.fn(async () => "BRL"),
      getReportPlaces: jest.fn(async () => 2),
      buildConverter: jest.fn(async () => (value: number) => value),
    } as never,
  );

  beforeEach(() => {
    jest.useFakeTimers({ now: new Date("2027-01-12T12:00:00Z") });
    manager.query.mockResolvedValue([]);
    budgets.findAll.mockResolvedValue([]);
    occurrences.findOccurrences.mockResolvedValue([]);
  });
  afterEach(() => jest.useRealTimers());

  it("sorts posted rows into income, bills, debt payments and history", async () => {
    manager.query.mockResolvedValue([
      posted({ category_id: "salary", total: "1000" }),
      posted({ category_id: "market", total: "-300" }),
      posted({ debt_account_id: "loan", total: "-200" }),
      posted({ category_id: "moves", total: "-999" }),
      posted({
        category_id: "food",
        total: "-600",
        pay_date: "2026-12-05",
      }),
    ]);

    const closing = await service.getMonthClosing("user");

    expect(closing.income.total).toBe(1000);
    expect(closing.expense.total).toBe(500);
    expect(closing.result).toBe(500);
    expect(closing.categories.map((c) => [c.name, c.total, c.limit])).toEqual([
      ["Food", 300, 600],
      ["Car loan", 200, null],
    ]);
  });

  it("limits a category by the active monthly budget", async () => {
    budgets.findAll.mockResolvedValue([
      {
        id: "b",
        isActive: true,
        budgetType: BudgetType.MONTHLY,
        categories: [{ id: "line-loan", transferAccountId: "loan" }],
      },
    ]);
    budgets.getSummary.mockResolvedValue({
      totalBudgeted: 450,
      categoryBreakdown: [
        { budgetCategoryId: "l1", categoryId: "market", budgeted: 250 },
        {
          budgetCategoryId: "line-loan",
          categoryId: null,
          isTransfer: true,
          budgeted: 200,
        },
        {
          budgetCategoryId: "l2",
          categoryId: "salary",
          categoryType: "income",
        },
      ],
    });
    manager.query.mockResolvedValue([
      posted({ category_id: "market", total: "-300" }),
      posted({ debt_account_id: "loan", total: "-200" }),
    ]);

    const closing = await service.getMonthClosing("user");

    expect(closing.budgetLimitTotal).toBe(450);
    expect(closing.categories.map((c) => [c.name, c.limit])).toEqual([
      ["Market", 250],
      ["Car loan", 200],
    ]);
  });

  it("adds what is scheduled, dating overdue bills today", async () => {
    occurrences.findOccurrences.mockResolvedValue([
      scheduled({ dueDate: "2027-01-02" }),
      scheduled({}, { isInvestment: true }),
      scheduled({}, { isTransfer: true, transferAccountId: "bank" }),
      scheduled(
        { amount: -50 },
        { isTransfer: true, transferAccountId: "loan" },
      ),
      // Bought after the card closes: paid in February.
      scheduled({ settlementAccountId: "card", dueDate: "2027-01-20" }),
      scheduled(
        { isSplit: true, amount: -30, categoryId: null },
        {
          splits: [
            { categoryId: "food", amount: -10, transferAccountId: null },
            { categoryId: "market", amount: -20, transferAccountId: null },
          ],
        },
      ),
    ]);

    const closing = await service.getMonthClosing("user");

    expect(closing.expense).toMatchObject({
      total: 180,
      pending: 180,
      overdue: 100,
    });
  });

  it("names a schedule with no amount and one it cannot convert", async () => {
    occurrences.findOccurrences.mockResolvedValue([
      scheduled({ amount: null }, { name: "Power" }),
      scheduled({ currencyCode: "USD" }),
    ]);

    const closing = await service.getMonthClosing("user");

    expect(closing.result).toBeNull();
    expect(closing.missing.schedules).toEqual(["Power"]);
    expect(closing.missing.currencies).toHaveLength(1);
  });
});
