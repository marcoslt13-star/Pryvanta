import { BadRequestException } from "@nestjs/common";
import { roundMoney, sumMoney } from "../common/round.util";
import { tr } from "../i18n/translate";
import { BrProduct } from "./br-asset.constants";
import {
  BrTaxTerms,
  estimateEquityTax,
  isEquityFund,
} from "./br-equity-tax.rules";
import { BrLot, totalOf, UNIT_PLACES } from "./br-ledger.rules";
import { assertNotInFuture } from "./br-position.rules";
import { BrEventInputDto } from "./dto/br-event.dto";
import { BrAsset } from "./entities/br-asset.entity";
import { BrEventType } from "./entities/br-event.entity";

export type BrMovementType = Exclude<BrEventType, "REVERSAL">;

/** An event a product does not admit is refused, not only hidden. */
export const BR_PRODUCT_EVENTS: Readonly<
  Record<string, readonly BrMovementType[]>
> = {
  TESOURO_DIRETO: ["BUY", "INTEREST", "REDEMPTION", "MATURITY", "FEE"],
  CDB: ["BUY", "INTEREST", "REDEMPTION", "MATURITY", "FEE"],
  LCI: ["BUY", "INTEREST", "REDEMPTION", "MATURITY", "FEE"],
  LCA: ["BUY", "INTEREST", "REDEMPTION", "MATURITY", "FEE"],
  CRA: ["BUY", "INTEREST", "AMORTISATION", "REDEMPTION", "MATURITY", "FEE"],
  FUND: ["BUY", "INTEREST", "REDEMPTION", "COME_COTAS", "FEE"],
};

/** These are redeemed by quantity; the others by value (example E1). */
export const BR_UNIT_PRODUCTS: readonly string[] = ["TESOURO_DIRETO", "FUND"];

export interface BrAllocationPlan {
  applicationId: string;
  principal: number | null;
  quantity: number | null;
  closes: boolean;
}

export interface BrEventPlan {
  eventType: BrMovementType;
  tradeDate: string;
  gross: number;
  incomeTax: number;
  iof: number;
  fees: number;
  allocations: BrAllocationPlan[];
  /** The income tax was worked out here, not copied from the statement. */
  incomeTaxEstimated: boolean;
  /** The gross balance left on a purchase redeemed in part by value. */
  balanceLeft: { applicationId: string; grossBalance: number } | null;
}

/** The contracted terms a movement is checked against. */
export type BrMovementTerms = BrTaxTerms &
  Partial<Pick<BrAsset, "liquidity" | "graceEndDate">>;

/** A redemption the contract does not admit is refused (unknown admits). */
function assertRedeemable(terms: BrMovementTerms, date: string): void {
  if (terms.liquidity === "AT_MATURITY") {
    refuse("onlyAtMaturity", "This title is redeemed at maturity only");
  }
  if (
    terms.liquidity === "AFTER_GRACE" &&
    terms.graceEndDate &&
    date < terms.graceEndDate
  ) {
    refuse("inGracePeriod", "This title is still in its grace period");
  }
}

/**
 * A fund is redeemed at its average cost: every open purchase gives the same
 * fraction of its quotas and of its cost.
 */
function redeemAverage(
  input: BrEventInputDto,
  open: readonly BrLot[],
): BrAllocationPlan[] {
  if (!input.quantity) refuse("quantityRequired", "Inform the quantity");
  if (open.some((lot) => lot.quantity === null)) {
    refuse(
      "quantityUnknown",
      "A purchase has no quantity; undo its opening balance and enter it again",
    );
  }
  const held = open.map((lot) => lot.quantity as number);
  const total = sumMoney(held, UNIT_PLACES);
  if (input.quantity > total) {
    refuse("quantityAbove", "The quantity is larger than what you hold");
  }
  if (input.quantity >= total) return open.map(whole);
  const parts = prorate(input.quantity, held, UNIT_PLACES);
  return open.map((lot, index) => ({
    applicationId: lot.id,
    quantity: parts[index],
    principal:
      lot.principal === null
        ? null
        : roundMoney((lot.principal * input.quantity!) / total),
    closes: false,
  }));
}

