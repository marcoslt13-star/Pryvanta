import { Module } from "@nestjs/common";
import { CurrenciesModule } from "../currencies/currencies.module";
import { BrAssetsController } from "./br-assets.controller";
import { BrAssetsService } from "./br-assets.service";

@Module({
  imports: [CurrenciesModule],
  providers: [BrAssetsService],
  controllers: [BrAssetsController],
})
export class BrInvestmentsModule {}
