import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from "class-validator";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { SanitizeHtml } from "../../../common/decorators/sanitize-html.decorator";
import { IsCalendarDate } from "../../../common/validators/is-calendar-date.validator";
import { IsMoneyAmount } from "../../../common/validators/is-money-amount.validator";
import { TRANSACTION_NOTE_MAX_LENGTH } from "../../../common/transaction-note";
import {
  TRANSACTION_AMOUNT_MAX_MAGNITUDE,
  TRANSACTION_PAYEE_NAME_MAX_LENGTH,
} from "../../dto/create-transaction.dto";
import {
  INSTALLMENT_MAX_COUNT,
  INSTALLMENT_MIN_COUNT,
} from "../installment-plan.util";

/**
 * A credit card purchase paid in installments
 * (docs/specs/credit-card-installments.md section 8). Only what a purchase
 * can carry: no currency, rate, split, transfer, status or external id; the
 * global pipe's `forbidNonWhitelisted` refuses any of them.
 */
export class PreviewInstallmentsDto {
  @ApiProperty({ description: "The credit card account" })
  @IsUUID()
  accountId: string;

  @ApiProperty({ description: "The day the purchase was made, YYYY-MM-DD" })
  @IsCalendarDate()
  purchaseDate: string;

  @ApiProperty({
    description: "The total actually paid, interest included; negative",
  })
  @IsMoneyAmount()
  @Min(-TRANSACTION_AMOUNT_MAX_MAGNITUDE)
  @Max(TRANSACTION_AMOUNT_MAX_MAGNITUDE)
  amount: number;

  @ApiProperty({
    minimum: INSTALLMENT_MIN_COUNT,
    maximum: INSTALLMENT_MAX_COUNT,
  })
  @IsInt()
  @Min(INSTALLMENT_MIN_COUNT)
  @Max(INSTALLMENT_MAX_COUNT)
  count: number;

  @ApiPropertyOptional({
    description:
      "Interval cards only: the date of the first charge, the purchase date when omitted",
  })
  @IsOptional()
  @IsCalendarDate()
  firstChargeDate?: string;
}

export class InstallmentEntryDto {
  @ApiProperty({ description: "k, 1..N" })
  @IsInt()
  @Min(1)
  @Max(INSTALLMENT_MAX_COUNT)
  number: number;

  @ApiProperty({ description: "The installment's date, YYYY-MM-DD" })
  @IsCalendarDate()
  date: string;

  @ApiProperty({ description: "Negative" })
  @IsMoneyAmount()
  @Min(-TRANSACTION_AMOUNT_MAX_MAGNITUDE)
  @Max(TRANSACTION_AMOUNT_MAX_MAGNITUDE)
  amount: number;
}

export class CreateInstallmentsDto extends PreviewInstallmentsDto {
  @ApiProperty({
    description:
      "Chosen by the client; a retry with the same id answers with the group already written",
  })
  @IsUUID()
  groupId: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  payeeId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(TRANSACTION_PAYEE_NAME_MAX_LENGTH)
  @SanitizeHtml()
  payeeName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(TRANSACTION_NOTE_MAX_LENGTH)
  @SanitizeHtml()
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  @SanitizeHtml()
  referenceNumber?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsUUID(undefined, { each: true })
  tagIds?: string[];

  @ApiProperty({
    type: [InstallmentEntryDto],
    description: "The list the person confirmed, in order, possibly edited",
  })
  @IsArray()
  @ArrayMinSize(INSTALLMENT_MIN_COUNT)
  @ArrayMaxSize(INSTALLMENT_MAX_COUNT)
  @ValidateNested({ each: true })
  @Type(() => InstallmentEntryDto)
  installments: InstallmentEntryDto[];
}
