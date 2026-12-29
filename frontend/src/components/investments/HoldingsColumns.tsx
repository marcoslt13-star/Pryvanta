/** From `sm` up: fixed columns, scrolling sideways before the figures collide. */
export const ALIGNED_TABLE_CLASS = 'sm:table-fixed sm:min-w-[60rem]';

/**
 * Column widths shared by every account table, so a column of one account sits
 * under the same column of the next. The columns between Symbol and Cost Basis
 * split what is left, so their number may differ from table to table.
 */
export function HoldingsColumns({
  middle,
  hidden,
}: {
  middle: number;
  hidden: ReadonlySet<string>;
}) {
  return (
    <colgroup>
      <col className="w-[22%]" />
      {Array.from({ length: middle }, (_, index) => (
        <col key={index} />
      ))}
      {!hidden.has('costBasis') && <col className="w-[13%]" />}
      {!hidden.has('mktValue') && <col className="w-[13%]" />}
      {!hidden.has('gainLoss') && <col className="w-[14%]" />}
      {!hidden.has('portfolioPercent') && <col className="w-[8%]" />}
    </colgroup>
  );
}
