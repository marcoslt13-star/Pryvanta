"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import toast from "react-hot-toast";
import { BrStatementFields } from "@/components/br-investments/BrStatementFields";
import { Button } from "@/components/ui/Button";
import { CurrencyInput } from "@/components/ui/CurrencyInput";
import { DateInput } from "@/components/ui/DateInput";
import { FormActions } from "@/components/ui/FormActions";
import { NumericInput } from "@/components/ui/NumericInput";
import { Select } from "@/components/ui/Select";
import { useFinancialToday } from "@/hooks/useFinancialToday";
import { useNumberFormat } from "@/hooks/useNumberFormat";
import { brPositionsApi } from "@/lib/br-positions";
import { newClientId } from "@/lib/client-id";
import { getErrorMessage } from "@/lib/errors";
import { entryDecimalPlaces } from "@/lib/format";
import { brStatementLayout, withDerivedBalance } from "@/lib/br-statement";
import { Account } from "@/types/account";
import { BrAsset } from "@/types/br-asset";
import {
  BrOpeningLoadData,
  BrOpeningPreview,
  BrOpeningRowData,
  BrPosition,
} from "@/types/br-position";

interface Props {
  assets: BrAsset[];
  accounts: Account[];
  onConfirm: (data: BrOpeningLoadData, idempotencyKey: string) => Promise<void>;
  onCancel: () => void;
  /** The purchases of the load being corrected. */
  editing?: BrPosition[];
}

const EXEMPT_PRODUCTS = ["LCI", "LCA", "CRA"];
const PERIODIC_INTEREST = [
  "MONTHLY",
  "QUARTERLY",
  "SEMIANNUAL",
  "ANNUAL",
  "OTHER",
];

/** A title that pays before it matures may already have paid something. */
const paysInterest = (asset: BrAsset): boolean =>
  asset.titleKind === "IPCA_JUROS" ||
  asset.titleKind === "PREFIXADO_JUROS" ||
  (asset.interestPayment
    ? PERIODIC_INTEREST.includes(asset.interestPayment)
    : asset.product === "CRA");

interface Row extends BrOpeningRowData {
  key: string;
}

const emptyRow = (): Row => ({ key: newClientId() });

const rowOf = (position: BrPosition): Row => ({
  key: position.id,
  applicationId: position.id,
  applicationDate: position.applicationDate,
  integralisationDate: position.integralisationDate,
  amount: position.amount,
  quantity: position.quantity,
  purchaseCosts: position.purchaseCosts,
  grossBalance: position.informedValuation?.grossBalance ?? null,
  netBalance: position.informedValuation?.netBalance ?? null,
  incomeTax: position.informedValuation?.incomeTax ?? null,
  iof: position.informedValuation?.iof ?? null,
  custodyFee: position.informedValuation?.custodyFee ?? null,
  contractedRate: position.contractedRate,
});

