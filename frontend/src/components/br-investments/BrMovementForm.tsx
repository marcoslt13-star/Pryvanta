"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { BrBalancesForm } from "@/components/br-investments/BrBalancesForm";
import { BrMovementFields } from "@/components/br-investments/BrMovementFields";
import { AccountSelect } from "@/components/accounts/shared/AccountSelect";
import { DateInput } from "@/components/ui/DateInput";
import { FormActions } from "@/components/ui/FormActions";
import { Select } from "@/components/ui/Select";
import { useFinancialToday } from "@/hooks/useFinancialToday";
import { useMainAccountName } from "@/hooks/useMainAccountName";
import { useNumberFormat } from "@/hooks/useNumberFormat";
import { accountSelectOption } from "@/lib/account-utils";
import { brMovementTypes } from "@/lib/br-movement";
import {
  BrMovementValues,
  defaultCashAccount,
  toMovementData,
} from "@/lib/br-movement-data";
import { brPositionsApi } from "@/lib/br-positions";
import { newClientId } from "@/lib/client-id";
import { getErrorMessage } from "@/lib/errors";
import { Account } from "@/types/account";
import { BrAsset } from "@/types/br-asset";
import {
  BrBalancesData,
  BrMovementData,
  BrMovementPreview,
  BrMovementType,
  BrPortfolioTitle,
  BrPosition,
} from "@/types/br-position";

interface Props {
  assets: BrAsset[];
  accounts: Account[];
  positions: BrPosition[];
  titles: BrPortfolioTitle[];
  onConfirm: (data: BrMovementData, idempotencyKey: string) => Promise<void>;
  onSaveBalances: (data: BrBalancesData) => Promise<void>;
  onCancel: () => void;
}

/** Not a movement: it writes balances, and no money or history. */
const BALANCE = "BALANCE";
type Type = BrMovementType | typeof BALANCE;

/** How long the figures rest before the server is asked what they would do. */
const PREVIEW_DELAY_MS = 400;

