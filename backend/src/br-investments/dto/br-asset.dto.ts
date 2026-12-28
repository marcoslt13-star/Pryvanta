import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Transform } from "class-transformer";
import {
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateBy,
  ValidateIf,
} from "class-validator";
import { SanitizeHtml } from "../../common/decorators/sanitize-html.decorator";
import { IsCalendarDate } from "../../common/validators/is-calendar-date.validator";
import { IsCurrencyCode } from "../../common/validators/is-currency-code.validator";
import { IsMoneyAmount } from "../../common/validators/is-money-amount.validator";
import {
  BR_BROKER_FEE_KINDS,
  BR_COME_COTAS,
  BR_CONTRACT_RATE_FORMS,
  BR_CONVERSION_TITLE_KINDS,
  BR_DAY_COUNTS,
  BR_FGC_COVERAGES,
  BR_FUND_CATEGORIES,
  BR_FUND_STRUCTURES,
  BR_INTEREST_PAYMENTS,
  BR_IPCA_REFERENCES,
  BR_LIQUIDITIES,
  BR_PRINCIPAL_REPAYMENTS,
  BR_TAX_REGIMES,
  BR_TITLE_KINDS,
  BrBrokerFeeKind,
  BrComeCotas,
  BrDayCount,
  BrEnabledProduct,
  BrFgcCoverage,
  BrFundCategory,
  BrFundStructure,
  BrInterestPayment,
  BrIpcaReference,
  BrLiquidity,
  BrPrincipalRepayment,
  BrRateForm,
  BrTaxRegime,
  BrTitleKind,
} from "../br-asset.constants";
import { isValidCnpj, normalizeCnpj } from "../cnpj.util";

/** Trim and strip angle brackets; a blank optional text is no text. */
function CleanText(): PropertyDecorator {
  return Transform(({ obj, key }) => {
    const raw: unknown = obj[key];
    if (typeof raw !== "string") return raw;
    const cleaned = raw.replace(/[<>]/g, "").trim();
    return cleaned === "" ? null : cleaned;
  });
}

/** A CNPJ is stored without punctuation and must carry correct check digits. */
function IsCnpj(): PropertyDecorator {
  return (target, propertyKey) => {
    Transform(({ obj, key }) => {
      const raw: unknown = obj[key];
      if (typeof raw !== "string") return raw;
      const normalized = normalizeCnpj(raw);
      return normalized === "" ? null : normalized;
    })(target, propertyKey);
    ValidateBy({
      name: "isCnpj",
      validator: {
        validate: (value: unknown): boolean =>
          typeof value === "string" && isValidCnpj(value),
        defaultMessage: (args) => `${args?.property} is not a valid CNPJ`,
      },
    })(target, propertyKey as string);
  };
}

const MAX_DAYS = 36500;
const MAX_AMOUNT = 999999999999;
const MAX_RATE = 10000;

/** An optional free-text field of at most `max` characters. */
function OptionalText(max: number): PropertyDecorator {
  return (target, key) => {
    ApiPropertyOptional()(target, key as string);
    IsOptional()(target, key as string);
    IsString()(target, key as string);
    MaxLength(max)(target, key as string);
    CleanText()(target, key);
  };
}

function RequiredText(max: number): PropertyDecorator {
  return (target, key) => {
    ApiProperty()(target, key as string);
    IsString()(target, key as string);
    IsNotEmpty()(target, key as string);
    MaxLength(max)(target, key as string);
    CleanText()(target, key);
  };
}

/** `null` means "to confirm"; it is never replaced by a default. */
function OptionalChoice(values: readonly string[]): PropertyDecorator {
  return (target, key) => {
    ApiPropertyOptional({ enum: values })(target, key as string);
    IsOptional()(target, key as string);
    IsIn([...values])(target, key as string);
  };
}

function RequiredChoice(values: readonly string[]): PropertyDecorator {
  return (target, key) => {
    ApiProperty({ enum: values })(target, key as string);
    IsIn([...values])(target, key as string);
  };
}

/** A contracted percentage, four places; a Selic spread may be negative. */
function Rate(min: number): PropertyDecorator {
  return (target, key) => {
    IsNumber({ maxDecimalPlaces: 4 })(target, key as string);
    Min(min)(target, key as string);
    Max(MAX_RATE)(target, key as string);
  };
}

