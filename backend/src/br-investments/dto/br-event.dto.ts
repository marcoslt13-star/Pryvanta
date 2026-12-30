import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import {
  IsBoolean,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from "class-validator";
import { SanitizeHtml } from "../../common/decorators/sanitize-html.decorator";
import { IsCalendarDate } from "../../common/validators/is-calendar-date.validator";
import { IsMoneyAmount } from "../../common/validators/is-money-amount.validator";
import type { BrMovementType } from "../br-event.rules";
import { BR_EVENT_TYPES } from "../entities/br-event.entity";

const MAX_AMOUNT = 999_999_999_999;

function Amount(): PropertyDecorator {
  return (target, key) => {
    ApiPropertyOptional()(target, key as string);
    IsOptional()(target, key as string);
    IsMoneyAmount()(target, key as string);
    Min(0)(target, key as string);
    Max(MAX_AMOUNT)(target, key as string);
  };
}

export class BrEventInputDto {
  @ApiProperty()
  @IsUUID()
  assetId: string;

  @ApiProperty()
  @IsUUID()
  accountId: string;

  @ApiProperty()
  @IsIn(BR_EVENT_TYPES.filter((type) => type !== "REVERSAL"))
  eventType: BrMovementType;

  @ApiProperty()
  @IsCalendarDate()
  tradeDate: string;

  @Amount()
  gross?: number | null;

  @Amount()
  incomeTax?: number | null;

  @Amount()
  iof?: number | null;

  @Amount()
  fees?: number | null;

  /** Amount applied returned by an amortisation. */
  @Amount()
  principal?: number | null;

  @Amount()
  quantity?: number | null;

  @Amount()
  balanceLeft?: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  redeemedAll?: boolean;

  /** The purchase a redemption comes from. */
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  applicationId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsCalendarDate()
  integralisationDate?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  @SanitizeHtml()
  note?: string | null;

  @ApiPropertyOptional({
    description: "Account the money moves in; absent records history only",
  })
  @IsOptional()
  @IsUUID()
  cashAccountId?: string | null;

  /** A fund's quota value on the day. */
  @Amount()
  quotaValue?: number | null;

  /** Gross balance after the movement, when the statement shows it. */
  @Amount()
  balanceGross?: number | null;

  @Amount()
  balanceNet?: number | null;

  @ApiPropertyOptional({ description: "Percent contracted on a purchase" })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(-100)
  @Max(10000)
  contractedRate?: number | null;
}

export class BrConfirmEventDto extends BrEventInputDto {
  @ApiProperty({ description: "Repeating a confirmation writes once" })
  @IsUUID()
  idempotencyKey: string;
}

export class BrReversalDto {
  @ApiProperty()
  @IsString()
  @MaxLength(500)
  @SanitizeHtml()
  reason: string;

  @ApiProperty()
  @IsUUID()
  idempotencyKey: string;
}
