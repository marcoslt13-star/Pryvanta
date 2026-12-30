"use client";

import { useTranslations } from "next-intl";
import { AccountSelect } from "@/components/accounts/shared/AccountSelect";
import { CurrencyInput } from "@/components/ui/CurrencyInput";
import { DateInput } from "@/components/ui/DateInput";
import { Input } from "@/components/ui/Input";
import { NumericInput } from "@/components/ui/NumericInput";
import { Select } from "@/components/ui/Select";
import { useDateFormat } from "@/hooks/useDateFormat";
import { useMainAccountName } from "@/hooks/useMainAccountName";
import { accountSelectOption } from "@/lib/account-utils";
import { brTaxFields, isEquityFund, isUnitProduct } from "@/lib/br-movement";
import { BrMovementValues, movementGross } from "@/lib/br-movement-data";
import { entryDecimalPlaces } from "@/lib/format";
import { Account } from "@/types/account";
import { BrAsset } from "@/types/br-asset";
import { BrMovementType, BrPosition } from "@/types/br-position";

interface Props {
  asset: BrAsset;
  type: BrMovementType;
  values: BrMovementValues;
  /** The open purchases of the title in the account. */
  positions: BrPosition[];
  cashAccountId: string;
  cashAccounts: Account[];
  /** The income tax the server worked out, shown while the field is blank. */
  estimatedTax?: number;
  onChange: (patch: BrMovementValues) => void;
}

/** The fields one movement of one product has, in the statement's order. */
export function BrMovementFields({
  asset,
  type,
  values,
  positions,
  cashAccountId,
  cashAccounts,
  estimatedTax,
  onChange,
}: Props) {
  const t = useTranslations("brInvestments");
  const { formatDate } = useDateFormat();
  const mainName = useMainAccountName();
  const places = entryDecimalPlaces(asset.currencyCode);
  const units = isUnitProduct(asset.product);
  const fund = asset.product === "FUND";
  const buy = type === "BUY";
  const redemption = type === "REDEMPTION";
  const byValue = redemption && !units;
  const paid = !buy && type !== "FEE" && type !== "COME_COTAS";
  const tax = brTaxFields(asset.product);
  const withQuantity = type === "COME_COTAS" || (units && (buy || redemption));

  const money = (name: keyof BrMovementValues, label: string, value?: number) => (
    <CurrencyInput
      id={`br-movement-${name}`}
      label={label}
      decimalPlaces={places}
      allowNegative={false}
      value={value ?? (values[name] as number | undefined)}
      onChange={(next) => onChange({ [name]: next })}
    />
  );
  const units8 = (name: "quantity" | "quotaValue", label: string) => (
    <NumericInput
      id={`br-movement-${name}`}
      label={label}
      decimalPlaces={8}
      value={values[name]}
      onChange={(next) => onChange({ [name]: next })}
    />
  );

  return (
    <>
      {buy && ["LCI", "LCA", "CRA"].includes(asset.product) && (
        <DateInput
          id="br-movement-integralisation"
          label={t("movement.integralisation")}
          value={values.integralisationDate ?? ""}
          onDateChange={(next) =>
            onChange({ integralisationDate: next || undefined })
          }
        />
      )}
      {withQuantity &&
        units8("quantity", t(fund ? "movement.quotas" : "movement.quantity"))}
      {fund && (buy || redemption) &&
        units8("quotaValue", t("movement.quotaValue"))}
      {buy && !fund && (
        <NumericInput
          id="br-movement-rate"
          label={t("movement.contractedRate")}
          decimalPlaces={4}
          allowNegative
          value={values.contractedRate}
          onChange={(next) => onChange({ contractedRate: next })}
        />
      )}
      {byValue && positions.length > 1 && (
        <Select
          id="br-movement-purchase"
          label={t("movement.purchase")}
          value={values.applicationId ?? ""}
          onChange={(event) =>
            onChange({ applicationId: event.target.value || undefined })
          }
          options={[
            { value: "", label: t("movement.choose") },
            ...positions.map((position) => ({
              value: position.id,
              label: position.applicationDate
                ? formatDate(position.applicationDate)
                : t("positions.aggregate"),
            })),
          ]}
        />
      )}
      {type === "AMORTISATION" &&
        money("principal", t("movement.principal"))}
      {type !== "FEE" && type !== "COME_COTAS" &&
        money(
          "gross",
          t(
            type === "AMORTISATION"
              ? "movement.interestWith"
              : buy
                ? "movement.amount"
                : "movement.gross",
          ),
          movementGross(asset, values),
        )}
      {type === "COME_COTAS" && money("incomeTax", t("discount.incomeTax"))}
      {paid && tax.incomeTax &&
        money(
          "incomeTax",
          t(
            redemption && isEquityFund(asset)
              ? "movement.taxOrEstimate"
              : "discount.incomeTax",
          ),
          values.incomeTax ?? estimatedTax,
        )}
      {paid && tax.iof && money("iof", t("discount.iof"))}
      {(type === "FEE" || (buy && !fund)) &&
        money("fees", t(type === "FEE" ? "movement.fee" : "movement.costs"))}
      {paid && asset.product === "TESOURO_DIRETO" &&
        money("fees", t("discount.custodyFee"))}
      {byValue && (
        <label className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300 sm:self-end sm:pb-2">
          <input
            type="checkbox"
            checked={!!values.redeemedAll}
            onChange={(event) => onChange({ redeemedAll: event.target.checked })}
          />
          {t("movement.redeemedAll")}
        </label>
      )}
      {byValue && !values.redeemedAll &&
        money("balanceLeft", t("movement.balanceLeft"))}
      {(type === "INTEREST" || type === "AMORTISATION") &&
        money("balanceGross", t("movement.balanceGross"))}
      {(type === "INTEREST" ||
        type === "AMORTISATION" ||
        (byValue && !values.redeemedAll)) &&
        money("balanceNet", t("movement.balanceNet"))}
      {type !== "COME_COTAS" && (
        <AccountSelect
          id="br-movement-cash"
          label={t(buy || type === "FEE" ? "movement.fundsFrom" : "movement.fundsTo")}
          value={cashAccountId}
          onChange={(event) =>
            onChange({ cashAccountId: event.target.value })
          }
          options={[
            { value: "", label: t("movement.noCash") },
            ...cashAccounts.map((account) =>
              accountSelectOption(account, mainName(account.name)),
            ),
          ]}
        />
      )}
      <div className="sm:col-span-3">
        <Input
          id="br-movement-note"
          label={t("movement.note")}
          maxLength={500}
          value={values.note ?? ""}
          onChange={(event) => onChange({ note: event.target.value })}
        />
      </div>
    </>
  );
}