/** Titles already held: fill in, review what the server read, confirm. */
export function BrOpeningForm({
  assets,
  accounts,
  onConfirm,
  onCancel,
  editing,
}: Props) {
  const t = useTranslations("brInvestments");
  const { formatCurrency } = useNumberFormat();
  const today = useFinancialToday();
  const first = editing?.[0];
  const [assetId, setAssetId] = useState(first?.assetId ?? "");
  const [accountId, setAccountId] = useState(first?.accountId ?? "");
  const [isAggregate, setAggregate] = useState(first?.isAggregate ?? false);
  const [referenceDate, setReferenceDate] = useState(() => {
    const shown = (editing ?? [])
      .flatMap((p) => p.informedValuation?.valuationDate ?? [])
      .sort();
    return shown.pop() ?? first?.referenceDate ?? today;
  });
  const [interest, setInterest] = useState<number | undefined>(
    first?.interestReceived ?? undefined,
  );
  const [rows, setRows] = useState<Row[]>(() =>
    editing ? editing.map(rowOf) : [emptyRow()],
  );
  const [review, setReview] = useState<{
    data: BrOpeningLoadData;
    preview: BrOpeningPreview;
    idempotencyKey: string;
  } | null>(null);
  const [isBusy, setBusy] = useState(false);

  const asset = assets.find((entry) => entry.id === assetId);
  const places = entryDecimalPlaces(asset?.currencyCode ?? "BRL");
  const layout = asset && brStatementLayout(asset.product);
  const showsInterest =
    interest !== undefined || (!!asset && paysInterest(asset));
  const hasRate = !!asset && asset.product !== "FUND";
  const rateOf = (row: Row) =>
    row.contractedRate === undefined
      ? (asset?.contractedRate ?? null)
      : row.contractedRate;
  // The bank screens show no payment date: it is the purchase date until typed over.
  const integralisationOf = (row: Row) =>
    row.integralisationDate === undefined
      ? row.applicationDate
      : row.integralisationDate;
  const brokerage = accounts.filter(
    (account) =>
      account.accountType === "INVESTMENT" &&
      account.accountSubType !== "INVESTMENT_CASH" &&
      !account.isClosed &&
      (!asset || account.currencyCode === asset.currencyCode),
  );

  const toData = (): BrOpeningLoadData => ({
    replacesLoadId: first?.loadId ?? undefined,
    assetId,
    accountId,
    referenceDate,
    isAggregate,
    interestReceived: interest ?? null,
    rows: (isAggregate ? rows.slice(0, 1) : rows).map((typed) => {
      const row = layout ? withDerivedBalance(layout, typed, places) : typed;
      return {
        applicationId: row.applicationId,
        applicationDate: isAggregate ? null : row.applicationDate || null,
        integralisationDate:
          asset && EXEMPT_PRODUCTS.includes(asset.product)
            ? (isAggregate
                ? row.integralisationDate
                : integralisationOf(row)) || null
            : null,
        amount: row.amount ?? null,
        quantity: row.quantity ?? null,
        purchaseCosts: row.purchaseCosts ?? null,
        grossBalance: row.grossBalance ?? null,
        netBalance: row.netBalance ?? null,
        incomeTax: layout?.charges.includes("incomeTax")
          ? (row.incomeTax ?? null)
          : null,
        iof: layout?.charges.includes("iof") ? (row.iof ?? null) : null,
        custodyFee: layout?.charges.includes("custodyFee")
          ? (row.custodyFee ?? null)
          : null,
        contractedRate: hasRate ? rateOf(row) : null,
      };
    }),
  });

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      if (review) {
        await onConfirm(review.data, review.idempotencyKey);
      } else {
        const data = toData();
        const preview = await brPositionsApi.preview(data);
        // One key per review: confirming it twice writes once.
        setReview({ data, preview, idempotencyKey: newClientId() });
      }
    } catch (error) {
      toast.error(getErrorMessage(error, t("opening.reviewFailed")));
    }
    setBusy(false);
  };

  if (review) {
    const { totals, likelyDuplicates } = review.preview;
    const money = (value: number | null) =>
      value === null
        ? t("positions.unknown")
        : formatCurrency(value, asset?.currencyCode ?? "BRL");
    return (
      <form onSubmit={submit} className="space-y-4">
        <h3 className="text-base font-semibold text-gray-900 dark:text-gray-100">
          {asset?.name}
        </h3>
        <dl className="grid grid-cols-2 gap-2 text-sm text-gray-900 dark:text-gray-100">
          <dt>{t("opening.count")}</dt>
          <dd className="text-right">{totals.count}</dd>
          <dt>{t("positions.cost")}</dt>
          <dd className="text-right">{money(totals.amount)}</dd>
          <dt>{t("positions.gross")}</dt>
          <dd className="text-right">{money(totals.grossBalance)}</dd>
          <dt>{t("positions.net")}</dt>
          <dd className="text-right">{money(totals.netBalance)}</dd>
        </dl>
        {likelyDuplicates.length > 0 && (
          <p
            role="alert"
            className="text-sm text-amber-700 dark:text-amber-400"
          >
            {t("opening.duplicates", { count: likelyDuplicates.length })}
          </p>
        )}
        <p className="text-sm text-gray-500 dark:text-gray-400">
          {t("opening.noMoney")}
        </p>
        <div className="flex flex-wrap items-end justify-end gap-3">
          <Button
            type="button"
            variant="outline"
            onClick={() => setReview(null)}
            className="mr-auto"
          >
            {t("form.back")}
          </Button>
          <FormActions
            className="pt-0"
            onCancel={onCancel}
            submitLabel={t("opening.confirm")}
            isSubmitting={isBusy}
          />
        </div>
      </form>
    );
  }

  const change = (key: string, patch: BrOpeningRowData) =>
    setRows((previous) =>
      previous.map((row) => (row.key === key ? { ...row, ...patch } : row)),
    );

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Select
          id="br-open-asset"
          label={t("opening.asset")}
          value={assetId}
          onChange={(e) => {
            setAssetId(e.target.value);
            setAccountId("");
          }}
          options={[
            { value: "", label: t("opening.choose") },
            ...assets.map((entry) => ({ value: entry.id, label: entry.name })),
          ]}
        />
        <Select
          id="br-open-account"
          label={t("opening.account")}
          value={accountId}
          onChange={(e) => setAccountId(e.target.value)}
          options={[
            { value: "", label: t("opening.choose") },
            ...brokerage.map((account) => ({
              value: account.id,
              label: account.name,
            })),
          ]}
        />
        <Select
          id="br-open-mode"
          label={t("opening.mode")}
          value={isAggregate ? "aggregate" : "purchases"}
          onChange={(e) => setAggregate(e.target.value === "aggregate")}
          options={[
            { value: "purchases", label: t("opening.purchases") },
            { value: "aggregate", label: t("opening.aggregate") },
          ]}
        />
        <DateInput
          id="br-open-reference"
          label={t("balances.date")}
          value={referenceDate}
          onDateChange={setReferenceDate}
        />
      </div>
      {brokerage.length === 0 && (
        <p className="text-sm text-amber-700 dark:text-amber-400">
          {t("opening.noAccount")}
        </p>
      )}

      {(isAggregate ? rows.slice(0, 1) : rows).map((row, index) => {
        const id = (name: string) => `br-open-${name}-${row.key}`;
        return (
          <fieldset
            key={row.key}
            className="border-t border-gray-200 dark:border-gray-700 pt-3 grid grid-cols-1 sm:grid-cols-3 gap-3"
          >
            <legend className="text-sm font-medium text-gray-900 dark:text-gray-100">
              {isAggregate
                ? t("positions.aggregate")
                : t("opening.purchase", { number: index + 1 })}
            </legend>
            {!isAggregate && (
              <DateInput
                id={id("date")}
                label={t("positions.date")}
                value={row.applicationDate ?? ""}
                onDateChange={(applicationDate) =>
                  change(row.key, { applicationDate })
                }
              />
            )}
            {!isAggregate &&
              asset &&
              EXEMPT_PRODUCTS.includes(asset.product) && (
                <DateInput
                  id={id("integralisation")}
                  label={t("opening.integralisation")}
                  value={integralisationOf(row) ?? ""}
                  onDateChange={(integralisationDate) =>
                    change(row.key, { integralisationDate })
                  }
                />
              )}
            {hasRate && (
              <NumericInput
                id={id("rate")}
                label={t("opening.rate")}
                decimalPlaces={4}
                allowNegative
                value={rateOf(row) ?? undefined}
                onChange={(contractedRate) =>
                  change(row.key, { contractedRate: contractedRate ?? null })
                }
              />
            )}
            <CurrencyInput
              id={id("amount")}
              label={t("opening.amount")}
              decimalPlaces={places}
              allowNegative={false}
              value={row.amount ?? undefined}
              onChange={(amount) => change(row.key, { amount })}
            />
            {asset && (
              <NumericInput
                id={id("quantity")}
                label={t("opening.quantity")}
                decimalPlaces={8}
                value={row.quantity ?? undefined}
                onChange={(quantity) => change(row.key, { quantity })}
              />
            )}
            {layout && (
              <div className="sm:col-span-3 grid grid-cols-1 sm:grid-cols-4 gap-3">
                <BrStatementFields
                  layout={layout}
                  values={row}
                  decimals={places}
                  id={id}
                  onChange={(patch) => change(row.key, patch)}
                />
              </div>
            )}
            {!isAggregate && rows.length > 1 && (
              <div className="sm:col-span-3">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setRows((previous) =>
                      previous.filter((r) => r.key !== row.key),
                    )
                  }
                >
                  {t("opening.removePurchase")}
                </Button>
              </div>
            )}
          </fieldset>
        );
      })}
      {!isAggregate && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setRows((previous) => [...previous, emptyRow()])}
        >
          {t("opening.addPurchase")}
        </Button>
      )}
      {showsInterest && (
        <div className="sm:max-w-xs">
          <CurrencyInput
            id="br-open-interest"
            label={t("opening.interest")}
            decimalPlaces={places}
            allowNegative={false}
            value={interest}
            onChange={setInterest}
          />
        </div>
      )}
      <FormActions
        onCancel={onCancel}
        submitLabel={t("opening.review")}
        isSubmitting={isBusy}
        submitDisabled={!assetId || !accountId || !referenceDate}
      />
    </form>
  );
}
