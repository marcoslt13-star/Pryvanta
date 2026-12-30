import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Request,
  UseGuards,
} from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { BrDerivedState } from "./br-derived-state";
import { BrEventsService } from "./br-events.service";
import { BrPositionsService } from "./br-positions.service";
import {
  BrConfirmEventDto,
  BrEventInputDto,
  BrReversalDto,
} from "./dto/br-event.dto";
import {
  BrBalancesDto,
  BrConfirmOpeningLoadDto,
  BrOpeningLoadDto,
} from "./dto/br-position.dto";

// Owner-only, like the asset register.
@ApiTags("Brazilian investments")
@ApiBearerAuth()
@UseGuards(AuthGuard("jwt"))
@Controller("br-investments")
export class BrPositionsController {
  constructor(
    private readonly positionsService: BrPositionsService,
    private readonly eventsService: BrEventsService,
    private readonly derived: BrDerivedState,
  ) {}

  /** Every account with a title, plus any the write took one away from. */
  private async refresh(userId: string, also: string[] = []): Promise<void> {
    const positions = await this.positionsService.findAll(userId);
    this.derived.changed(userId, [
      ...also,
      ...positions.map((position) => position.accountId),
    ]);
  }

  private async accountsHeld(userId: string): Promise<string[]> {
    const positions = await this.positionsService.findAll(userId);
    return positions.map((position) => position.accountId);
  }

  @Get("portfolio")
  @ApiOperation({ summary: "Titles, movements and net profit" })
  portfolio(@Request() req) {
    return this.eventsService.portfolio(req.user.id);
  }

  @Post("events/preview")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "What a movement would do, without writing it" })
  previewEvent(@Request() req, @Body() input: BrEventInputDto) {
    return this.eventsService.preview(req.user.id, input);
  }

  @Post("events")
  @ApiOperation({ summary: "Record a movement and its account entry" })
  async confirmEvent(@Request() req, @Body() input: BrConfirmEventDto) {
    const result = await this.eventsService.confirm(req.user.id, input);
    await this.refresh(
      req.user.id,
      input.cashAccountId ? [input.cashAccountId] : [],
    );
    return result;
  }

  @Post("events/:id/reversal")
  @ApiOperation({ summary: "Reverse a movement, keeping it" })
  async reverseEvent(
    @Request() req,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() input: BrReversalDto,
  ) {
    const cashAccountId = await this.eventsService.cashAccountOf(
      req.user.id,
      id,
    );
    const result = await this.eventsService.reverse(req.user.id, id, input);
    await this.refresh(req.user.id, cashAccountId ? [cashAccountId] : []);
    return result;
  }

  @Get("positions")
  @ApiOperation({ summary: "List the purchases and their latest balances" })
  findAll(@Request() req) {
    return this.positionsService.findAll(req.user.id);
  }

  @Post("opening-loads/preview")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Review an opening load without writing it" })
  preview(@Request() req, @Body() input: BrOpeningLoadDto) {
    return this.positionsService.preview(req.user.id, input);
  }

  @Post("opening-loads")
  @ApiOperation({ summary: "Register titles already held; moves no money" })
  async confirm(@Request() req, @Body() input: BrConfirmOpeningLoadDto) {
    const result = await this.positionsService.confirm(req.user.id, input);
    await this.refresh(req.user.id);
    return result;
  }

  @Put("opening-loads/:id")
  @ApiOperation({ summary: "Correct an opening load; moves no money" })
  async update(
    @Request() req,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() input: BrOpeningLoadDto,
  ) {
    const before = await this.accountsHeld(req.user.id);
    const result = await this.positionsService.updateLoad(
      req.user.id,
      id,
      input,
    );
    await this.refresh(req.user.id, before);
    return result;
  }

  @Delete("opening-loads/:id")
  @ApiOperation({ summary: "Undo a whole opening load" })
  async remove(@Request() req, @Param("id", ParseUUIDPipe) id: string) {
    const before = await this.accountsHeld(req.user.id);
    await this.positionsService.removeLoad(req.user.id, id);
    await this.refresh(req.user.id, before);
  }

  @Put("balances")
  @ApiOperation({ summary: "Record the balances shown by the institution" })
  async updateBalances(@Request() req, @Body() input: BrBalancesDto) {
    const result = await this.positionsService.updateBalances(
      req.user.id,
      input,
    );
    await this.refresh(req.user.id);
    return result;
  }
}
