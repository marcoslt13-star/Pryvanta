import { Module, forwardRef } from "@nestjs/common";
import { CurrenciesModule } from "../currencies/currencies.module";
import { NetWorthModule } from "../net-worth/net-worth.module";
import { BrDerivedState } from "./br-derived-state";
import { BrAssetsController } from "./br-assets.controller";
import { BrAssetsService } from "./br-assets.service";
import { BrPositionsController } from "./br-positions.controller";
import { BrEventsService } from "./br-events.service";
import { BrPositionsService } from "./br-positions.service";

@Module({
  imports: [CurrenciesModule, forwardRef(() => NetWorthModule)],
  providers: [
    BrDerivedState,
    BrAssetsService,
    BrPositionsService,
    BrEventsService,
  ],
  controllers: [BrAssetsController, BrPositionsController],
})
export class BrInvestmentsModule {}
