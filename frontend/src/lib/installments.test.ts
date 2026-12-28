import { describe, expect, it } from 'vitest';
import { installmentFieldState } from './installments';
import type { Account } from '@/types/account';

const card = {
  accountType: 'CREDIT_CARD',
  isJoint: false,
  statementSettlementDay: 5,
  statementDueDay: 15,
  installmentIntervalDays: null,
} as unknown as Account;

const state = (over: Partial<Parameters<typeof installmentFieldState>[0]> = {}) =>
  installmentFieldState({ isNew: true, mode: 'normal', isForeign: false, account: card, ...over });

describe('installmentFieldState', () => {
  it('offers the field on a new purchase on the own card', () => {
    expect(state()).toBe('enabled');
  });

  it.each([
    [{ isNew: false }],
    [{ mode: 'split' as const }],
    [{ mode: 'transfer' as const }],
    [{ account: undefined }],
    [{ account: { ...card, accountType: 'CHEQUING' } as Account }],
    [{ account: { ...card, isJoint: true } as Account }],
  ])('hides it for %o', (over) => {
    expect(state(over)).toBe('hidden');
  });

  it('says why on a foreign-currency entry', () => {
    expect(state({ isForeign: true })).toBe('foreign');
  });

  it('is disabled on a statement card without its days', () => {
    expect(state({ account: { ...card, statementDueDay: null } as Account })).toBe('disabled');
  });

  it('needs no statement days on a card that charges every N days', () => {
    const account = {
      ...card,
      statementDueDay: null,
      statementSettlementDay: null,
      installmentIntervalDays: 30,
    } as Account;
    expect(state({ account })).toBe('enabled');
  });
});
