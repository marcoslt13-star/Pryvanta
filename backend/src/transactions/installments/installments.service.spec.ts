import {
  NotFoundException,
  UnprocessableEntityException,
} from "@nestjs/common";
import { QueryFailedError } from "typeorm";

jest.mock("../../common/db/locks", () => ({
  ...jest.requireActual("../../common/db/locks"),
  lockTransactionRows: jest.fn(),
}));
jest.mock("../../common/db/scoped-db", () =>
  jest
    .requireActual("../../test-helpers/scoped-db-testing")
    .scopedDbMockModule(),
);
jest.mock("../../common/date-utils", () => ({
  ...jest.requireActual("../../common/date-utils"),
  todayYMD: jest.fn(() => "2026-12-12"),
}));
jest.mock("../../common/currency-places.util", () => ({
  ...jest.requireActual("../../common/currency-places.util"),
  loadCurrencyPlaces: jest.fn(),
  loadCurrencyPlacesForRead: jest.fn(),
}));

import { lockTransactionRows } from "../../common/db/locks";
import { createScopedDbMocks } from "../../test-helpers/scoped-db-testing";
import { Account, AccountType } from "../../accounts/entities/account.entity";
import {
  loadCurrencyPlaces,
  loadCurrencyPlacesForRead,
} from "../../common/currency-places.util";
import { ActionHistoryService } from "../../action-history/action-history.service";
import { Transaction } from "../entities/transaction.entity";
import { TransactionsService } from "../transactions.service";
import {
  INSTALLMENT_GROUP_NUMBER_INDEX,
  InstallmentsService,
} from "./installments.service";
import { CreateInstallmentsDto } from "./dto/installments.dto";

const USER = "user-1";
const CARD = "00000000-0000-4000-8000-000000000001";
const GROUP = "00000000-0000-4000-8000-0000000000a1";

/** Closing day 5, due day 15: a purchase on 2026-12-10 closes 2027-01-05. */
const card = (over: Partial<Account> = {}): Account =>
  ({
    id: CARD,
    userId: USER,
    accountType: AccountType.CREDIT_CARD,
    currencyCode: "BRL",
    isClosed: false,
    statementSettlementDay: 5,
    statementDueDay: 15,
    creditLimit: 5000,
    currentBalance: -800,
    ...over,
  }) as Account;

const createDto = (
  over: Partial<CreateInstallmentsDto> = {},
): CreateInstallmentsDto => ({
  groupId: GROUP,
  accountId: CARD,
  purchaseDate: "2026-12-10",
  amount: -100,
  count: 3,
  payeeName: "Store",
  installments: [
    { number: 1, date: "2027-01-15", amount: -33.33 },
    { number: 2, date: "2027-02-15", amount: -33.33 },
    { number: 3, date: "2027-03-15", amount: -33.34 },
  ],
  ...over,
});

function harness(account: Account | null = card(), existing: string[] = []) {
  const accountRepo = { findOne: jest.fn().mockResolvedValue(account) };
  const transactionRepo = {
    find: jest.fn().mockResolvedValue(existing.map((id) => ({ id }))),
  };
  const { dataSource } = createScopedDbMocks([
    [Account, accountRepo],
    [Transaction, transactionRepo],
  ]);
  let n = 0;
  const transactions = {
    create: jest.fn(async () => ({ id: `tx-${++n}` })),
    findOne: jest.fn(async (_user: string, id: string) => ({
      id,
      payeeName: "Store",
      currencyCode: "BRL",
    })),
    dispatchDeferredRecompute: jest.fn().mockResolvedValue(undefined),
    snapshotTransaction: jest.fn((row: { id: string }) => ({ id: row.id })),
    remove: jest.fn().mockResolvedValue([]),
  };
  const history = { record: jest.fn().mockResolvedValue(null) };
  const service = new InstallmentsService(
    dataSource as never,
    transactions as unknown as TransactionsService,
    history as unknown as ActionHistoryService,
  );
  return { service, transactions, history, accountRepo, transactionRepo };
}

beforeEach(() => {
  jest.clearAllMocks();
  (loadCurrencyPlaces as jest.Mock).mockResolvedValue(new Map([["BRL", 2]]));
  (loadCurrencyPlacesForRead as jest.Mock).mockResolvedValue(
    new Map([["BRL", 2]]),
  );
});

const refusalCode = async (promise: Promise<unknown>): Promise<string> => {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(UnprocessableEntityException);
    return (
      (error as UnprocessableEntityException).getResponse() as {
        errorCode: string;
      }
    ).errorCode;
  }
  throw new Error("expected a refusal");
};

