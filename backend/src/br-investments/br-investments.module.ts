import { Module } from "@nestjs/common";
import { CurrenciesModule } from "../currencies/currencies.module";
import { BrAssetsController } from "./br-assets.controller";
import { BrAssetsService } from "./br-assets.service";
import { BrPositionsController } from "./br-positions.controller";
import { BrPositionsService } from "./br-positions.service";

@Module({
  imports: [CurrenciesModule],
  providers: [BrAssetsService, BrPositionsService],
  controllers: [BrAssetsController, BrPositionsController],
})
export class BrInvestmentsModule {}