/**
 * Required while `applies`, and refused otherwise, so that a stored row never
 * carries a value its own choices contradict.
 */
function OnlyWhen<T>(
  applies: (dto: T) => boolean,
  requiredWhenItDoes = true,
): PropertyDecorator {
  return (target, key) => {
    ValidateIf((dto: T, value) =>
      value === undefined || value === null
        ? requiredWhenItDoes && applies(dto)
        : true,
    )(target, key as string);
    ValidateBy({
      name: "onlyWhen",
      validator: {
        validate: (_value: unknown, args): boolean =>
          applies(args?.object as T),
        defaultMessage: (args) => `${args?.property} does not apply here`,
      },
    })(target, key as string);
  };
}

const periodic = (payment: BrInterestPayment): boolean =>
  payment !== "AT_MATURITY";

/** The fields every product has. */
export abstract class BrAssetBaseDto {
  @ApiProperty()
  @IsString()
  product: BrEnabledProduct;

  @RequiredText(255)
  name: string;

  @ApiProperty({ example: "BRL" })
  @IsCurrencyCode()
  currencyCode: string;

  @OptionalText(255)
  distributor?: string | null;

  @OptionalText(255)
  referenceDocument?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  @SanitizeHtml()
  note?: string | null;
}

/** CDB, LCI and LCA. */
export class BrBankAssetDto extends BrAssetBaseDto {
  @RequiredText(255)
  issuerName: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsCnpj()
  issuerRegistryNumber?: string | null;

  @OptionalText(40)
  code?: string | null;

  // Required for LCI and LCA, whose exemption depends on it.
  @ApiPropertyOptional()
  @ValidateIf(
    (o: BrBankAssetDto, value) =>
      o.product !== "CDB" || (value !== undefined && value !== null),
  )
  @IsCalendarDate()
  issueDate?: string | null;

  @ApiProperty()
  @IsCalendarDate()
  maturityDate: string;

  @RequiredChoice(BR_CONTRACT_RATE_FORMS)
  rateForm: BrRateForm;

  @ApiProperty()
  @Rate(0)
  contractedRate: number;

  @RequiredChoice(BR_INTEREST_PAYMENTS)
  interestPayment: BrInterestPayment;

  @ApiPropertyOptional()
  @OnlyWhen<BrBankAssetDto>((o) => periodic(o.interestPayment))
  @IsCalendarDate()
  firstInterestDate?: string | null;

  @RequiredChoice(BR_LIQUIDITIES)
  liquidity: BrLiquidity;

  @ApiPropertyOptional()
  @OnlyWhen<BrBankAssetDto>((o) => o.liquidity === "AFTER_GRACE")
  @IsCalendarDate()
  graceEndDate?: string | null;

  @OptionalChoice(BR_DAY_COUNTS)
  dayCount?: BrDayCount | null;

  @ApiPropertyOptional({ enum: BR_IPCA_REFERENCES })
  @OnlyWhen<BrBankAssetDto>((o) => o.rateForm === "IPCA_PLUS", false)
  @IsIn([...BR_IPCA_REFERENCES])
  ipcaReference?: BrIpcaReference | null;

  @OptionalChoice(BR_FGC_COVERAGES)
  fgcCoverage?: BrFgcCoverage | null;

  @OptionalText(255)
  guarantee?: string | null;
}

/** Tesouro Direto. Rate form, indexer and coupon follow from the title kind. */
export class BrTreasuryAssetDto extends BrAssetBaseDto {
  @RequiredChoice(BR_TITLE_KINDS)
  titleKind: BrTitleKind;

  @ApiProperty()
  @IsCalendarDate()
  maturityDate: string;

  @ApiPropertyOptional()
  @OnlyWhen<BrTreasuryAssetDto>((o) =>
    BR_CONVERSION_TITLE_KINDS.includes(o.titleKind),
  )
  @IsCalendarDate()
  conversionDate?: string | null;

  @ApiProperty()
  @Rate(-MAX_RATE)
  contractedRate: number;

  @OptionalChoice(BR_BROKER_FEE_KINDS)
  brokerFeeKind?: BrBrokerFeeKind | null;

