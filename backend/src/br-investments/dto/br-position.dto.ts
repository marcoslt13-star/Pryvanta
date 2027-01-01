import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsNumber,
  IsOptional,
  IsUUID,
  Max,
  Min,
  ValidateNested,
  Matches,
} from "class-validator";
import { IsCalendarDate } from "../../common/validators/is-calendar-date.validator";
import { IsMoneyAmount } from "../../common/validators/is-money-amount.validator";

/** NUMERIC(24,8) holds more; this keeps every figure exact as a JS number. */
const MAX_AMOUNT = 999_999_999_999;
const MAX_ROWS = 200;

export class BrOpeningRowDto {
  @ApiPropertyOptional({ description: "On an edit, the purchase this row is" })
  @IsOptional()
  @IsUUID()
  applicationId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsCalendarDate()
  applicationDate?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsCalendarDate()
  integralisationDate?: string | null;

  @ApiPropertyOptional({ description: "Percent, as the statement shows it" })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(-100)
  @Max(10000)
  contractedRate?: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsMoneyAmount()
  @Min(0.01)
  @Max(MAX_AMOUNT)
  amount?: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsMoneyAmount()
  @Min(0.00000001)
  @Max(MAX_AMOUNT)
  quantity?: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsMoneyAmount()
  @Min(0)
  @Max(MAX_AMOUNT)
  purchaseCosts?: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsMoneyAmount()
  @Min(0)
  @Max(MAX_AMOUNT)
  grossBalance?: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsMoneyAmount()
  @Min(0)
  @Max(MAX_AMOUNT)
  netBalance?: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsMoneyAmount()
  @Min(0)
  @Max(MAX_AMOUNT)
  incomeTax?: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsMoneyAmount()
  @Min(0)
  @Max(MAX_AMOUNT)
  iof?: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsMoneyAmount()
  @Min(0)
  @Max(MAX_AMOUNT)
  custodyFee?: number | null;
}

export class BrOpeningLoadDto {
  @ApiPropertyOptional({
    description: "The load being edited, left out of the duplicate warning",
  })
  @IsOptional()
  @IsUUID()
  replacesLoadId?: string;

  @ApiProperty()
  @IsUUID()
  assetId: string;

  @ApiProperty()
  @IsUUID()
  accountId: string;

  @ApiProperty()
  @IsCalendarDate()
  referenceDate: string;

  @ApiProperty()
  @IsBoolean()
  isAggregate: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsMoneyAmount()
  @Min(0)
  @Max(MAX_AMOUNT)
  interestReceived?: number | null;

  @ApiProperty({ type: [BrOpeningRowDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_ROWS)
  @ValidateNested({ each: true })
  @Type(() => BrOpeningRowDto)
  rows: BrOpeningRowDto[];
}

export class BrConfirmOpeningLoadDto extends BrOpeningLoadDto {
  @ApiProperty({ description: "Repeating a confirmation writes once" })
  @IsUUID()
  idempotencyKey: string;
}

export class BrBalanceRowDto {
  @ApiProperty()
  @IsUUID()
  applicationId: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsMoneyAmount()
  @Min(0)
  @Max(MAX_AMOUNT)
  grossBalance?: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsMoneyAmount()
  @Min(0)
  @Max(MAX_AMOUNT)
  netBalance?: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsMoneyAmount()
  @Min(0)
  @Max(MAX_AMOUNT)
  incomeTax?: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsMoneyAmount()
  @Min(0)
  @Max(MAX_AMOUNT)
  iof?: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsMoneyAmount()
  @Min(0)
  @Max(MAX_AMOUNT)
  custodyFee?: number | null;
}

/** A fund informed by its quota value alone. */
export class BrQuotaValueDto {
  @ApiProperty()
  @IsUUID()
  assetId: string;

  @ApiProperty()
  @IsUUID()
  accountId: string;

  @ApiProperty()
  @IsMoneyAmount()
  @Min(0.00000001)
  @Max(MAX_AMOUNT)
  quotaValue: number;

  @ApiPropertyOptional({ description: "As the statement shows it" })
  @IsOptional()
  @IsMoneyAmount()
  @Min(0)
  @Max(MAX_AMOUNT)
  grossBalance?: number | null;

  @ApiPropertyOptional({ description: "As the statement shows it" })
  @IsOptional()
  @IsMoneyAmount()
  @Min(0)
  @Max(MAX_AMOUNT)
  netBalance?: number | null;
}

/** The balance of a fund on one date, to be removed. */
export class BrBalanceKeyDto {
  @ApiProperty()
  @IsUUID()
  assetId: string;

  @ApiProperty()
  @IsUUID()
  accountId: string;

  @ApiProperty()
  @IsCalendarDate()
  valuationDate: string;
}

export class BrBalancesDto {
  @ApiProperty()
  @IsCalendarDate()
  valuationDate: string;

  @ApiProperty({ type: [BrBalanceRowDto] })
  @IsArray()
  @ArrayMaxSize(MAX_ROWS)
  @ValidateNested({ each: true })
  @Type(() => BrBalanceRowDto)
  rows: BrBalanceRowDto[];

  @ApiPropertyOptional({ type: [BrQuotaValueDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_ROWS)
  @ValidateNested({ each: true })
  @Type(() => BrQuotaValueDto)
  funds?: BrQuotaValueDto[];
}

export class BrTreasuryApplyDto {
  @ApiProperty({ description: "The price date the preview showed" })
  @IsCalendarDate()
  priceDate: string;
}

/** The month of the dashboard's income widget and the index rates expected. */
export class BrMonthlyIncomeDto {
  @ApiProperty({ example: "2026-12" })
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/)
  month: string;

  @ApiPropertyOptional({ description: "Expected yearly CDI, in percent" })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(1000)
  cdi?: number;

  @ApiPropertyOptional({ description: "Expected yearly IPCA, in percent" })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(1000)
  ipca?: number;

  @ApiPropertyOptional({ description: "Expected yearly Selic, in percent" })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(1000)
  selic?: number;
}
