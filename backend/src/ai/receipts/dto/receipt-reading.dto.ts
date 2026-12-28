import { Type } from "class-transformer";
import {
  IsDefined,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  ValidateNested,
} from "class-validator";
import { AttachmentDto } from "../../query/dto/ai-query.dto";

export class ReadReceiptDto {
  @IsDefined()
  @ValidateNested()
  @Type(() => AttachmentDto)
  attachment: AttachmentDto;
}

export class LearnReceiptDto {
  @IsUUID()
  transactionId: string;

  @IsOptional()
  @Matches(/^\d{4}$/)
  cardLast4?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  merchantName?: string;
}