describe("InstallmentsService.preview (spec 4, 6.2)", () => {
  it("divides the total over the statements after the purchase", async () => {
    const h = harness();
    const preview = await h.service.preview(USER, {
      accountId: CARD,
      purchaseDate: "2026-12-10",
      amount: -100,
      count: 3,
    });
    expect(preview.installments).toEqual([
      { number: 1, date: "2027-01-15", amount: -33.33 },
      { number: 2, date: "2027-02-15", amount: -33.33 },
      { number: 3, date: "2027-03-15", amount: -33.34 },
    ]);
  });

  it("sends a purchase on the closing day to the next statement", async () => {
    const h = harness();
    const preview = await h.service.preview(USER, {
      accountId: CARD,
      purchaseDate: "2026-12-05",
      amount: -100,
      count: 2,
    });
    expect(preview.installments[0].date).toBe("2027-01-15");
  });

  it("charges an interval card every N days, with no statement days", async () => {
    const h = harness(
      card({
        statementSettlementDay: null,
        statementDueDay: null,
        installmentIntervalDays: 30,
      }),
    );
    const preview = await h.service.preview(USER, {
      accountId: CARD,
      purchaseDate: "2026-12-10",
      amount: -90,
      count: 3,
    });
    expect(preview.installments.map((row) => row.date)).toEqual([
      "2026-12-10",
      "2027-01-09",
      "2027-02-08",
    ]);
  });

  it("refuses an account that is not a credit card", async () => {
    const h = harness(card({ accountType: AccountType.CHEQUING }));
    expect(
      await refusalCode(
        h.service.preview(USER, {
          accountId: CARD,
          purchaseDate: "2026-12-10",
          amount: -100,
          count: 2,
        }),
      ),
    ).toBe("installment_account_not_card");
  });

  it("refuses a card without its statement days", async () => {
    const h = harness(card({ statementDueDay: null }));
    expect(
      await refusalCode(
        h.service.preview(USER, {
          accountId: CARD,
          purchaseDate: "2026-12-10",
          amount: -100,
          count: 2,
        }),
      ),
    ).toBe("installment_statement_days_missing");
  });

  it("answers 404 for an account that is not the user's", async () => {
    const h = harness(null);
    await expect(
      h.service.preview(USER, {
        accountId: CARD,
        purchaseDate: "2026-12-10",
        amount: -100,
        count: 2,
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(h.accountRepo.findOne).toHaveBeenCalledWith({
      where: { id: CARD, userId: USER },
    });
  });

  it("refuses a closed card", async () => {
    const h = harness(card({ isClosed: true }));
    await expect(
      h.service.preview(USER, {
        accountId: CARD,
        purchaseDate: "2026-12-10",
        amount: -100,
        count: 2,
      }),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
  });
});

describe("InstallmentsService.create (spec 8)", () => {
  it("writes each installment through the single-row create, then recomputes and records once", async () => {
    const h = harness();
    const result = await h.service.create(USER, createDto());

    expect(result.created).toBe(true);
    expect(result.groupId).toBe(GROUP);
    expect(result.transactions.map((t) => t.id)).toEqual([
      "tx-1",
      "tx-2",
      "tx-3",
    ]);
    expect(h.transactions.create).toHaveBeenCalledTimes(3);
    const [, firstDto, firstOptions] = h.transactions.create.mock
      .calls[0] as unknown as [string, any, any];
    expect(firstDto).toEqual({
      accountId: CARD,
      transactionDate: "2027-01-15",
      amount: -33.33,
      currencyCode: "BRL",
      payeeName: "Store",
    });
    expect(firstOptions).toMatchObject({
      recordHistory: false,
      installment: {
        groupId: GROUP,
        number: 1,
        count: 3,
        purchaseDate: "2026-12-10",
        statementCloseDate: "2027-01-04",
      },
    });
    const lastOptions = (
      h.transactions.create.mock.calls[2] as unknown as [string, any, any]
    )[2];
    expect(lastOptions.installment).toMatchObject({
      number: 3,
      statementCloseDate: "2027-03-04",
    });
    // One deferred set shared by every row, dispatched once after the commit.
    expect(lastOptions.deferDerivedRecompute).toBe(
      firstOptions.deferDerivedRecompute,
    );
    expect(h.transactions.dispatchDeferredRecompute).toHaveBeenCalledTimes(1);
    expect(h.history.record).toHaveBeenCalledTimes(1);
    expect(h.history.record).toHaveBeenCalledWith(
      USER,
      expect.objectContaining({
        entityType: "bulk_transaction",
        entityId: GROUP,
        action: "bulk_create",
        afterData: {
          installmentGroupId: GROUP,
          transactionIds: ["tx-1", "tx-2", "tx-3"],
        },
        descriptionKey: "createdInstallmentPurchase",
        descriptionParams: expect.objectContaining({
          count: 3,
          amountValue: -100,
          amountCurrency: "BRL",
        }),
      }),
    );
  });

  it("names no server-formatted amount in the history text, and keeps the figure for the reader's client (#1316)", async () => {
    const h = harness();
    await h.service.create(USER, createDto());
    const [, entry] = h.history.record.mock.calls[0] as unknown as [
      string,
      { description: string; descriptionParams: Record<string, unknown> },
    ];
    expect(entry.description).toBe(
      "Created a purchase in 3 installments: Store",
    );
    // No en-US rendering of the amount anywhere in the entry's text.
    expect(entry.description).not.toMatch(/100/);
    expect(entry.descriptionParams).not.toHaveProperty("amount");
    expect(entry.descriptionParams).toMatchObject({
      payee: "Store",
      amountValue: -100,
      amountCurrency: "BRL",
      count: 3,
    });
  });

  it("resolves only after its history entry is written, so a quick Undo finds it", async () => {
    const h = harness();
    let written!: () => void;
    h.history.record.mockReturnValue(
      new Promise<null>((resolve) => {
        written = () => resolve(null);
      }),
    );
    let resolved = false;
    const pending = h.service.create(USER, createDto()).then((result) => {
      resolved = true;
      return result;
    });
    // Every await before the history write has run; the create waits on it.
    await new Promise((resolve) => setImmediate(resolve));
    expect(h.history.record).toHaveBeenCalledTimes(1);
    expect(resolved).toBe(false);
    written();
    await pending;
    expect(resolved).toBe(true);
  });

  it("stores the statement of an edited date, not the plan's", async () => {
    const h = harness();
    await h.service.create(
      USER,
      createDto({
        installments: [
          { number: 1, date: "2027-01-15", amount: -33.33 },
          { number: 2, date: "2027-03-10", amount: -33.33 },
          { number: 3, date: "2027-03-15", amount: -33.34 },
        ],
      }),
    );
    const second = (
      h.transactions.create.mock.calls[1] as unknown as [string, any, any]
    )[2];
    // Stored is the last day of the statement's cycle. The plan's for
    // installment 2 ends 2027-02-04; the edited date is in the March one.
    expect(second.installment.statementCloseDate).toBe("2027-03-04");
  });

  it("passes the descriptive fields given and nothing else", async () => {
    const h = harness();
    await h.service.create(
      USER,
      createDto({
        payeeName: undefined,
        payeeId: "00000000-0000-4000-8000-0000000000b1",
        categoryId: "00000000-0000-4000-8000-0000000000c1",
        description: "Phone",
        tagIds: ["00000000-0000-4000-8000-0000000000d1"],
      }),
    );
    const [, dto] = h.transactions.create.mock.calls[0] as unknown as [
      string,
      any,
    ];
    expect(dto).toMatchObject({
      payeeId: "00000000-0000-4000-8000-0000000000b1",
      categoryId: "00000000-0000-4000-8000-0000000000c1",
      description: "Phone",
      tagIds: ["00000000-0000-4000-8000-0000000000d1"],
    });
    expect(dto).not.toHaveProperty("payeeName");
  });

  it("answers a group already written with its rows and writes nothing", async () => {
    const h = harness(card(), ["old-1", "old-2", "old-3"]);
    const result = await h.service.create(USER, createDto());
    expect(result.created).toBe(false);
    expect(result.transactions.map((t) => t.id)).toEqual([
      "old-1",
      "old-2",
      "old-3",
    ]);
    expect(h.transactionRepo.find).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: USER, installmentGroupId: GROUP },
        order: { installmentNumber: "ASC" },
      }),
    );
    expect(h.transactions.create).not.toHaveBeenCalled();
    expect(h.transactions.dispatchDeferredRecompute).not.toHaveBeenCalled();
    expect(h.history.record).not.toHaveBeenCalled();
  });

  const conflict = () =>
    new QueryFailedError("INSERT", [], {
      code: "23505",
      constraint: INSTALLMENT_GROUP_NUMBER_INDEX,
    } as never);

  it("answers a retry that raced past the lookup with the group the other one wrote", async () => {
    const h = harness();
    h.transactionRepo.find
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ id: "won-1" }, { id: "won-2" }]);
    h.transactions.create.mockRejectedValueOnce(conflict());
    const result = await h.service.create(USER, createDto());
    expect(result.created).toBe(false);
    expect(result.transactions.map((t) => t.id)).toEqual(["won-1", "won-2"]);
    expect(h.transactions.dispatchDeferredRecompute).not.toHaveBeenCalled();
    expect(h.history.record).not.toHaveBeenCalled();
  });

  it("rethrows the conflict when the group id is not the user's", async () => {
    const h = harness();
    h.transactions.create.mockRejectedValueOnce(conflict());
    await expect(h.service.create(USER, createDto())).rejects.toBeInstanceOf(
      QueryFailedError,
    );
  });

  it("rethrows any other failure, recording nothing", async () => {
    const h = harness();
    h.transactions.create
      .mockResolvedValueOnce({ id: "tx-1" })
      .mockRejectedValueOnce(new Error("row 2 failed"));
    await expect(h.service.create(USER, createDto())).rejects.toThrow(
      "row 2 failed",
    );
    expect(h.transactions.dispatchDeferredRecompute).not.toHaveBeenCalled();
    expect(h.history.record).not.toHaveBeenCalled();
  });

  it.each<[string, Partial<CreateInstallmentsDto>]>([
    [
      "installment_count_invalid",
      {
        installments: [
          { number: 2, date: "2027-01-15", amount: -33.33 },
          { number: 1, date: "2027-02-15", amount: -33.33 },
          { number: 3, date: "2027-03-15", amount: -33.34 },
        ],
      },
    ],
    [
      "installment_count_invalid",
      {
        installments: [
          { number: 1, date: "2027-01-15", amount: -50 },
          { number: 2, date: "2027-02-15", amount: -50 },
        ],
      },
    ],
    [
      "installment_sum_mismatch",
      {
        installments: [
          { number: 1, date: "2027-01-15", amount: -33.33 },
          { number: 2, date: "2027-02-15", amount: -33.33 },
          { number: 3, date: "2027-03-15", amount: -33.33 },
        ],
      },
    ],
    [
      "installment_amount_invalid",
      {
        installments: [
          { number: 1, date: "2027-01-15", amount: -33.333 },
          { number: 2, date: "2027-02-15", amount: -33.33 },
          { number: 3, date: "2027-03-15", amount: -33.337 },
        ],
      },
    ],
    [
      "installment_date_before_statement",
      {
        installments: [
          { number: 1, date: "2027-01-05", amount: -33.33 },
          { number: 2, date: "2027-02-15", amount: -33.33 },
          { number: 3, date: "2027-03-15", amount: -33.34 },
        ],
      },
    ],
    ["installment_not_a_purchase", { amount: 100 }],
  ])("refuses %s before writing anything", async (code, over) => {
    const h = harness();
    expect(await refusalCode(h.service.create(USER, createDto(over)))).toBe(
      code,
    );
    expect(h.transactions.create).not.toHaveBeenCalled();
    expect(h.history.record).not.toHaveBeenCalled();
  });

  it("refuses an account that is not a card before writing anything", async () => {
    const h = harness(card({ accountType: AccountType.SAVINGS }));
    expect(await refusalCode(h.service.create(USER, createDto()))).toBe(
      "installment_account_not_card",
    );
    expect(h.transactions.create).not.toHaveBeenCalled();
  });
});

