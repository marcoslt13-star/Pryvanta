import { BadRequestException } from "@nestjs/common";
import { tr } from "../i18n/translate";
import {
  BR_RATE_TERMS,
  BR_TITLE_TERMS,
  BR_TREASURY_ISSUER,
  BrRateForm,
} from "./br-asset.constants";
import {
  BrAssetInput,
  BrBankAssetDto,
  BrCraAssetDto,
  BrFundAssetDto,
  BrTreasuryAssetDto,
} from "./dto/br-asset.dto";
import { BrAsset } from "./entities/br-asset.entity";

export type BrAssetColumns = Omit<
  BrAsset,
  "id" | "userId" | "createdAt" | "updatedAt"
>;

/** Every column a product may leave empty: a change of product leaves none behind. */
function emptyProductColumns() {
  return {
    issuerName: null,
    issuerRegistryNumber: null,
    code: null,
    isin: null,
    rateForm: null,
    contractedRate: null,
    remunerationKind: null,
    indexer: null,
    titleKind: null,
    conversionDate: null,
    issueDate: null,
    maturityDate: null,
    interestPayment: null,
    firstInterestDate: null,
    liquidity: null,
    graceEndDate: null,
    dayCount: null,
    ipcaReference: null,
    fgcCoverage: null,
    guarantee: null,
    nominalValue: null,
    brokerFeeKind: null,
    brokerFeeValue: null,
    debtorName: null,
    issueNumber: null,
    series: null,
    principalRepayment: null,
    paymentSchedule: null,
    trustee: null,
    fundRegistryNumber: null,
    fundCategory: null,
    fundStructure: null,
    fundClass: null,
    taxRegime: null,
    comeCotas: null,
    quotationDays: null,
    settlementDays: null,
    administrator: null,
    manager: null,
    anbimaCode: null,
    benchmark: null,
    riskRating: null,
    adminFeePercent: null,
    performanceFee: null,
    startDate: null,
  } satisfies Partial<BrAssetColumns>;
}

type Day = string | null | undefined;

/** Refuses `later` before `earlier`, or on it when `sameDay` is not allowed. */
function assertOrder(earlier: Day, later: Day, sameDay: boolean): void {
  if (earlier && later && (sameDay ? later < earlier : later <= earlier)) {
    throw new BadRequestException(
      tr("errors.brInvestments.dateOrder", "The dates are out of order"),
    );
  }
}

function assertContractDates(dto: BrBankAssetDto | BrCraAssetDto): void {
  assertOrder(dto.issueDate, dto.maturityDate, false);
  assertOrder(dto.issueDate, dto.firstInterestDate, false);
  assertOrder(dto.firstInterestDate, dto.maturityDate, true);
}

function rateColumns(rateForm: BrRateForm, contractedRate: number) {
  return { rateForm, contractedRate, ...BR_RATE_TERMS[rateForm] };
}

/** The product's own columns: its validated fields, plus what follows from them. */
function productColumns(input: BrAssetInput): Partial<BrAssetColumns> {
  switch (input.product) {
    case "CDB":
    case "LCI":
    case "LCA": {
      const bank = input as BrBankAssetDto;
      assertContractDates(bank);
      assertOrder(bank.graceEndDate, bank.maturityDate, true);
      return { ...bank, ...rateColumns(bank.rateForm, bank.contractedRate) };
    }
    case "TESOURO_DIRETO": {
      const treasury = input as BrTreasuryAssetDto;
      assertOrder(treasury.conversionDate, treasury.maturityDate, false);
      assertOrder(treasury.issueDate, treasury.maturityDate, false);
      const terms = BR_TITLE_TERMS[treasury.titleKind];
      return {
        ...treasury,
        ...rateColumns(terms.rateForm, treasury.contractedRate),
        interestPayment: terms.interestPayment,
        issuerName: BR_TREASURY_ISSUER,
      };
    }
    case "CRA": {
      const cra = input as BrCraAssetDto;
      assertContractDates(cra);
      return { ...cra, ...rateColumns(cra.rateForm, cra.contractedRate) };
    }
    case "FUND":
      return { ...(input as BrFundAssetDto) };
  }
}

/**
 * The whole row a validated input describes. The input is whitelisted by its
 * schema, so spreading it carries only that product's fields.
 */
export function toBrAssetColumns(input: BrAssetInput): BrAssetColumns {
  const given = Object.fromEntries(
    Object.entries(productColumns(input)).filter(
      ([, value]) => value !== undefined,
    ),
  );
  return {
    ...emptyProductColumns(),
    distributor: null,
    referenceDocument: null,
    note: null,
    ...given,
  } as BrAssetColumns;
}
