"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { BrStatementFields } from "@/components/br-investments/BrStatementFields";
import { DateInput } from "@/components/ui/DateInput";
import { FormActions } from "@/components/ui/FormActions";
import { CurrencyInput } from "@/components/ui/CurrencyInput";
import { NumericInput } from "@/components/ui/NumericInput";
import { useDateFormat } from "@/hooks/useDateFormat";
import { useNumberFormat } from "@/hooks/useNumberFormat";
import { useFinancialToday } from "@/hooks/useFinancialToday";
import {
  brStatementLayout,
  BrStatementValues,
  withDerivedBalance,
} from "@/lib/br-statement";
import { entryDecimalPlaces, roundMoney, sumMoney } from "@/lib/format";
import { BrAsset } from "@/types/br-asset";
import {
  BrBalancesData,
  BrFundBalance,
  BrPortfolioTitle,
  BrPosition,
} from "@/types/br-position";

interface Props {
  positions: BrPosition[];
  assets: BrAsset[];
  /** The open quotas of each fund come from here. */
  titles?: BrPortfolioTitle[];
  onSave: (data: BrBalancesData) => Promise<void>;
  onCancel: () => void;
  /** A fund balance being corrected: its date stays. */
  editing?: BrFundBalance;
}

type Typed = BrStatementValues;

