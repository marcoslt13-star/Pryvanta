import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Request,
  UseGuards,
} from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { BrAssetInputPipe } from "./br-asset-input.pipe";
import { BrAssetsService } from "./br-assets.service";
import type { BrAssetInput } from "./dto/br-asset.dto";

// Owner-only: no route carries @AllowDelegate, because an asset belongs to no
// account a delegation could grant.
@ApiTags("Brazilian investments")
@ApiBearerAuth()
@UseGuards(AuthGuard("jwt"))
@Controller("br-investments/assets")
export class BrAssetsController {
  constructor(private readonly assetsService: BrAssetsService) {}

  @Get()
  @ApiOperation({ summary: "List the registered Brazilian assets" })
  findAll(@Request() req) {
    return this.assetsService.findAll(req.user.id);
  }

  @Get(":id")
  @ApiOperation({ summary: "Get a registered Brazilian asset" })
  findOne(@Request() req, @Param("id", ParseUUIDPipe) id: string) {
    return this.assetsService.findOne(req.user.id, id);
  }

  @Post()
  @ApiOperation({ summary: "Register a Brazilian asset" })
  create(@Request() req, @Body(BrAssetInputPipe) input: BrAssetInput) {
    return this.assetsService.create(req.user.id, input);
  }

  @Put(":id")
  @ApiOperation({ summary: "Replace a registered Brazilian asset" })
  update(
    @Request() req,
    @Param("id", ParseUUIDPipe) id: string,
    @Body(BrAssetInputPipe) input: BrAssetInput,
  ) {
    return this.assetsService.update(req.user.id, id, input);
  }

  @Delete(":id")
  @ApiOperation({ summary: "Delete a registered Brazilian asset" })
  remove(@Request() req, @Param("id", ParseUUIDPipe) id: string) {
    return this.assetsService.remove(req.user.id, id);
  }
}
