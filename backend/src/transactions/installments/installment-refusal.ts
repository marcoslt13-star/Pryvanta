import { UnprocessableEntityException } from "@nestjs/common";
import { tr } from "../../i18n/translate";
import { InstallmentPlanRefusal } from "./installment-plan.util";

/**
 * The refusal codes of docs/specs/credit-card-installments.md section 9 that
 * answer 422, beside the plan's own.
 */
export type InstallmentRefusal =
  | InstallmentPlanRefusal
  | "installment_account_not_card"
  | "installment_structural_edit";

const REFUSAL_MESSAGES: Readonly<
  Record<InstallmentRefusal, { key: string; fallback: string }>
> = {
  installment_account_not_card: {
    key: "errors.installments.accountNotCard",
    fallback: "Only a credit card purchase can be paid in installments",
  },
  installment_statement_days_missing: {
    key: "errors.installments.statementDaysMissing",
    fallback:
      "Set the card's statement closing day and payment due day before entering a purchase in installments",
  },
  installment_not_a_purchase: {
    key: "errors.installments.notAPurchase",
    fallback: "Only a purchase (a negative amount) can be paid in installments",
  },
  installment_count_invalid: {
    key: "errors.installments.countInvalid",
    fallback:
      "A purchase is paid in 2 to 99 installments, listed in order, one per installment",
  },
  installment_sum_mismatch: {
    key: "errors.installments.sumMismatch",
    fallback: "The installments do not add up to the purchase's total",
  },
  installment_amount_invalid: {
    key: "errors.installments.amountInvalid",
    fallback:
      "Each installment must be a negative amount with no more decimal places than the currency has",
  },
  installment_date_before_statement: {
    key: "errors.installments.dateBeforeStatement",
    fallback:
      "An installment must be dated after the closing of the statement the purchase is on, and never before the purchase",
  },
  installment_structural_edit: {
    key: "errors.installments.structuralEdit",
    fallback:
      "An installment of a purchase cannot be moved to another account, turned into a transfer or split. Edit the purchase instead",
  },
};

/** A section 9 refusal: 422, its code in `errorCode`, nothing written. */
export function installmentRefusal(
  code: InstallmentRefusal,
): UnprocessableEntityException {
  const { key, fallback } = REFUSAL_MESSAGES[code];
  return new UnprocessableEntityException({
    message: tr(key, fallback),
    errorCode: code,
  });
}