  @ApiPropertyOptional()
  @OnlyWhen<BrTreasuryAssetDto>(
    (o) => !!o.brokerFeeKind && o.brokerFeeKind !== "NONE",
  )
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0)
  @Max(MAX_AMOUNT)
  brokerFeeValue?: number | null;

  @OptionalText(12)
  isin?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsCalendarDate()
  issueDate?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsMoneyAmount()
  @Min(0.00000001)
  @Max(MAX_AMOUNT)
  nominalValue?: number | null;
}

/** CRA. */
export class BrCraAssetDto extends BrAssetBaseDto {
  @RequiredText(255)
  issuerName: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsCnpj()
  issuerRegistryNumber?: string | null;

  @OptionalText(255)
  debtorName?: string | null;

  @OptionalText(40)
  issueNumber?: string | null;

  @OptionalText(40)
  series?: string | null;

  @ApiProperty()
  @IsCalendarDate()
  issueDate: string;

  @ApiProperty()
  @IsCalendarDate()
  maturityDate: string;

  @RequiredChoice(BR_CONTRACT_RATE_FORMS)
  rateForm: BrRateForm;

  @ApiProperty()
  @Rate(0)
  contractedRate: number;

  @RequiredChoice(BR_INTEREST_PAYMENTS)
  interestPayment: BrInterestPayment;

  @ApiPropertyOptional()
  @OnlyWhen<BrCraAssetDto>((o) => periodic(o.interestPayment))
  @IsCalendarDate()
  firstInterestDate?: string | null;

  @OptionalChoice(BR_PRINCIPAL_REPAYMENTS)
  principalRepayment?: BrPrincipalRepayment | null;

  @ApiPropertyOptional()
  @OnlyWhen<BrCraAssetDto>((o) => o.principalRepayment === "INSTALLMENTS")
  @IsString()
  @MaxLength(1000)
  @CleanText()
  paymentSchedule?: string | null;

  @OptionalText(40)
  code?: string | null;

  @OptionalText(12)
  isin?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsMoneyAmount()
  @Min(0.00000001)
  @Max(MAX_AMOUNT)
  nominalValue?: number | null;

  @OptionalChoice(BR_DAY_COUNTS)
  dayCount?: BrDayCount | null;

  @ApiPropertyOptional({ enum: BR_IPCA_REFERENCES })
  @OnlyWhen<BrCraAssetDto>((o) => o.rateForm === "IPCA_PLUS", false)
  @IsIn([...BR_IPCA_REFERENCES])
  ipcaReference?: BrIpcaReference | null;

  @OptionalText(255)
  guarantee?: string | null;

  @OptionalText(255)
  trustee?: string | null;
}

/** Investment funds. */
export class BrFundAssetDto extends BrAssetBaseDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsCnpj()
  fundRegistryNumber?: string | null;

  @RequiredChoice(BR_FUND_CATEGORIES)
  fundCategory: BrFundCategory;

  @RequiredChoice(BR_FUND_STRUCTURES)
  fundStructure: BrFundStructure;

  @ApiPropertyOptional()
  @OnlyWhen<BrFundAssetDto>((o) => o.fundStructure !== "NONE")
  @IsString()
  @MaxLength(100)
  @CleanText()
  fundClass?: string | null;

  @OptionalChoice(BR_TAX_REGIMES)
  taxRegime?: BrTaxRegime | null;

  @OptionalChoice(BR_COME_COTAS)
  comeCotas?: BrComeCotas | null;

  @ApiProperty()
  @IsInt()
  @Min(0)
  @Max(MAX_DAYS)
  quotationDays: number;

  @ApiProperty()
  @IsInt()
  @Min(0)
  @Max(MAX_DAYS)
  settlementDays: number;

  @OptionalText(255)
  administrator?: string | null;

  @OptionalText(255)
  manager?: string | null;

  @OptionalText(20)
  anbimaCode?: string | null;

  @OptionalText(60)
  benchmark?: string | null;

  @OptionalText(40)
  riskRating?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @Rate(0)
  adminFeePercent?: number | null;

  @OptionalText(255)
  performanceFee?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsCalendarDate()
  startDate?: string | null;
}

export type BrAssetInput =
  BrBankAssetDto | BrTreasuryAssetDto | BrCraAssetDto | BrFundAssetDto;
