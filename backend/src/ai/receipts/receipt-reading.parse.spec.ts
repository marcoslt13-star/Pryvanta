import { parseReceiptReading } from "./receipt-reading.parse";

const CATEGORY = "11111111-1111-1111-1111-111111111111";
const read = (answer: unknown) =>
  parseReceiptReading(
    typeof answer === "string" ? answer : JSON.stringify(answer),
    new Set([CATEGORY]),
    "2026-12-19",
  );

describe("parseReceiptReading", () => {
  it("reads a SIBS card slip", () => {
    expect(
      read({
        isReceipt: true,
        date: "2026-12-18",
        total: "41,30€",
        currency: "eur",
        merchant: "MEDITERRANEAMENTE",
        cardLast4: "1125",
        isRefund: false,
        categoryId: CATEGORY,
      }),
    ).toEqual({
      date: "2026-12-18",
      amount: 41.3,
      isRefund: false,
      currencyCode: "EUR",
      merchantName: "MEDITERRANEAMENTE",
      cardLast4: "1125",
      categoryId: CATEGORY,
    });
  });

  it("leaves what it cannot read empty instead of guessing", () => {
    expect(
      read({
        total: 5,
        date: "2026-02-30",
        currency: "€",
        cardLast4: "12",
        categoryId: "not-mine",
        merchant: "  ",
      }),
    ).toEqual({
      date: null,
      amount: 5,
      isRefund: false,
      currencyCode: null,
      merchantName: null,
      cardLast4: null,
      categoryId: null,
    });
  });

  it("refuses a date in the future", () => {
    expect(read({ total: 1, date: "2026-12-26" })?.date).toBeNull();
  });

  it("has no amount for an unreadable or zero total", () => {
    expect(read({ total: "abc" })?.amount).toBeNull();
    expect(read({ total: 0 })?.amount).toBeNull();
  });

  it("never keeps the alias wildcard in a shop name", () => {
    expect(read({ total: 1, merchant: "*SHOP*" })?.merchantName).toBe("SHOP");
  });

  it("returns null for a reply that is not a receipt or not JSON", () => {
    expect(read({ isReceipt: false })).toBeNull();
    expect(read("I cannot read this")).toBeNull();
  });
});
