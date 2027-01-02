'use client';

import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { ChartTooltipPanel } from '@/components/reports/ChartTooltip';
import { DonutCenterTotal } from '@/components/ui/DonutCenterTotal';

export interface IncomeDonutSlice {
  key: string;
  name: string;
  value: number;
  color: string;
  /** The slice's share and amount, already formatted for the reader. */
  share: string;
  amount: string;
}

interface IncomeDonutProps {
  slices: IncomeDonutSlice[];
  label: string;
  centerLabel: string;
  centerValue: string;
}

interface SliceLabelProps {
  x?: number | string;
  y?: number | string;
  textAnchor?: 'start' | 'middle' | 'end' | 'inherit';
  payload?: IncomeDonutSlice;
}

/** A donut that writes each slice's share beside it. */
export function IncomeDonut({ slices, label, centerLabel, centerValue }: IncomeDonutProps) {
  return (
    <div className="relative h-56" role="group" aria-label={label}>
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <PieChart>
          <Pie
            data={slices}
            dataKey="value"
            nameKey="name"
            cx="50%"
            cy="50%"
            innerRadius="52%"
            outerRadius="76%"
            startAngle={90}
            endAngle={-270}
            paddingAngle={1}
            isAnimationActive={false}
            labelLine={false}
            label={({ x, y, textAnchor, payload }: SliceLabelProps) => (
              <text
                x={x}
                y={y}
                textAnchor={textAnchor}
                dominantBaseline="central"
                className="fill-gray-900 text-xs font-medium dark:fill-gray-100"
              >
                {payload?.share}
              </text>
            )}
          >
            {slices.map((slice) => (
              <Cell key={slice.key} fill={slice.color} />
            ))}
          </Pie>
          <Tooltip
            wrapperStyle={{ zIndex: 10 }}
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const slice = payload[0].payload as IncomeDonutSlice;
              return (
                <ChartTooltipPanel>
                  <p className="font-medium text-gray-900 dark:text-gray-100">{slice.name}</p>
                  <p className="text-gray-600 dark:text-gray-400">
                    {slice.amount} · {slice.share}
                  </p>
                </ChartTooltipPanel>
              );
            }}
          />
        </PieChart>
      </ResponsiveContainer>
      <DonutCenterTotal label={centerLabel} value={centerValue} />
    </div>
  );
}
