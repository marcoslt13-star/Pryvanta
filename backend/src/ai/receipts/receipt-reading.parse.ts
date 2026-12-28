import { z } from "zod";
import { aiAmountToUnits } from "../../email-receipts/ai/email-receipt-ai.extraction";
import { extractJsonObject } from "../../email-receipts/ai/email-receipt-ai.schema";
import { stripHtml } from "../../common/sanitization.util";
import { FIAT_MONEY_DECIMALS, fromScaledUnits } from "../../common/round.util";

/**
 * A model's reading of one card payment slip (docs/specs/receipt-photo-entry.md).
 * Pure. Every field the model did not state readably is null: nothing is
 * guessed, and the form shows the field as one to fill in.
 */
export interface ReceiptReading {
  /** YYYY-MM-DD. */
  date: string | null;
  /** The receipt's total, positive. */
  amount: number | null;
  isRefund: boolean;
  currencyCode: string | null;
  merchantName: string | null;
  cardLast4: string | null;
  /** One of the user's own category ids, or null. */
  categoryId: string | null;
}

const field = z.union([z.string().max(300), z.number()]).nullish();

const answerSchema = z.object({
  isReceipt: z.boolean().nullish(),
  date: field,
  total: field,
  currency: field,
  merchant: field,
  cardLast4: field,
  isRefund: z.boolean().nullish(),
  categoryId: field,
});

const text = (value: string | number | null | undefined): string =>
  (stripHtml(String(value ?? "")) ?? "").replace(/\s+/g, " ").trim();

/** A real calendar date not after `latest`, else null. */
function readDate(value: string, latest: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const parsed = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return null;
  if (parsed.toISOString().slice(0, 10) !== value) return null;
  return value <= latest && value >= "2000-01-01" ? value : null;
}

/**
 * Null when the reply is not the expected JSON, or the image is not a receipt.
 * A reading without an amount is returned: the caller decides it failed.
 */
export function parseReceiptReading(
  content: string,
  categoryIds: ReadonlySet<string>,
  latestDate: string,
): ReceiptReading | null {
  const checked = answerSchema.safeParse(extractJsonObject(content));
  if (!checked.success || checked.data.isReceipt === false) return null;
  const answer = checked.data;

  const units =
    answer.total === null || answer.total === undefined
      ? null
      : aiAmountToUnits(answer.total);
  const currency = text(answer.currency).toUpperCase();
  const card = text(answer.cardLast4);
  const categoryId = text(answer.categoryId);
  const merchant = text(answer.merchant)
    // `*` is the alias wildcard, so a learned name never carries one.
    .replace(/\*/g, "")
    .slice(0, 100)
    .trim();

  return {
    date: readDate(text(answer.date), latestDate),
    amount:
      units === null || units === 0
        ? null
        : fromScaledUnits(BigInt(units), FIAT_MONEY_DECIMALS),
    isRefund: answer.isRefund === true,
    currencyCode: /^[A-Z]{3}$/.test(currency) ? currency : null,
    merchantName: merchant || null,
    cardLast4: /^\d{4}$/.test(card) ? card : null,
    categoryId: categoryIds.has(categoryId) ? categoryId : null,
  };
}
