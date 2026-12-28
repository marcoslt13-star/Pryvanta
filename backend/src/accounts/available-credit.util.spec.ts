import {
  creditFiguresOf,
  loadPendingInstallmentSums,
} from "./available-credit.util";

describe("creditFiguresOf (spec section 6)", () => {
  it("is the limit plus the balance plus the installments still to come", () => {
    expect(
      creditFiguresOf({ creditLimit: 5000, currentBalance: -1000 }, -1200, 4),
    ).toEqual({ pendingInstallmentsTotal: -1200, availableCredit: 2800 });
  });

  it("reads a NUMERIC limit and balance as the strings the driver returns", () => {
    expect(
      creditFiguresOf(
        { creditLimit: "5000.00000000", currentBalance: "-1400.00000000" },
        -800,
        4,
      ),
    ).toEqual({ pendingInstallmentsTotal: -800, availableCredit: 2800 });
  });

  it("treats an account with no installments as zero pending", () => {
    expect(
      creditFiguresOf(
        { creditLimit: 5000, currentBalance: -1000 },
        undefined,
        4,
      ),
    ).toEqual({ pendingInstallmentsTotal: 0, availableCredit: 4000 });
  });

  it("is signed: negative over the limit, above the limit in credit", () => {
    expect(
      creditFiguresOf({ creditLimit: 5000, currentBalance: -5500 }, -1200, 4)
        .availableCredit,
    ).toBe(-1700);
    expect(
      creditFiguresOf({ creditLimit: 5000, currentBalance: 250 }, 0, 4)
        .availableCredit,
    ).toBe(5250);
  });

  it.each([null, undefined, 0, -100])(
    "is null, never zero, for a limit of %p",
    (creditLimit) => {
      expect(
        creditFiguresOf({ creditLimit, currentBalance: -1000 }, -1200, 4),
      ).toEqual({ pendingInstallmentsTotal: -1200, availableCredit: null });
    },
  );

  it("sums without float drift", () => {
    expect(
      creditFiguresOf({ creditLimit: 0.3, currentBalance: -0.1 }, -0.2, 4)
        .availableCredit,
    ).toBe(0);
  });
});

describe("loadPendingInstallmentSums", () => {
  it("asks nothing for no accounts", async () => {
    const query = jest.fn();
    const sums = await loadPendingInstallmentSums(
      { query } as never,
      [],
      "2026-10-10",
    );
    expect(sums.size).toBe(0);
    expect(query).not.toHaveBeenCalled();
  });

  it("sums installment rows dated after today, per account", async () => {
    const query = jest
      .fn()
      .mockResolvedValue([{ accountId: "a", pending: "-1200.00000000" }]);
    const sums = await loadPendingInstallmentSums(
      { query } as never,
      ["a", "b"],
      "2026-10-10",
    );
    expect(sums.get("a")).toBe(-1200);
    expect(sums.has("b")).toBe(false);
    const [sql, params] = query.mock.calls[0];
    expect(sql).toContain("installment_group_id IS NOT NULL");
    expect(sql).toContain("transaction_date > $2");
    expect(params).toEqual([["a", "b"], "2026-10-10"]);
  });
});
