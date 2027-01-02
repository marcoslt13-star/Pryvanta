'use client';

import { chartColors } from '@/lib/chart-colors';
import type { MonthClosing } from '@/types/budget';

const WIDTH = 400;
const HEIGHT = 130;
const TOP = 16;
const BOTTOM = 112;
/** The width an axis label needs beside "Today". */
const LABEL_ROOM = 48;

interface MonthClosingChartProps {
  data: MonthClosing;
  incomeTotal: number;
  expenseTotal: number;
  labels: { chart: string; income: string; today: string; total: string };
}

/**
 * Spending added up day by day, solid as far as today and dashed after it, under
 * a line at the month's income. Steps, since a bill is paid on a day.
 */
export function MonthClosingChart({ data, incomeTotal, expenseTotal, labels }: MonthClosingChartProps) {
  const today = Number(data.today.slice(8));
  const ceiling = Math.max(incomeTotal, expenseTotal, ...data.timeline.map((p) => p.total)) || 1;
  const x = (day: number) => ((day - 1) / Math.max(1, data.daysInMonth - 1)) * WIDTH;
  const y = (value: number) => BOTTOM - (Math.max(0, value) / ceiling) * (BOTTOM - TOP);

  const totalOn = (day: number) =>
    data.timeline.reduce((total, point) => (point.day <= day ? point.total : total), 0);
  // The solid line stops at what was paid: an overdue bill counts on today but
  // is still dashed.
  const paid = data.expense.paid ?? totalOn(today);
  const steps = (from: number, to: number, cap: number) =>
    data.timeline
      .filter((point) => point.day > from && point.day <= to)
      .map((point) => `H${x(point.day)}V${y(Math.min(point.total, cap))}`)
      .join('');
  const solid = `M${x(1)} ${y(Math.min(totalOn(1), paid))}${steps(1, today, paid)}H${x(today)}`;
  const dashed =
    `M${x(today)} ${y(Math.min(totalOn(today), paid))}V${y(totalOn(today))}` +
    `${steps(today, data.daysInMonth, Infinity)}H${x(data.daysInMonth)}`;

  return (
    <svg viewBox={`-2 0 ${WIDTH + 4} ${HEIGHT}`} width="100%" role="img" aria-label={labels.chart}>
      <line x1={0} y1={BOTTOM} x2={WIDTH} y2={BOTTOM} stroke={chartColors.grid} />
      <line x1={0} y1={y(incomeTotal)} x2={WIDTH} y2={y(incomeTotal)} stroke={chartColors.income} />
      <text x={0} y={y(incomeTotal) - 4} fontSize={11} fill={chartColors.axis}>
        {labels.income}
      </text>
      <path d={solid} fill="none" stroke={chartColors.primary} strokeWidth={2} />
      <path
        d={dashed}
        fill="none"
        stroke={chartColors.primary}
        strokeWidth={2}
        strokeDasharray="5 4"
      />
      <circle cx={x(today)} cy={y(totalOn(today))} r={4} fill={chartColors.primary} />
      {data.runOutDay !== null && (
        <circle
          cx={x(data.runOutDay)}
          cy={y(totalOn(data.runOutDay))}
          r={5}
          fill={chartColors.expense}
          stroke={chartColors.surface}
          strokeWidth={2}
        />
      )}
      <g fontSize={11} fill={chartColors.axis}>
        {/* Left out where "Today" would be written over it. */}
        {x(today) > LABEL_ROOM && (
          <text x={0} y={HEIGHT - 4}>
            1
          </text>
        )}
        <text x={x(today)} y={HEIGHT - 4} textAnchor={today > data.daysInMonth / 2 ? 'end' : 'start'}>
          {labels.today}
        </text>
        {WIDTH - x(today) > LABEL_ROOM && (
          <text x={WIDTH} y={HEIGHT - 4} textAnchor="end">
            {data.daysInMonth}
          </text>
        )}
        {expenseTotal > incomeTotal && (
          <text x={WIDTH} y={TOP - 4} textAnchor="end" fill={chartColors.expense}>
            {labels.total}
          </text>
        )}
      </g>
    </svg>
  );
}
