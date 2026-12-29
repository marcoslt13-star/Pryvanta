'use client';

import { useTranslations } from 'next-intl';
import { useNumberFormat } from '@/hooks/useNumberFormat';

/** A figure of the module: unknown is said, never drawn as zero. */
export function useBrFigures(currencyCode = 'BRL') {
  const t = useTranslations('brInvestments');
  const { formatCurrency, formatPercent } = useNumberFormat();
  const missing = (
    <span className="text-gray-400 dark:text-gray-500">{t('positions.unknown')}</span>
  );
  const money = (value: number | null) =>
    value === null ? missing : formatCurrency(value, currencyCode);
  const toned = (value: number, text: string) => (
    <span
      className={
        value < 0 ? 'text-red-600 dark:text-red-400' : 'text-green-700 dark:text-green-400'
      }
    >
      {text}
    </span>
  );
  const profit = (value: number | null) =>
    value === null ? missing : toned(value, formatCurrency(value, currencyCode));
  /** A fraction: 0.1 is ten percent. */
  const rate = (value: number | null) =>
    value === null ? missing : toned(value, formatPercent(value * 100));
  return { money, profit, rate };
}
