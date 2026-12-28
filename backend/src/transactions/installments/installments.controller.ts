import {
  Body,
  Controller,
  Delete,
  Param,
  ParseUUIDPipe,
  HttpCode,
  HttpStatus,
  Post,
  Request,
  Res,
  UseGuards,
} from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from "@nestjs/swagger";
import { AuthGuard } from "@nestjs/passport";
import type { Response } from "express";
import { OwnerOnly } from "../../delegation/decorators/delegate-access.decorator";
import {
  CreateInstallmentsDto,
  PreviewInstallmentsDto,
} from "./dto/installments.dto";
import {
  InstallmentCreateResult,
  InstallmentPreview,
  InstallmentGroupDeleteResult,
  InstallmentsService,
} from "./installments.service";

/**
 * Credit card purchases paid in installments
 * (docs/specs/credit-card-installments.md section 8). The card is the
 * reader's own: `@OwnerOnly()` refuses an acting delegate, and a joint
 * member's card is not the user's, so the account read answers 404.
 *
 * Registered before `TransactionsController` in the module, so its literal
 * segments are never read as a transaction id.
 */
@ApiTags("Transactions")
@Controller("transactions/installments")
@UseGuards(AuthGuard("jwt"))
@OwnerOnly()
@ApiBearerAuth()
export class InstallmentsController {
  constructor(private readonly installments: InstallmentsService) {}

  @Post("preview")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Divide a credit card purchase into installments",
    description: "Read-only: the installments the create would write.",
  })
  @ApiResponse({ status: 200, description: "The installments" })
  @ApiResponse({ status: 401, description: "Unauthorized" })
  @ApiResponse({ status: 404, description: "Account not found" })
  @ApiResponse({ status: 422, description: "Refused; errorCode names why" })
  preview(
    @Request() req,
    @Body() dto: PreviewInstallmentsDto,
  ): Promise<InstallmentPreview> {
    return this.installments.preview(req.user.id, dto);
  }

  @Post()
  @ApiOperation({
    summary: "Create a credit card purchase as its installments",
  })
  @ApiResponse({ status: 201, description: "The installments, written" })
  @ApiResponse({
    status: 200,
    description: "The groupId was already written: the existing installments",
  })
  @ApiResponse({ status: 401, description: "Unauthorized" })
  @ApiResponse({ status: 404, description: "Account not found" })
  @ApiResponse({ status: 422, description: "Refused; errorCode names why" })
  async create(
    @Request() req,
    @Body() dto: CreateInstallmentsDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<InstallmentCreateResult> {
    const result = await this.installments.create(req.user.id, dto);
    if (!result.created) res.status(HttpStatus.OK);
    return result;
  }

  @Delete(":groupId")
  @ApiOperation({
    summary:
      "Delete every installment of a purchase that is not reconciled; reconciled ones are kept",
  })
  @ApiResponse({ status: 200, description: "How many were deleted and kept" })
  @ApiResponse({ status: 404, description: "Purchase not found" })
  deleteGroup(
    @Request() req,
    @Param("groupId", ParseUUIDPipe) groupId: string,
  ): Promise<InstallmentGroupDeleteResult> {
    return this.installments.deleteGroup(req.user.id, groupId);
  }
}