function refuse(key: string, fallback: string): never {
  throw new BadRequestException(tr(`errors.brInvestments.${key}`, fallback));
}

const byAge = (a: BrLot, b: BrLot) =>
  (a.applicationDate ?? "").localeCompare(b.applicationDate ?? "") ||
  a.createdAt.getTime() - b.createdAt.getTime() ||
  a.id.localeCompare(b.id);

/** `total` split in proportion to `weights`; the last part takes the rest. */
function prorate(
  total: number,
  weights: readonly number[],
  places: number,
): number[] {
  const sum = sumMoney([...weights], places);
  let given = 0;
  return weights.map((weight, index) => {
    const part =
      index === weights.length - 1
        ? roundMoney(total - given, places)
        : roundMoney((total * weight) / sum, places);
    given = roundMoney(given + part, places);
    return part;
  });
}

function whole(lot: BrLot): BrAllocationPlan {
  return {
    applicationId: lot.id,
    principal: lot.principal,
    quantity: lot.quantity,
    closes: true,
  };
}

function redeemUnits(
  input: BrEventInputDto,
  product: BrProduct,
  open: readonly BrLot[],
): BrAllocationPlan[] {
  if (!input.quantity) refuse("quantityRequired", "Inform the quantity");
  if (product === "FUND") return redeemAverage(input, open);
  // Tesouro Direto sells the oldest purchase first (specification 4).
  const chosen =
    product === "TESOURO_DIRETO" || !input.applicationId
      ? [...open].sort(byAge)
      : open.filter((lot) => lot.id === input.applicationId);
  if (chosen.some((lot) => lot.quantity === null)) {
    refuse(
      "quantityUnknown",
      "A purchase has no quantity; undo its opening balance and enter it again",
    );
  }
  const available = sumMoney(
    chosen.map((lot) => lot.quantity as number),
    UNIT_PLACES,
  );
  if (input.quantity > available) {
    refuse("quantityAbove", "The quantity is larger than what you hold");
  }
  let rest = input.quantity;
  const parts: BrAllocationPlan[] = [];
  for (const lot of chosen) {
    if (rest <= 0) break;
    const held = lot.quantity as number;
    const taken = Math.min(rest, held);
    const closes = taken >= held;
    parts.push({
      applicationId: lot.id,
      quantity: taken,
      principal:
        lot.principal === null
          ? null
          : closes
            ? lot.principal
            : roundMoney((lot.principal * taken) / held),
      closes,
    });
    rest = roundMoney(rest - taken, UNIT_PLACES);
  }
  return parts;
}

/**
 * What a movement does to the purchases of one title in one account. The
 * preview and the write both come from here. `lots` are all of them.
 */
