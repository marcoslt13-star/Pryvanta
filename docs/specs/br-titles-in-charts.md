# Brazilian titles in the investment series and period results

## Value

- A title is worth, on a day, the gross balance `brValuesByAccount` answers as of
  that day: the newest balance informed on or before it.
- A purchase with no balance yet is not in the series. History starts at the
  first balance date; nothing is estimated before it.

## Flows

| Event | Flow | Amount | Day |
|---|---|---|---|
| Opening position | capital in | its first gross balance (contribution in kind, no performance) | first balance date |
| Purchase | capital in | principal applied | first balance date |
| Redemption, amortisation, maturity | capital out | gross less tax, IOF and fees | see below |
| Interest | income | gross less tax, IOF and fees | see below |
| Fee | capital in | gross (money paid that bought no value) | trade date |
| Reversed event, come-cotas | none | | |

A redemption, amortisation, maturity or interest is recorded on the day the value
reflects it: the trade date when it closes every purchase it touches, otherwise
the first balance date on or after the trade date. Until then neither the value
nor the flow moves, so the missing balance does not read as a gain.

Example: opening position with principal 100,000 and gross 112,000 on 23/12.
The series enters at 112,000 with capital in 112,000: result 0. A balance of
112,500 on 30/12 is a result of 500.

For the whole-account measure the same amounts are external flows (in positive,
out and income negative), because the cash leg sits outside the scope.

## Missing data

A title held without a usable gross balance marks the day `pricesComplete: false`
and names the asset.
