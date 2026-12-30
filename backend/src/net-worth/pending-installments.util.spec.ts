import {
  PENDING_INSTALLMENTS_BY_MONTH_SQL,
  pendingCardRowSql,
} from "./pending-installments.util";

describe("pendingCardRowSql", () => {
  const sql = pendingCardRowSql("a", "d.day", "$5::DATE");

  it("counts only rows dated after the measured day", () => {
    expect(sql.startsWith("t.transaction_date > d.day")).toBe(true);
  });

  it("counts installments of purchases already made", () => {
    expect(sql).toContain(
      "t.installment_group_id IS NOT NULL AND t.purchase_date <= d.day",
    );
  });

  it("counts every later-dated credit card row but transfers", () => {
    expect(sql).toContain("a.account_type = 'CREDIT_CARD'");
    expect(sql).toContain("t.is_transfer IS NOT TRUE");
  });

  it("holds past days to the rows entered by then", () => {
    expect(sql).toContain("d.day >= $5::DATE OR t.created_at::DATE <= d.day");
  });

  it("is what the monthly net-worth statement reads", () => {
    expect(PENDING_INSTALLMENTS_BY_MONTH_SQL).toContain(sql);
  });
});