export function planEvent(
  input: BrEventInputDto,
  terms: BrMovementTerms,
  lots: readonly BrLot[],
): BrEventPlan {
  const { product } = terms;
  const type = input.eventType;
  if (!BR_PRODUCT_EVENTS[product]?.includes(type)) {
    refuse("eventNotAllowed", "This product does not admit this movement");
  }
  assertNotInFuture(input.tradeDate);
  if (type === "REDEMPTION") assertRedeemable(terms, input.tradeDate);
  if (
    type === "COME_COTAS" &&
    (terms.comeCotas === "NOT_SUBJECT" || terms.comeCotas === "NOT_APPLICABLE")
  ) {
    refuse("eventNotAllowed", "This product does not admit this movement");
  }
  const money = (value: number | null | undefined) =>
    value == null ? 0 : roundMoney(value);
  const plan: BrEventPlan = {
    eventType: type,
    tradeDate: input.tradeDate,
    gross: money(input.gross),
    incomeTax: money(input.incomeTax),
    iof: money(input.iof),
    fees: money(input.fees),
    allocations: [],
    incomeTaxEstimated: false,
    balanceLeft: null,
  };
  if (type === "BUY") {
    if (!plan.gross) refuse("amountRequired", "Inform the amount");
    if (BR_UNIT_PRODUCTS.includes(product) && !input.quantity) {
      refuse("quantityRequired", "Inform the quantity");
    }
    return { ...plan, incomeTax: 0, iof: 0 };
  }
  const open = lots.filter((lot) => !lot.closed);
  if (open.length === 0) refuse("noOpenPurchase", "No purchase is open");
  const started = (lot: BrLot) =>
    lot.applicationDate === null || lot.applicationDate <= input.tradeDate;

  if (type === "FEE") {
    if (!plan.fees) refuse("amountRequired", "Inform the amount");
    return { ...plan, gross: 0, incomeTax: 0, iof: 0 };
  }
  if (type === "COME_COTAS") {
    if (!input.quantity || !plan.incomeTax) {
      refuse("comeCotasRequired", "Inform the quotas and the tax");
    }
    if (open.some((lot) => lot.quantity === null)) {
      refuse(
        "quantityUnknown",
        "A purchase has no quantity; undo its opening balance and enter it again",
      );
    }
    const held = open.map((lot) => lot.quantity as number);
    if (input.quantity >= sumMoney(held, UNIT_PLACES)) {
      refuse("quantityAbove", "The quantity is larger than what you hold");
    }
    const parts = prorate(input.quantity, held, UNIT_PLACES);
    plan.allocations = open.map((lot, index) => ({
      applicationId: lot.id,
      principal: 0,
      quantity: parts[index],
      closes: false,
    }));
    return { ...plan, gross: 0, iof: 0, fees: 0 };
  }

  if (type === "AMORTISATION") {
    const returned = money(input.principal);
    if (!returned) refuse("amountRequired", "Inform the amount");
    const principals = open.map((lot) => lot.principal);
    const total = totalOf(principals);
    if (total === null) {
      refuse("principalUnknown", "A purchase has no amount applied");
    }
    if (returned > total) {
      refuse("principalAbove", "More than the amount still applied");
    }
    const parts = prorate(returned, principals as number[], 4);
    plan.allocations = open.map((lot, index) => ({
      applicationId: lot.id,
      principal: parts[index],
      quantity: null,
      closes: parts[index] >= (lot.principal as number),
    }));
    plan.gross = sumMoney([returned, plan.gross]);
  } else {
    if (!plan.gross) refuse("amountRequired", "Inform the amount");
    if (type === "MATURITY") {
      plan.allocations = open.map(whole);
    } else if (type === "REDEMPTION") {
      if (BR_UNIT_PRODUCTS.includes(product)) {
        plan.allocations = redeemUnits(input, product, open);
      } else {
        const lot =
          open.find((entry) => entry.id === input.applicationId) ??
          (open.length === 1 ? open[0] : undefined);
        if (!lot) refuse("purchaseRequired", "Choose the purchase");
        if (input.redeemedAll) {
          plan.allocations = [whole(lot)];
        } else {
          const left = money(input.balanceLeft);
          if (!left) {
            refuse(
              "balanceLeftRequired",
              "Inform the balance left, or say that all was redeemed",
            );
          }
          plan.allocations = [
            {
              applicationId: lot.id,
              principal:
                lot.principal === null
                  ? null
                  : roundMoney(
                      (lot.principal * plan.gross) / (plan.gross + left),
                    ),
              quantity: null,
              closes: false,
            },
          ];
          plan.balanceLeft = { applicationId: lot.id, grossBalance: left };
        }
      }
    }
  }
  // A tax left blank on a stock fund is worked out from the average cost.
  if (type === "REDEMPTION" && input.incomeTax == null && isEquityFund(terms)) {
    const costs = totalOf(plan.allocations.map((part) => part.principal));
    if (costs !== null) {
      plan.incomeTax = estimateEquityTax(plan.gross, costs);
      plan.incomeTaxEstimated = true;
    }
  }
  const touched = new Set(plan.allocations.map((part) => part.applicationId));
  if (open.some((lot) => touched.has(lot.id) && !started(lot))) {
    refuse("beforePurchase", "The date is before the purchase");
  }
  if (plan.gross < plan.incomeTax + plan.iof + plan.fees) {
    refuse("discountsAbove", "The discounts are larger than the gross amount");
  }
  return plan;
}