/** Balances copied from the statement. A row left blank is not written. */
export function BrBalancesForm({
  positions,
  assets,
  titles = [],
  onSave,
  onCancel,
  editing,
}: Props) {
  const t = useTranslations("brInvestments");
  const { formatDate } = useDateFormat();
  const today = useFinancialToday();
  const [date, setDate] = useState(editing?.valuationDate ?? today);
  const [typed, setTyped] = useState<Record<string, Typed>>({});
  const [isSaving, setSaving] = useState(false);
  // What the user typed for each fund; an untouched field shows the default.
  const [quotas, setQuotas] = useState<Record<string, number | undefined>>({});
  const [stated, setStated] = useState<
    Record<string, { gross?: number; net?: number }>
  >({});
  const { formatNumber } = useNumberFormat();

  // A fund is one figure per account: the quota value, for every purchase.
  const isFund = (position: BrPosition) =>
    assets.find((entry) => entry.id === position.assetId)?.product === "FUND";
  const fundKey = (position: BrPosition) =>
    `${position.assetId}:${position.accountId}`;
  const funds = [
    ...new Map(positions.filter(isFund).map((p) => [fundKey(p), p])).entries(),
  ];
  const heldQuotas = (key: string): number | null => {
    const lots = titles
      .filter((title) => `${title.assetId}:${title.accountId}` === key)
      .flatMap((title) => title.lots.filter((lot) => !lot.closed));
    return lots.length === 0 || lots.some((lot) => lot.quantity === null)
      ? null
      : sumMoney(
          lots.map((lot) => lot.quantity as number),
          8,
        );
  };

  // On a correction the quota value is read back from the gross balance.
  const quotaOf = (key: string): number | undefined => {
    if (key in quotas) return quotas[key];
    const held = heldQuotas(key);
    return editing?.grossBalance != null && held
      ? roundMoney(editing.grossBalance / held, 8)
      : undefined;
  };
  const grossOf = (key: string): number | undefined => {
    if (stated[key] && "gross" in stated[key]) return stated[key].gross;
    if (!(key in quotas) && editing) return editing.grossBalance ?? undefined;
    const held = heldQuotas(key);
    const quota = quotaOf(key);
    return held !== null && quota ? roundMoney(held * quota, 2) : undefined;
  };
  const netOf = (key: string): number | undefined =>
    stated[key] && "net" in stated[key]
      ? stated[key].net
      : (editing?.netBalance ?? undefined);
  const fundRows = funds.flatMap(([key, { assetId, accountId }]) => {
    const quotaValue = quotaOf(key);
    return quotaValue
      ? [
          {
            assetId,
            accountId,
            quotaValue,
            grossBalance: grossOf(key) ?? null,
            netBalance: netOf(key) ?? null,
          },
        ]
      : [];
  });

  const rows = Object.entries(typed).flatMap(([applicationId, value]) => {
    const position = positions.find((entry) => entry.id === applicationId);
    const asset = assets.find((entry) => entry.id === position?.assetId);
    if (!asset) return [];
    const row = withDerivedBalance(
      brStatementLayout(asset.product),
      value,
      entryDecimalPlaces(asset.currencyCode),
    );
    if (row.grossBalance == null && row.netBalance == null) return [];
    return [
      {
        applicationId,
        grossBalance: row.grossBalance ?? null,
        netBalance: row.netBalance ?? null,
        incomeTax: row.incomeTax ?? null,
        iof: row.iof ?? null,
        custodyFee: row.custodyFee ?? null,
      },
    ];
  });

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    await onSave({
      valuationDate: date,
      rows,
      ...(fundRows.length > 0 ? { funds: fundRows } : {}),
    });
    setSaving(false);
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <p className="text-sm text-gray-500 dark:text-gray-400">
        {t("balances.text")}
      </p>
      <div className="sm:max-w-xs">
        <DateInput
          id="br-balance-date"
          label={t("balances.date")}
          value={date}
          onDateChange={setDate}
          disabled={!!editing}
        />
      </div>
      {funds.map(([key, position]) => {
        const asset = assets.find((entry) => entry.id === position.assetId)!;
        const held = heldQuotas(key);
        const places = entryDecimalPlaces(asset.currencyCode);
        const state = (patch: { gross?: number; net?: number }) =>
          setStated((previous) => ({
            ...previous,
            [key]: { ...previous[key], ...patch },
          }));
        return (
          <fieldset key={key} className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <legend className="text-sm font-medium text-gray-900 dark:text-gray-100 mb-1">
              {asset.name}
            </legend>
            <NumericInput
              id={`br-balance-quota-${key}`}
              label={t("movement.quotaValue")}
              decimalPlaces={8}
              value={quotaOf(key)}
              onChange={(next) => {
                setQuotas((previous) => ({ ...previous, [key]: next }));
                // A new quota value works the gross balance out again.
                setStated(({ [key]: current, ...others }) => ({
                  ...others,
                  ...(current && "net" in current
                    ? { [key]: { net: current.net } }
                    : {}),
                }));
              }}
            />
            <CurrencyInput
              id={`br-balance-gross-${key}`}
              label={t("positions.gross")}
              decimalPlaces={places}
              allowNegative={false}
              value={grossOf(key)}
              onChange={(gross) => state({ gross })}
            />
            <CurrencyInput
              id={`br-balance-net-${key}`}
              label={t("positions.net")}
              decimalPlaces={places}
              allowNegative={false}
              value={netOf(key)}
              onChange={(net) => state({ net })}
            />
            {held !== null && (
              <p className="sm:self-end sm:pb-2 text-sm text-gray-500 dark:text-gray-400">
                {t("movement.quotasHeld", { quotas: formatNumber(held, 8) })}
              </p>
            )}
          </fieldset>
        );
      })}
      {positions.filter((position) => !isFund(position)).map((position) => {
        const asset = assets.find((entry) => entry.id === position.assetId);
        if (!asset) return null;
        const places = entryDecimalPlaces(asset.currencyCode);
        const set = (patch: Typed) =>
          setTyped((previous) => ({
            ...previous,
            [position.id]: { ...previous[position.id], ...patch },
          }));
        return (
          <fieldset
            key={position.id}
            className="grid grid-cols-1 sm:grid-cols-4 gap-3"
          >
            <legend className="text-sm font-medium text-gray-900 dark:text-gray-100 mb-1">
              {asset.name} -{" "}
              {position.applicationDate
                ? formatDate(position.applicationDate)
                : t("positions.aggregate")}
            </legend>
            <BrStatementFields
              layout={brStatementLayout(asset.product)}
              values={typed[position.id] ?? {}}
              decimals={places}
              id={(name) => `br-balance-${name}-${position.id}`}
              onChange={set}
            />
          </fieldset>
        );
      })}
      <FormActions
        onCancel={onCancel}
        submitLabel={t("balances.save")}
        isSubmitting={isSaving}
        submitDisabled={(rows.length === 0 && fundRows.length === 0) || !date}
      />
    </form>
  );
}
