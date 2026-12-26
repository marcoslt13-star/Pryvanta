import { createLogger } from '@/lib/logger';

const logger = createLogger('ClearDataLocalStorage');

/**
 * localStorage keys that survive a wipe of the user's data: how the screen
 * looks, and the session and device plumbing. Everything else this origin
 * keeps in localStorage is a filter, a picked account, a remembered entry
 * value or a cached result that can point at a record the wipe deleted
 * (#3063: Bills & Deposits payee and category filters counted ids that no
 * longer existed), so it is cleared rather than reconciled key by key.
 */
const KEPT_KEYS: ReadonlySet<string> = new Set([
  // Session and device plumbing
  'auth-storage',
  'pryvanta-preferences',
  'pryvanta:logout-incomplete',
  'pryvanta-token-refresh',
  'pryvanta.push.promptDismissed',
  'pryvanta.push.registeredEndpoint',
  'pryvanta-push-subscription-changed',
  'pryvanta-offline-strings',
  'pryvanta:whats-new-announced-version',
  'pryvanta:whats-new-login-pending',
  'pryvanta:weak-jwt-secret-banner-dismissed',
  'postLoginReturnTo',
  // Display settings
  'pryvanta-theme',
  'pryvanta-color-theme',
  'pryvanta-ui-style',
  'pryvanta-resolved-theme',
  'pryvanta-density',
  'pryvanta-hidden-columns',
  'pryvanta-help-width',
  'pryvanta-view-mode',
  'pryvanta-register-date-display',
  'pryvanta-settings-sections',
  'pryvanta-retirement-plan-years',
  'pryvanta-scan-settings',
  'pryvanta-auth-slide',
  'pryvanta.aiBubble.placement',
  'pryvanta-transaction-submit-mode',
  'pryvanta-investment-transaction-submit-mode',
  'pryvanta-account-detail-register-view',
  'pryvanta-investments-transaction-view',
  'pryvanta-categories-group-by',
  'pryvanta-bills-filters-expanded',
  'accounts.groupBy',
  'accounts.filter.expanded',
  'accounts.filter.sortField',
  'accounts.filter.sortDirection',
]);

/** Families of display keys: per-view density, list sort order, folded panels. */
const KEPT_PATTERNS: readonly RegExp[] = [
  /-density$/,
  /-sort-(field|dir)$/,
  /-collapsed$/,
];

export function isKeptAfterDataWipe(key: string): boolean {
  return KEPT_KEYS.has(key) || KEPT_PATTERNS.some((re) => re.test(key));
}

/**
 * Drop every localStorage entry except display settings and session keys.
 * Called once the server has accepted a wipe of the user's data (a
 * clean-start import, or Settings > Delete my data), so the pages start
 * fresh instead of restoring filters over records that are gone.
 */
export function clearDataLocalStorage(): void {
  if (typeof window === 'undefined') return;
  try {
    const storage = window.localStorage;
    const doomed: string[] = [];
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i);
      if (key !== null && !isKeptAfterDataWipe(key)) doomed.push(key);
    }
    doomed.forEach((key) => storage.removeItem(key));
  } catch (error) {
    logger.warn('Failed to clear local storage after a data wipe:', error);
  }
  // The chat is held in memory and re-persisted by its store, so emptying
  // storage alone would bring it back on the next message.
  void import('@/store/aiChatStore').then(({ useAiChatStore }) => {
    useAiChatStore.getState().clear();
  });
}
