'use client';

import { useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/Badge';
import { CARD_CLASS, HOVER_ROW_ON_CARD } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { TABLE_BODY_CLASS, TABLE_CLASS, Td, Th } from '@/components/ui/Table';
import { INTERACTIVE_ROW_FOCUS_CLASS, activateOnKey } from '@/components/ui/interactive-row';
import { useLongPress } from '@/hooks/useLongPress';
import { sumMoney } from '@/lib/format';
import { BrAsset } from '@/types/br-asset';
import { BrPortfolio, BrPortfolioTitle } from '@/types/br-position';
import { useBrFigures } from './BrFigure';

interface Props {
  portfolio: BrPortfolio;
  assets: BrAsset[];
  onOpen: (title: BrPortfolioTitle) => void;
}

function TitleRow({
  title,
  asset,
  onOpen,
}: {
  title: BrPortfolioTitle;
  asset: BrAsset;
  onOpen: (title: BrPortfolioTitle) => void;
}) {
  const t = useTranslations('brInvestments');
  const { money, profit, rate } = useBrFigures(asset.currencyCode);
  const { getRowHandlers } = useLongPress<BrPortfolioTitle>({
    onClick: onOpen,
    onLongPress: onOpen,
    enabled: false,
  });
  const { summary } = title;
  const discounts =
    summary.onRedemption === null
      ? null
      : sumMoney([summary.taxes, summary.fees, summary.onRedemption], 4);
  return (
    <tr
      {...getRowHandlers(title)}
      tabIndex={0}
      onKeyDown={activateOnKey(() => onOpen(title))}
      className={`cursor-pointer ${HOVER_ROW_ON_CARD} ${INTERACTIVE_ROW_FOCUS_CLASS}`}
    >
      <Td>
        <div className="font-medium">{asset.name}</div>
        <Badge>{t(`product.${asset.product}`)}</Badge>
      </Td>
      <Td align="right">{money(summary.invested)}</Td>
      <Td align="right">{money(summary.grossProfit)}</Td>
      <Td align="right">{money(discounts)}</Td>
      <Td align="right">
        {summary.missing ? (
          <span className="text-amber-700 dark:text-amber-400">
            {t(`portfolio.missing.${summary.missing}`)}
          </span>
        ) : (
          profit(summary.netProfit)
        )}
      </Td>
      <Td align="right">{rate(summary.totalPercent)}</Td>
      <Td align="right">{rate(summary.yearlyPercent)}</Td>
    </tr>
  );
}

/** Specification 12.3: the overall net profit, then one row per title. */
export function BrPositionsTab({ portfolio, assets, onOpen }: Props) {
  const t = useTranslations('brInvestments');
  const { money, profit, rate } = useBrFigures();
  const { titles, totals } = portfolio;
  if (titles.length === 0) {
    return (
      <div className={CARD_CLASS}>
        <EmptyState title={t('positions.empty')} description={t('positions.emptyText')} />
      </div>
    );
  }
  const incomplete = totals.incompleteTitles > 0;
  // Best yearly result first; a title without one goes last.
  const ranked = [...titles].sort(
    (a, b) => (b.summary.yearlyPercent ?? -Infinity) - (a.summary.yearlyPercent ?? -Infinity),
  );
  return (
    <div className="space-y-6">
      <section className={`${CARD_CLASS} p-4 space-y-3`}>
        <p className="text-sm text-gray-500 dark:text-gray-400">
          {incomplete
            ? t('portfolio.knownTotal', { count: totals.incompleteTitles })
            : t('portfolio.total')}
        </p>
        <p className="text-3xl font-semibold">
          {profit(incomplete ? totals.knownNetProfit : totals.netProfit)}
        </p>
        {!incomplete && (
          <dl className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-sm text-gray-900 dark:text-gray-100">
            {(
              [
                ['invested', money(totals.invested)],
                ['gross', money(totals.grossProfit)],
                ['discounts', money(totals.taxesAndFees)],
                ['percent', rate(totals.totalPercent)],
                ['yearly', rate(totals.yearlyPercent)],
              ] as const
            ).map(([key, value]) => (
              <div key={key}>
                <dt className="text-gray-500 dark:text-gray-400">{t(`portfolio.${key}`)}</dt>
                <dd className="font-medium">{value}</dd>
              </div>
            ))}
          </dl>
        )}
      </section>
      <section className={`${CARD_CLASS} overflow-x-auto`}>
        <table className={TABLE_CLASS}>
          <thead>
            <tr>
              <Th>{t('opening.asset')}</Th>
              <Th align="right">{t('positions.cost')}</Th>
              <Th align="right">{t('portfolio.gross')}</Th>
              <Th align="right">{t('portfolio.discounts')}</Th>
              <Th align="right">{t('portfolio.net')}</Th>
              <Th align="right">{t('portfolio.percent')}</Th>
              <Th align="right">{t('portfolio.yearly')}</Th>
            </tr>
          </thead>
          <tbody className={TABLE_BODY_CLASS}>
            {ranked.map((title) => {
              const asset = assets.find((entry) => entry.id === title.assetId);
              if (!asset) return null;
              return (
                <TitleRow
                  key={`${title.assetId}:${title.accountId}`}
                  title={title}
                  asset={asset}
                  onOpen={onOpen}
                />
              );
            })}
          </tbody>
        </table>
      </section>
    </div>
  );
}
