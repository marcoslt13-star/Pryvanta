import { BadRequestException } from "@nestjs/common";
import { toBrAssetColumns } from "./br-asset-row";
import { BrAssetInputPipe } from "./br-asset-input.pipe";

const pipe = new BrAssetInputPipe();
const run = (body: unknown) => pipe.transform(body, { type: "body" });

const common = { name: "Title", currencyCode: "BRL" };
const cdb = {
  ...common,
  product: "CDB",
  issuerName: "Banco X",
  rateForm: "CDI_PERCENT",
  contractedRate: 110,
  maturityDate: "2028-01-10",
  interestPayment: "AT_MATURITY",
  liquidity: "DAILY",
};
const treasury = {
  ...common,
  product: "TESOURO_DIRETO",
  titleKind: "IPCA_JUROS",
  contractedRate: 7.37,
  maturityDate: "2035-05-15",
};
const cra = {
  ...common,
  product: "CRA",
  issuerName: "Securitiser",
  issueNumber: "1",
  series: "1",
  issueDate: "2026-01-05",
  maturityDate: "2031-01-05",
  rateForm: "IPCA_PLUS",
  contractedRate: 7,
  interestPayment: "SEMIANNUAL",
  firstInterestDate: "2026-07-05",
};
const fund = {
  ...common,
  product: "FUND",
  fundRegistryNumber: "11.222.333/0001-81",
  fundCategory: "FIXED_INCOME",
  fundStructure: "NONE",
  quotationDays: 0,
  settlementDays: 1,
};

describe("one schema per product", () => {
  it.each([cdb, treasury, cra, fund])("accepts $product", async (body) => {
    await expect(run(body)).resolves.toMatchObject({ product: body.product });
  });

  it.each([undefined, "STOCK", "DEBENTURE", "toString"])(
    "refuses the product %s",
    async (product) => {
      await expect(run({ ...cdb, product })).rejects.toThrow(
        BadRequestException,
      );
    },
  );

  it.each([
    ["a field of another product", { ...cdb, series: "1" }],
    ["an application field", { ...cdb, amount: 1000 }],
    ["a missing rate", { ...cdb, contractedRate: undefined }],
    ["a negative rate", { ...cdb, contractedRate: -1 }],
    ["a Selic form on a CDB", { ...cdb, rateForm: "SELIC_PLUS" }],
    ["an LCA without issue date", { ...cdb, product: "LCA" }],
    [
      "periodic interest without first date",
      { ...cdb, interestPayment: "MONTHLY" },
    ],
    [
      "a first date without periodic interest",
      { ...cdb, firstInterestDate: "2027-01-01" },
    ],
    [
      "a grace date without a grace period",
      { ...cdb, graceEndDate: "2027-01-01" },
    ],
    [
      "an IPCA month on a CDI paper",
      { ...cdb, ipcaReference: "PREVIOUS_MONTH" },
    ],
    ["an impossible date", { ...cdb, maturityDate: "2028-02-30" }],
    ["a missing issuer", { ...cdb, issuerName: "" }],
    ["a wrong registry number", { ...cdb, issuerRegistryNumber: "123" }],
    [
      "RendA+ without conversion date",
      { ...treasury, titleKind: "RENDA_MAIS" },
    ],
    ["conversion date on IPCA", { ...treasury, conversionDate: "2030-01-01" }],
    ["an issuer on Tesouro", { ...treasury, issuerName: "Banco X" }],
    ["a broker fee without value", { ...treasury, brokerFeeKind: "FIXED" }],
    [
      "a value for no broker fee",
      { ...treasury, brokerFeeKind: "NONE", brokerFeeValue: 1 },
    ],
    [
      "instalments without their dates",
      { ...cra, principalRepayment: "INSTALLMENTS" },
    ],
    ["a class without its name", { ...fund, fundStructure: "CLASS" }],
    ["a fund with a wrong registry", { ...fund, fundRegistryNumber: "123" }],
  ])("refuses %s", async (_label, body) => {
    await expect(run(body)).rejects.toThrow(BadRequestException);
  });
});

describe("the stored row", () => {
  it("derives the terms and the issuer of a Tesouro title", async () => {
    expect(toBrAssetColumns(await run(treasury))).toMatchObject({
      rateForm: "IPCA_PLUS",
      indexer: "IPCA",
      remunerationKind: "HYBRID",
      interestPayment: "SEMIANNUAL",
      issuerName: "Tesouro Nacional",
      series: null,
    });
  });

  it("derives indexer and remuneration from the rate form", async () => {
    expect(toBrAssetColumns(await run(cdb))).toMatchObject({
      indexer: "CDI",
      remunerationKind: "FLOATING",
      contractedRate: 110,
      dayCount: null,
    });
  });

  it("leaves what was not confirmed empty", async () => {
    expect(toBrAssetColumns(await run(fund))).toMatchObject({
      taxRegime: null,
      comeCotas: null,
      issuerName: null,
      fundRegistryNumber: "11222333000181",
    });
  });

  it.each([
    [
      "a maturity before the issue date",
      { ...cra, maturityDate: "2025-01-01" },
    ],
    [
      "a first interest after maturity",
      { ...cra, firstInterestDate: "2032-01-01" },
    ],
    [
      "a grace ending after maturity",
      { ...cdb, liquidity: "AFTER_GRACE", graceEndDate: "2029-01-01" },
    ],
  ])("refuses %s", async (_label, body) => {
    const input = await run(body);
    expect(() => toBrAssetColumns(input)).toThrow(BadRequestException);
  });

  it.each([
    [
      "CRA without issue number or series",
      { ...cra, issueNumber: null, series: null },
    ],
    ["a fund without registry", { ...fund, fundRegistryNumber: null }],
  ])("takes %s", async (_label, body) => {
    await expect(run(body)).resolves.toBeDefined();
  });
});
