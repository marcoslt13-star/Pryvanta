import {
  Body,
  Controller,
  HttpCode,
  Post,
  Request,
  UseGuards,
} from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { Throttle } from "@nestjs/throttler";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { ReceiptReadingService } from "./receipt-reading.service";
import { LearnReceiptDto, ReadReceiptDto } from "./dto/receipt-reading.dto";

@ApiTags("AI")
@Controller("ai/receipts")
@UseGuards(AuthGuard("jwt"))
@ApiBearerAuth()
export class ReceiptReadingController {
  constructor(private readonly receipts: ReceiptReadingService) {}

  @Post("read")
  @HttpCode(200)
  @ApiOperation({ summary: "Read a photo of a receipt; writes nothing" })
  @Throttle({ default: { ttl: 60000, limit: 10 } })
  read(@Request() req: { user: { id: string } }, @Body() dto: ReadReceiptDto) {
    return this.receipts.read(req.user.id, dto.attachment);
  }

  @Post("learn")
  @HttpCode(204)
  @ApiOperation({
    summary: "Remember the card and shop name of a saved receipt transaction",
  })
  @Throttle({ default: { ttl: 60000, limit: 20 } })
  async learn(
    @Request() req: { user: { id: string } },
    @Body() dto: LearnReceiptDto,
  ): Promise<void> {
    await this.receipts.learn(req.user.id, dto);
  }
}
