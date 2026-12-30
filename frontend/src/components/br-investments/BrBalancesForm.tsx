"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { BrStatementFields } from "@/components/br-investments/BrStatementFields";
import { DateInput } from "@/components/ui/DateInput";
import { FormActions } from "@/components/ui/FormActions";
import { useDateFormat } from "@/hooks/useDateFormat";
import { useFinancialToday } from "@/hooks/useFinancialToday";
import {
  brStatementLayout,
  BrStatementValues,
  withDerivedBalance,
} from "@/lib/br-statement";
import { entryDecimalPlaces } from "@/lib/format";
import { BrAsset } from "@/types/br-asset";
import { BrBalancesData, BrPosition } from "@/types/br-position";

interface Props {
  positions: BrPosition[];
  assets: BrAsset[];
  onSave: (data: BrBalancesData) => Promise<void>;
  onCancel: () => void;
}

type Typed = BrStatementValues;

/** Balances copied from the statement. A row left blank is not written. */
export function BrBalancesForm({ positions, assets, onSave, onCancel }: Props) {
  const t = useTranslations("brInvestments");
  const { formatDate } = useDateFormat();
  const today = useFinancialToday();
  const [date, setDate] = useState(today);
  const [typed, setTyped] = useState<Record<string, Typed>>({});
  const [isSaving, setSaving] = useState(false);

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
    await onSave({ valuationDate: date, rows });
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
        />
      </div>
      {positions.map((position) => {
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
        submitDisabled={rows.length === 0 || !date}
      />
    </form>
  );
}
