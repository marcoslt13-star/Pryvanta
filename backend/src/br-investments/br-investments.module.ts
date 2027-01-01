import { Module, forwardRef } from "@nestjs/common";
import { AccountsModule } from "../accounts/accounts.module";
import { CurrenciesModule } from "../currencies/currencies.module";
import { NetWorthModule } from "../net-worth/net-worth.module";
import { BrDerivedState } from "./br-derived-state";
import { BrAssetsController } from "./br-assets.controller";
import { BrAssetsService } from "./br-assets.service";
import { BrCashService } from "./br-cash.service";
import { BrPositionsController } from "./br-positions.controller";
import { BrEventsService } from "./br-events.service";
import { BrMarketRatesService } from "./br-market-rates.service";
import { ProviderHealthModule } from "../provider-health/provider-health.module";
import { BrPositionsService } from "./br-positions.service";
import { BrTreasuryPricesService } from "./br-treasury-prices.service";
import { BrTreasuryService } from "./br-treasury.service";

@Module({
  imports: [
    CurrenciesModule,
    ProviderHealthModule,
    forwardRef(() => AccountsModule),
    forwardRef(() => NetWorthModule),
  ],
  providers: [
    BrDerivedState,
    BrCashService,
    BrAssetsService,
    BrPositionsService,
    BrEventsService,
    BrMarketRatesService,
    BrTreasuryPricesService,
    BrTreasuryService,
  ],
  controllers: [BrAssetsController, BrPositionsController],
})
export class BrInvestmentsModule {}
