import { registerDateSql } from "./register-date-basis";

describe("registerDateSql", () => {
  it("reads the row's own date when the link named no other", () => {
    expect(registerDateSql({}, '"transaction"')).toBe(
      "transaction.transactionDate",
    );
    expect(registerDateSql({}, "bf")).toBe("bf.transactionDate");
  });

  it("reads the day a row counts on in a budget", () => {
    expect(registerDateSql({ budgetDates: true }, "bf")).toContain(
      "card.statement_due_day",
    );
  });

  it("reads a card's statement date", () => {
    expect(registerDateSql({ statementDates: true }, "bf")).toBe(
      "COALESCE(bf.statement_close_date, bf.transaction_date)",
    );
  });
});
