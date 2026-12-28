import { QueryFailedError } from "typeorm";
import { tr } from "../../i18n/translate";

/**
 * The database trigger behind INV-BR-004, told as a sentence, for the
 * write paths that reach it without a check of their own.
 */
export function brAccountRefusal(error: unknown): string | null {
  if (!(error instanceof QueryFailedError)) return null;
  const driverError = error.driverError as { constraint?: string };
  if (driverError?.constraint !== "br_account_exclusive") return null;
  return tr(
    "errors.brInvestments.accountMixed",
    "An account holds Brazilian titles or international investments, never both",
  );
}