describe("InstallmentsService.deleteGroup", () => {
  const lockedAs = (statuses: Record<string, string>) =>
    (lockTransactionRows as jest.Mock).mockResolvedValue(
      new Map(
        Object.entries(statuses).map(([id, status]) => [id, { id, status }]),
      ),
    );

  it("removes every installment in one entry and keeps the reconciled ones", async () => {
    const h = harness(card(), ["a", "b", "c"]);
    lockedAs({ a: "RECONCILED", b: "UNRECONCILED", c: "CLEARED" });
    await expect(h.service.deleteGroup(USER, GROUP)).resolves.toEqual({
      deleted: 2,
      keptReconciled: 1,
    });
    expect(h.transactions.remove.mock.calls.map((call) => call[1])).toEqual([
      "b",
      "c",
    ]);
    expect(h.transactions.dispatchDeferredRecompute).toHaveBeenCalledTimes(1);
    expect(h.history.record).toHaveBeenCalledWith(
      USER,
      expect.objectContaining({
        action: "bulk_delete",
        beforeData: { transactions: [{ id: "b" }, { id: "c" }] },
        descriptionKey: "deletedInstallmentPurchase",
      }),
    );
  });

  it("answers 404 for a purchase the user does not hold, removing nothing", async () => {
    const h = harness();
    await expect(h.service.deleteGroup(USER, GROUP)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(h.transactions.remove).not.toHaveBeenCalled();
  });
});
