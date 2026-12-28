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
import { BrPositionsService } from "./br-positions.service";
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
  constructor(private readonly positionsService: BrPositionsService) {}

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
  confirm(@Request() req, @Body() input: BrConfirmOpeningLoadDto) {
    return this.positionsService.confirm(req.user.id, input);
  }

  @Delete("opening-loads/:id")
  @ApiOperation({ summary: "Undo a whole opening load" })
  remove(@Request() req, @Param("id", ParseUUIDPipe) id: string) {
    return this.positionsService.removeLoad(req.user.id, id);
  }

  @Put("balances")
  @ApiOperation({ summary: "Record the balances shown by the institution" })
  updateBalances(@Request() req, @Body() input: BrBalancesDto) {
    return this.positionsService.updateBalances(req.user.id, input);
  }
}
