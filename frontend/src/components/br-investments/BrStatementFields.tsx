"use client";

import { useTranslations } from "next-intl";
import { CurrencyInput } from "@/components/ui/CurrencyInput";
import {
  BrStatementLayout,
  BrStatementValues,
  derivedBalance,
} from "@/lib/br-statement";

interface Props {
  layout: BrStatementLayout;
  values: BrStatementValues;
  decimals: number;
  id: (name: string) => string;
  onChange: (patch: BrStatementValues) => void;
}

/** The balances and charges of one statement line, in the order it shows them. */
export function BrStatementFields({
  layout,
  values,
  decimals,
  id,
  onChange,
}: Props) {
  const t = useTranslations("brInvestments");
  const labels = {
    grossBalance: t("positions.gross"),
    netBalance: t("positions.net"),
    incomeTax: t("discount.incomeTax"),
    iof: t("discount.iof"),
    custodyFee: t("discount.custodyFee"),
  };
  const derived = derivedBalance(layout, values, decimals);
  const [first, last] =
    layout.derived === "grossBalance"
      ? (["netBalance", "grossBalance"] as const)
      : (["grossBalance", "netBalance"] as const);
  return (
    <>
      {[first, ...layout.charges, last].map((name) => {
        const isDerived = name === layout.derived && derived !== undefined;
        return (
          <CurrencyInput
            key={name}
            id={id(name)}
            label={labels[name]}
            decimalPlaces={decimals}
            allowNegative={false}
            readOnly={isDerived}
            value={isDerived ? derived : (values[name] ?? undefined)}
            onChange={(value) => {
              if (!isDerived) onChange({ [name]: value });
            }}
          />
        );
      })}
    </>
  );
}
