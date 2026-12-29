import { Inject, Injectable, forwardRef } from "@nestjs/common";
import { NetWorthService } from "../net-worth/net-worth.service";
import { invalidatePortfolioSummary } from "../securities/portfolio-summary-memo";

/** What a committed Brazilian write makes stale. Call after the commit. */
@Injectable()
export class BrDerivedState {
  constructor(
    @Inject(forwardRef(() => NetWorthService))
    private readonly netWorth: NetWorthService,
  ) {}

  changed(userId: string, accountIds: Iterable<string>): void {
    invalidatePortfolioSummary(userId);
    for (const accountId of new Set(accountIds)) {
      this.netWorth.triggerDebouncedRecalc(accountId, userId);
    }
  }
}
