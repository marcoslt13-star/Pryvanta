import { describe, it, expect } from 'vitest';

/**
 * Guard for INV-CREDIT-001 (`docs/specs/credit-card-installments.md`
 * section 6): available credit is the server's `availableCredit`, which counts
 * the installments still to come, read through `availableCreditOf`
 * (`lib/credit-utilization.ts`). A component that works it out from the limit
 * and the balance leaves those installments out, so a card bought in ten
 * installments shows nine of them as credit still available.
 *
 * Every application source outside `lib/credit-utilization.ts` and the tests is
 * scanned for arithmetic on a credit limit: subtracting from it, adding to it,
 * negating it for a comparison, or the `limit - used` the surfaces wrote.
 */
const sources = import.meta.glob('/src/**/*.{ts,tsx}', {
  query: '?raw',
  eager: true,
  import: 'default',
}) as Record<string, string>;

const READER = '/src/lib/credit-utilization.ts';

const LIMIT_ARITHMETIC: readonly { readonly pattern: RegExp; readonly what: string }[] = [
  { pattern: /creditLimit\)?\s*[-+]\s*[\w(]/, what: 'arithmetic on creditLimit' },
  { pattern: /[-+]\s*(?:Number\()?\s*\w+\.creditLimit\b/, what: 'creditLimit added, subtracted or negated' },
  { pattern: /\blimit\s*-\s*used\b/, what: 'limit - used' },
];

function isScanned(path: string): boolean {
  if (path === READER) return false;
  if (/\.(test|spec)\.tsx?$/.test(path)) return false;
  return path.startsWith('/src/components/') || path.startsWith('/src/app/') || path.startsWith('/src/lib/') || path.startsWith('/src/hooks/');
}

function findLimitArithmetic(path: string, source: string): string[] {
  const hits: string[] = [];
  source.split('\n').forEach((line, index) => {
    const code = line.replace(/\/\/.*$/, '');
    if (/^\s*\*/.test(code)) return;
    for (const { pattern, what } of LIMIT_ARITHMETIC) {
      if (pattern.test(code)) hits.push(`${path}:${index + 1} ${what}: ${line.trim()}`);
    }
  });
  return hits;
}

describe('credit figures guard (INV-CREDIT-001)', () => {
  it('scans the application source', () => {
    expect(Object.keys(sources).filter(isScanned).length).toBeGreaterThan(100);
  });

  it('no surface works out available credit from the limit and the balance', () => {
    const hits = Object.entries(sources)
      .filter(([path]) => isScanned(path))
      .flatMap(([path, source]) => findLimitArithmetic(path, source));
    expect(
      hits,
      'Read available credit through availableCreditOf (lib/credit-utilization.ts); ' +
        'the server figure counts the installments still to come.',
    ).toEqual([]);
  });

  it('catches the arithmetic the surfaces used to write', () => {
    for (const line of [
      'const available = Math.max(0, limit - used);',
      'return projectedBalance < -account.creditLimit;',
      'const available = Number(account.creditLimit) - Math.abs(balance);',
      'const left = account.creditLimit + account.currentBalance;',
    ]) {
      expect(findLimitArithmetic('x.tsx', line), line).not.toEqual([]);
    }
  });

  it('leaves reading and comparing a limit alone', () => {
    for (const line of [
      "if (account.creditLimit != null && account.creditLimit > 0) {",
      'value: formatCurrency(Number(account.creditLimit), account.currencyCode),',
      'creditLimit: number | null;',
    ]) {
      expect(findLimitArithmetic('x.tsx', line), line).toEqual([]);
    }
  });
});
