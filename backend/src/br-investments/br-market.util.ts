import { ForbiddenException } from "@nestjs/common";
import { EntityManager } from "typeorm";
import { tr } from "../i18n/translate";
import { UserPreference } from "../users/entities/user-preference.entity";

/**
 * The per-user Brazil market switch. Every service method of this module calls
 * it first, inside its own transaction. Language, currency and location never
 * stand in for it.
 */
export async function assertBrazilMarketEnabled(
  manager: EntityManager,
  userId: string,
): Promise<void> {
  const preferences = await manager.getRepository(UserPreference).findOne({
    where: { userId },
    select: { userId: true, brazilMarketEnabled: true },
  });
  if (preferences?.brazilMarketEnabled !== true) {
    throw new ForbiddenException(
      tr(
        "errors.brInvestments.marketDisabled",
        "Turn on the Brazilian market in Settings to use this screen",
      ),
    );
  }
}
