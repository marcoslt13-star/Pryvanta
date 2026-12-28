import { readFileSync } from "fs";
import { join } from "path";
import {
  BR_ENABLED_PRODUCTS,
  BR_BROKER_FEE_KINDS,
  BR_COME_COTAS,
  BR_DAY_COUNTS,
  BR_FGC_COVERAGES,
  BR_FUND_CATEGORIES,
  BR_FUND_STRUCTURES,
  BR_IPCA_REFERENCES,
  BR_LIQUIDITIES,
  BR_PRINCIPAL_REPAYMENTS,
  BR_RATE_FORMS,
  BR_INDEXERS,
  BR_INTEREST_PAYMENTS,
  BR_PRODUCTS,
  BR_REMUNERATION_KINDS,
  BR_TAX_REGIMES,
  BR_TITLE_KINDS,
} from "./br-asset.constants";

const schema = readFileSync(
  join(__dirname, "..", "..", "..", "database", "schema.sql"),
  "utf8",
);

function constraintValues(name: string): string[] {
  const match = new RegExp(
    `CONSTRAINT ${name}\\s+CHECK\\s*\\(\\w+ IN \\(([^)]*)\\)`,
  ).exec(schema);
  if (!match) throw new Error(`${name} not found in database/schema.sql`);
  return [...match[1].matchAll(/'([^']+)'/g)].map((entry) => entry[1]);
}

describe("br_assets CHECK constraints", () => {
  it.each([
    ["br_assets_product_check", BR_PRODUCTS],
    ["br_assets_remuneration_kind_check", BR_REMUNERATION_KINDS],
    ["br_assets_indexer_check", BR_INDEXERS],
    ["br_assets_interest_payment_check", BR_INTEREST_PAYMENTS],
    ["br_assets_title_kind_check", BR_TITLE_KINDS],
    ["br_assets_tax_regime_check", BR_TAX_REGIMES],
    ["br_assets_broker_fee_kind_check", BR_BROKER_FEE_KINDS],
    ["br_assets_come_cotas_check", BR_COME_COTAS],
    ["br_assets_day_count_check", BR_DAY_COUNTS],
    ["br_assets_fgc_coverage_check", BR_FGC_COVERAGES],
    ["br_assets_fund_category_check", BR_FUND_CATEGORIES],
    ["br_assets_fund_structure_check", BR_FUND_STRUCTURES],
    ["br_assets_ipca_reference_check", BR_IPCA_REFERENCES],
    ["br_assets_liquidity_check", BR_LIQUIDITIES],
    ["br_assets_principal_repayment_check", BR_PRINCIPAL_REPAYMENTS],
    ["br_assets_rate_form_check", BR_RATE_FORMS],
  ])("%s lists the same values as the code", (name, values) => {
    expect(constraintValues(name)).toEqual([...values]);
  });

  it("enables only the products of the first delivery", () => {
    expect([...BR_ENABLED_PRODUCTS]).toEqual([
      "CDB",
      "LCI",
      "LCA",
      "TESOURO_DIRETO",
      "CRA",
      "FUND",
    ]);
  });
});
