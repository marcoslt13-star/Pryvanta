import { budgetDateGroupColumns, budgetDateSql } from "./budget-card-date.sql";

describe("budgetDateSql", () => {
  const sql = budgetDateSql("t");

  it("moves only a card's own purchase, and keeps every other row's date", () => {
    expect(sql).toContain("card.account_type = 'CREDIT_CARD'");
    expect(sql).toContain("t.is_transfer = false");
    expect(sql).toContain("t.installment_group_id IS NULL");
    expect(sql).toMatch(/\), t\.transaction_date\)$/);
  });

  it("puts a purchase on the closing day on the next statement", () => {
    expect(sql).toContain("t.transaction_date < bought.m +");
  });

  it("names every column it reads, for a grouped query", () => {
    for (const column of budgetDateGroupColumns("t")) {
      expect(sql).toContain(column);
    }
  });
});