/** One title, one movement, and only the fields that movement has. */
export function BrMovementForm({
  assets,
  accounts,
  positions,
  titles,
  onConfirm,
  onSaveBalances,
  onCancel,
}: Props) {
  const t = useTranslations("brInvestments");
  const { formatCurrency } = useNumberFormat();
  const mainName = useMainAccountName();
  const today = useFinancialToday();
  const [assetId, setAssetId] = useState("");
  const [chosenType, setType] = useState<Type | "">("");
  const [chosenAccount, setAccountId] = useState("");
  const [date, setDate] = useState(today);
  const [values, setValues] = useState<BrMovementValues>({});
  const [isSaving, setSaving] = useState(false);
  // One key per form: a retried confirmation writes once.
  const [idempotencyKey] = useState(newClientId);
  const [answer, setAnswer] = useState<{
    key: string;
    preview?: BrMovementPreview;
    error?: string;
  } | null>(null);

  const asset = assets.find((entry) => entry.id === assetId);
  const mine = titles.filter(
    (title) => title.assetId === assetId && title.lots.some((lot) => !lot.closed),
  );
  const heldIn = mine.map((title) => title.accountId);
  const accountId =
    chosenAccount || (heldIn.length === 1 ? heldIn[0] : "");
  const open = new Set(
    mine
      .filter((title) => title.accountId === accountId)
      .flatMap((title) => title.lots.filter((lot) => !lot.closed).map((lot) => lot.id)),
  );
  const openPositions = positions.filter((position) => open.has(position.id));

  const types: Type[] = !asset
    ? []
    : mine.length === 0
      ? ["BUY"]
      : [...brMovementTypes(asset, date), BALANCE];
  const type = chosenType && types.includes(chosenType) ? chosenType : "";

  const brokerage = accounts.filter(
    (account) =>
      !account.isClosed &&
      account.accountType === "INVESTMENT" &&
      account.accountSubType !== "INVESTMENT_CASH" &&
      account.currencyCode === asset?.currencyCode,
  );
  const cashAccounts = accounts.filter(
    (account) =>
      !account.isClosed &&
      account.accountSubType !== "INVESTMENT_BROKERAGE" &&
      account.currencyCode === asset?.currencyCode,
  );
  const account = accounts.find((entry) => entry.id === accountId);
  const cashAccountId =
    values.cashAccountId ?? defaultCashAccount(account, cashAccounts);

  const data =
    asset && accountId && type && type !== BALANCE
      ? toMovementData(
          { assetId, accountId, eventType: type, tradeDate: date },
          asset,
          { ...values, cashAccountId },
          openPositions,
        )
      : null;
  const dataKey = data ? JSON.stringify(data) : "";
  const current = answer?.key === dataKey ? answer : null;

  useEffect(() => {
    if (!dataKey) return;
    let live = true;
    const timer = setTimeout(() => {
      brPositionsApi
        .previewMovement(JSON.parse(dataKey) as BrMovementData)
        .then((preview) => live && setAnswer({ key: dataKey, preview }))
        .catch(
          (error) =>
            live &&
            setAnswer({
              key: dataKey,
              error: getErrorMessage(error, t("movement.previewFailed")),
            }),
        );
    }, PREVIEW_DELAY_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [dataKey, t]);

  const reset = () => {
    setValues({});
    setAnswer(null);
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!data) return;
    setSaving(true);
    await onConfirm(data, idempotencyKey);
    setSaving(false);
  };

  const money = (value: number) => formatCurrency(value, asset?.currencyCode);
  const out = type === "BUY" || type === "FEE";

  const head = (
    <>
      <Select
        id="br-movement-title"
        label={t("movement.title")}
        value={assetId}
        onChange={(event) => {
          setAssetId(event.target.value);
          setType("");
          setAccountId("");
          reset();
        }}
        options={[
          { value: "", label: t("movement.choose") },
          ...[...assets]
            .sort((a, b) => a.name.localeCompare(b.name))
            .map((entry) => ({ value: entry.id, label: entry.name })),
        ]}
      />
      <Select
        id="br-movement-type"
        label={t("movement.type")}
        value={type}
        disabled={!asset}
        onChange={(event) => {
          setType(event.target.value as Type | "");
          reset();
        }}
        options={[
          { value: "", label: t("movement.choose") },
          ...types.map((value) => ({
            value,
            label: t(`movement.types.${value}`),
          })),
        ]}
      />
      {asset && heldIn.length === 1 ? (
        <div>
          <p className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
            {t("movement.account")}
          </p>
          <p className="text-sm text-gray-900 dark:text-gray-100 py-2">
            {account ? mainName(account.name) : "-"}
          </p>
        </div>
      ) : asset ? (
        <AccountSelect
          id="br-movement-account"
          label={t("movement.account")}
          value={accountId}
          onChange={(event) => {
            setAccountId(event.target.value);
            reset();
          }}
          options={[
            { value: "", label: t("movement.choose") },
            ...(heldIn.length > 1
              ? accounts.filter((entry) => heldIn.includes(entry.id))
              : brokerage
            ).map((entry) => accountSelectOption(entry, mainName(entry.name))),
          ]}
        />
      ) : null}
    </>
  );

  if (asset && accountId && type === BALANCE) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">{head}</div>
        <BrBalancesForm
          key={`${assetId}:${accountId}`}
          positions={openPositions}
          assets={assets}
          titles={mine.filter((title) => title.accountId === accountId)}
          onSave={onSaveBalances}
          onCancel={onCancel}
        />
      </div>
    );
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">{head}</div>
      {asset && accountId && type && type !== BALANCE && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <DateInput
            id="br-movement-date"
            label={t("movement.date")}
            value={date}
            onDateChange={setDate}
          />
          <BrMovementFields
            asset={asset}
            type={type}
            values={values}
            positions={openPositions}
            cashAccountId={cashAccountId}
            cashAccounts={cashAccounts}
            estimatedTax={
              current?.preview?.incomeTaxEstimated
                ? current.preview.incomeTax
                : undefined
            }
            onChange={(patch) =>
              setValues((previous) => ({ ...previous, ...patch }))
            }
          />
        </div>
      )}
      {current?.preview && (
        <div className="rounded-md bg-gray-50 dark:bg-gray-900 p-3 text-sm text-gray-900 dark:text-gray-100 space-y-1">
          {type !== "COME_COTAS" && (
            <p>
              {t(
                !cashAccountId
                  ? "movement.historyOnly"
                  : out
                    ? "movement.cashOut"
                    : "movement.cashIn",
                { amount: money(current.preview.cash) },
              )}
            </p>
          )}
          {current.preview.before.principal !== null &&
            current.preview.after.principal !== null && (
              <p>
                {t("movement.applied", {
                  before: money(current.preview.before.principal),
                  after: money(current.preview.after.principal),
                })}
              </p>
            )}
          {current.preview.duplicate && (
            <p role="alert" className="text-amber-700 dark:text-amber-400">
              {t("movement.duplicate")}
            </p>
          )}
        </div>
      )}
      {current?.error && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {current.error}
        </p>
      )}
      <FormActions
        onCancel={onCancel}
        submitLabel={t("movement.submit")}
        isSubmitting={isSaving}
        submitDisabled={!current?.preview}
      />
    </form>
  );
}
