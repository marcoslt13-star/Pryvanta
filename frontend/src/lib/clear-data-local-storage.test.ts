import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  clearDataLocalStorage,
  isKeptAfterDataWipe,
} from '@/lib/clear-data-local-storage';

const clearChat = vi.fn();
vi.mock('@/store/aiChatStore', () => ({
  useAiChatStore: { getState: () => ({ clear: clearChat }) },
}));

describe('clearDataLocalStorage', () => {
  beforeEach(() => {
    window.localStorage.clear();
    clearChat.mockClear();
  });

  it('drops every filter and remembered value that can name a wiped record (#3063)', () => {
    const doomed = [
      'pryvanta-bills-payee-ids',
      'pryvanta-bills-category-ids',
      'pryvanta-bills-filter-type',
      'transactions.filter.payeeIds',
      'accounts.filter.search',
      'pryvanta-reports-cash-flow-accounts',
      'pryvanta-favourite-reports',
      'pryvanta-last-transaction-date',
      'pryvanta:ai-chat-messages',
      'pryvanta:monte-carlo-results',
      'dashboard.topMovers.filter',
      'securityDetail:range:abc',
    ];
    doomed.forEach((key) => window.localStorage.setItem(key, '"x"'));

    clearDataLocalStorage();

    doomed.forEach((key) => expect(window.localStorage.getItem(key)).toBeNull());
  });

  it('keeps display settings and session keys', () => {
    const kept = [
      'auth-storage',
      'pryvanta-preferences',
      'pryvanta:logout-incomplete',
      'pryvanta-theme',
      'pryvanta-color-theme',
      'pryvanta-density',
      'pryvanta-transactions-density',
      'pryvanta-hidden-columns',
      'pryvanta-payees-sort-field',
      'pryvanta-payees-sort-dir',
      'pryvanta-transactions-chart-collapsed',
      'pryvanta-bills-filters-expanded',
      'accounts.filter.sortField',
    ];
    kept.forEach((key) => window.localStorage.setItem(key, '"x"'));

    clearDataLocalStorage();

    kept.forEach((key) => expect(window.localStorage.getItem(key)).toBe('"x"'));
  });

  it('empties the in-memory chat so its store does not write it back', async () => {
    clearDataLocalStorage();
    await vi.waitFor(() => expect(clearChat).toHaveBeenCalled());
  });

  it('treats a filter as data, not display', () => {
    expect(isKeptAfterDataWipe('pryvanta-bills-payee-ids')).toBe(false);
    expect(isKeptAfterDataWipe('pryvanta-tags-density')).toBe(true);
  });
});
