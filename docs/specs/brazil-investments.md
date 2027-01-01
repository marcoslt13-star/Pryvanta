# Spec: investments of the Brazilian market

Status: **draft, awaiting approval**. The asset registration (stage 1,
section 2.1), the existing applications (stage 2: opening load and balance
update) and the movements with their account entry (section 4.1) are
implemented; nothing else here is. The user approved the screens
of the applications and events on 2026-12-28 (section 12); approving them did not
authorise implementation; the user authorised stage 2 the same day.
Source: the user's master specification v3.0 (investments of the Brazilian
market) and the decisions taken on 2026-12-28. The plan is
[`brazil-investments.md`](../future-plans/brazil-investments.md).

Read [`financial-calculation-contract.md`](../financial-calculation-contract.md),
[`financial-semantics.md`](../financial-semantics.md) and
[`concurrency-and-idempotency.md`](../concurrency-and-idempotency.md) before
changing anything here.

## 0. Assumptions awaiting the user's confirmation

| Id | Assumption | If refused |
|---|---|---|
| A1 | The module has its own tables, services and screens; it shares only users, accounts, institutions, currencies, attachments, the exact-decimal type and the calendar primitives of `backend/src/bonds` | Sections 2 and 7 change |
| A2 | Decided 2026-12-28: the contracted rate belongs to the asset. The same paper bought at another rate is another asset | Settled |
| A3 | CDI, Selic and IPCA come from the Banco Central. This is a new outbound provider and needs explicit authorisation; until then balances are informed by the user | Stage 6 is dropped |
| A4 | The screens follow Pryvanta's own theme and navigation, with a live summary beside the form | Screens change only |
| A5 | The value of the user's existing titles is not counted in any Pryvanta account. Confirmed by the user on 2026-12-28 | Settled for that user; an event can still link to an existing ledger row |

## 1. Scope

Stocks, ETFs, FIIs and BDRs stay in the existing investment module and are out
of scope. The products are grouped by how a position is measured.

| Family | Products | Measure |
|---|---|---|
| `VALUE` | CDB, RDB, LC, LF, LCI, LCA, LCD, LIG | Principal plus accrued yield |
| `UNIT` | Tesouro Direto, CRI, CRA, debentures, CPR | Quantity times unit price |
| `QUOTA` | Investment funds, FIDC, FIP | Quotas times quota value |
| `SPECIAL` | Savings, pension, COE, crypto | Own rule, specified when added |

The model admits all four families. The first delivery enables CDB, LCI, LCA,
Tesouro Direto, CRA and fixed-income funds, which the user holds today.

## 2. Model

| Concept | Holds | Never holds |
|---|---|---|
| Asset | Product, name, issuer, registry numbers and codes, currency, contracted rate and its form, maturity where the instrument has one, payment terms | Account, amount, quantity, balance |
| Application (lot) | Asset, account, application date, issue date, integralisation date, amount, quantity, unit price, acquisition costs, data origin | |
| Event | Type, trade date, settlement date, gross, income tax, IOF, fees, net, quantity, settlement account, note, attachment, reversed event | |
| Allocation | Which lots an event consumed, and how much principal, quantity and cost of each | |
| Valuation | Application, date, gross balance or unit price, net redemption balance as shown by the institution, origin | A movement of money |

A position is **not stored**: it is the sum of the applications of one asset in
one account.

Tesouro Direto is one product. The kind of title, indexer, rate and maturity are
fields, and the display name is generated from them. A calculation never reads
the name.

Every figure carries its origin: `INFORMED`, `IMPORTED`, `CALCULATED`,
`ESTIMATED`, `UNKNOWN` or `NOT_APPLICABLE`.

### 2.1 The asset registration screen comes first

Everything else depends on the asset, so this screen is defined and built
first. It registers the instrument only: account, application date, amount and
quantity belong to the application. The user approved the screens on 2026-12-28.

The user first chooses one of four forms. A tax rate is never typed: a side
panel says which discounts will apply to the net gain.

| Form | Main fields (* required, + conditional) | Optional details |
|---|---|---|
| Tesouro Direto | Title kind* (yield base and semiannual coupon), conversion date+ (RendA+, Educa+), maturity*, contracted rate*, broker fee kind, broker fee value+ | Distributor, ISIN, issue date, nominal value, reference document, note |
| CDB, LCI, LCA | Product*, issuer*, issue date+ (LCI, LCA), maturity*, rate form*, rate*, interest payment*, first interest date+, liquidity*, grace end date+ | Distributor, issuer registry number, code, issue date (CDB), day count, IPCA reference+, FGC, guarantee, reference document, note |
| CRA | Securitiser*, debtor, issue number, series, issue date*, maturity*, rate form*, rate*, interest payment*, first interest date+, principal repayment, instalments+ | Code, ISIN, distributor, nominal value, day count, IPCA reference+, guarantee, trustee, registry number, reference document, note |
| Fund | Name*, registry number, category*, structure*, class name+, tax classification, come-cotas, quotation days*, settlement days* | Administrator, manager, distributor, ANBIMA code, benchmark, risk rating, administration and performance fees (informative: already in the quota), start date, currency, reference document, note |

An unconfirmed choice is stored as `null` and shown as "to confirm". It is
never replaced by a default.

Behaviour:

- The name is suggested from the fields, stays editable, and the suggestion can
  be restored. A fund is named by the user. A calculation never reads the name.
- A likely duplicate warns and does not block: fund by registry number and
  class; CRA by securitiser, issue number and series; otherwise product,
  issuer, maturity and rate (and the title kind for Tesouro).
- The next interest dates are shown from the first one and the payment period.
- The list is searchable and shows name, type, rate, issuer or manager and
  maturity.
- One column on a phone.

The registry number check accepts the alphanumeric CNPJ.

## 3. Proposed invariants

Each is registered in `docs/system-invariants.md` by the stage that ships it.

| Name | Statement | Mechanism |
|---|---|---|
| INV-BR-001 | A confirmed event is never updated or deleted | Database trigger; a correction is a reversing event |
| INV-BR-002 | An application never gives out more principal or quantity than it holds | Row lock on the applications, in id order, and the check inside the writing transaction |
| INV-BR-003 | An unknown figure is `null`, never zero and never the cost | Nullable columns and a completeness flag on every total |
| INV-BR-004 | An account holds Brazilian positions or international holdings, never both | Check on both write paths, under the account lock |
| INV-BR-005 | An investment's cash leg is neither income nor expense | The shared report exclusion learns the Brazilian link |
| INV-BR-006 | Tax rules are data with a validity period; an event keeps the version it used | Versioned rule rows, immutable |
| INV-BR-007 | The opening load moves no money and creates no income | No ledger row is written by it |
| INV-BR-008 | Retrying a confirmation writes once | Idempotency key with a unique index |
| INV-BR-009 | An automatic balance never overwrites an informed one | `WHERE source = 'TREASURY'` on the conflict update |

## 4. Events

| Event | `VALUE` | `UNIT` | `QUOTA` | Cash |
|---|---|---|---|---|
| Application | yes | yes | yes | out |
| Redemption or sale | yes | yes | yes | in |
| Interest or coupon | by contract | by contract | no | in |
| Amortisation | by contract | by contract | by fund | in |
| Maturity | yes | yes | no | in |
| Periodic fund tax (come-cotas) | no | no | by fund | none |
| Fee (charged apart from any other event) | yes | yes | yes | out |
| Capital call | no | no | FIP | out |
| Revaluation | writes a valuation, not an event | | | none |
| Reversal | yes | yes | yes | reverses |

An event a product does not admit is refused by the server, not only hidden.

Lots: the user chooses which applications a redemption consumes. A product
takes a mandatory order only where a documented rule imposes it. Tesouro Direto
sells the oldest purchase first according to a B3 help page read on 2026-12-28;
confirm it in the current regulation before implementing.

### 4.1 Movements as implemented (approved 2026-12-30)

- A fund is redeemed at its **average cost**: every open purchase gives the same
  fraction of its quotas and of its cost. Tesouro Direto stays oldest first;
  the other products redeem a chosen purchase.
- A redemption is refused for a title paid at maturity only, and before the end
  of a grace period.
- A stock fund (equity tax regime, no come-cotas) has its blank income tax
  estimated at 15% of the gain over the average cost, and its net balance worked
  out the same way from a quota value, unless a purchase is younger than 30 days
  (IOF). No other product's tax is estimated.
- A fund's balance is informed by its **quota value**, with the gross and net
  totals of the statement (approved 2026-12-31). The gross is worked out from
  the quotas and can be corrected; the net is copied, never estimated, and left
  blank stays unknown (a stock fund keeps the estimate above). The totals are
  shared between the purchases by quotas, the last one taking the cents.
- A balance entered on its own is listed with the movements and can be changed
  on its date or removed, which makes the balance before it apply again. A
  balance written by a movement or an opening load is changed through that row.
- The user chooses the account the money moves in, or records history only. A
  reversal removes the entry and the balances the movement wrote.

A charge deducted from an interest payment or a redemption (B3 custody, broker)
is a field of that event, never a second event. Income tax and IOF are fields of
the event that withheld them. A partial redemption of a `VALUE` application asks
for the gross balance left, from which the principal consumed follows (E1).

The money of an event is posted to an account, linked to a ledger row that
already exists, or recorded only (history). Linking and recording only write no
new ledger row.

## 5. Tax rules

Only the rules marked confirmed were read in an official text on 2026-12-28.

| Rule | Content | State |
|---|---|---|
| Regressive income tax | 22.5% up to 180 days, 20% from 181 to 360, 17.5% from 361 to 720, 15% above 720; on the yield, never the principal | confirmed, Law 11.033/2004 art. 1 |
| IOF | Regressive limit on the yield, 96% on day 1 to 0% on day 30; the table is copied from the annex with a golden test | confirmed, Decree 6.306/2007 |
| LCI, LCA, CRI, CRA, LIG | Exempt for individuals when issued **and** integralised up to 2026-12-31; otherwise 5% | confirmed, Law 15.588/2026 arts. 36 to 38 |
| Periodic fund tax | Last business day of May and November, 15% or 20%; exceptions for FII, Fiagro, stock funds and others | confirmed, Law 14.754/2023 |

Order of calculation on a redemption: IOF on the yield, then income tax on the
yield less IOF.

Not confirmed, and therefore not to be implemented until read: the day-count
convention of the holding period; the rounding of withheld tax; which products
IOF reaches; the supplement at redemption of a taxed fund; LCD, CPR, incentivised
debentures, savings, COE, pension and crypto; Tesouro Direto custody fee; FGC
coverage.

### 5.1 Exemption truth table

| Issue date | Integralisation date | Result |
|---|---|---|
| up to 2026-12-31 | up to 2026-12-31 | exempt |
| up to 2026-12-31 | from 2027-01-01 | 5% |
| from 2027-01-01 | any | 5% |
| unknown | any that is not from 2027-01-01 | unknown |
| any that is not from 2027-01-01 | unknown | unknown |

## 6. Numerical examples

These are the test fixtures. Amounts in BRL.

**E1, partial redemption of a `VALUE` application.** Principal 75,000.00,
gross balance 76,500.00, redemption of 22,950.00 gross. Principal consumed is
75,000.00 x 22,950.00 / 76,500.00 = 22,500.00. Yield 450.00. From 2024-05-15 to
2026-06-10 is 756 days, so 15%: income tax 67.50. Net 22,882.50 before fees.
Remaining principal 52,500.00.

**E2, IOF then income tax.** Principal 10,000.00, redeemed 10 days later with a
yield of 40.00. IOF 66% = 26.40. Income tax 22.5% of 13.60 = 3.06. Net
10,010.54.

**E3, exemption.** A yield of 1,000.00 on an LCA issued and integralised in
2026: income tax 0.00. Issued on 2027-01-04: 50.00.

**E4, periodic fund tax.** 1,000 quotas bought at 10.00, quota value 11.00 on
the incidence date, rate 15%. Tax 150.00; quotas cancelled 13.636364; quotas
left 986.363636; value left 10,850.00. Net worth falls by 150.00 **once**. The
historical cost stays 10,000.00.

**E5, four applications of one asset.** Redeeming one in full leaves the other
three unchanged in principal, rate and date.

## 7. Integration

- **Net worth.** The module answers the value of an account at a date and
  whether it is complete; `backend/src/net-worth/net-worth.service.ts` adds it.
- **Cash.** An event with cash writes its ledger row in the same
  `withScopedDb` transaction, and
  `backend/src/common/investment-filter.util.ts` excludes it from income and
  expense (INV-BR-005).
- **Market switch.** A per-user setting, checked by the server. Language,
  currency and location never stand in for it.
- **Isolation.** Every table ships its row-level-security policy, a backup
  classification and a support-backup rule. A delegate's access follows the
  account.

## 8. Missing data

| Missing | Effect |
|---|---|
| Current balance or price | Value is `null`; the account total is incomplete |
| Cost | Gain and tax are `null` |
| Issue or integralisation date of an exempt-eligible product | Tax is `null` (5.1) |
| Application date | IOF and income tax are `null` |
| Index observation (stage 6) | Calculated balance is `null`; the last informed balance is shown with its date |

The screen names what is missing and where the user finds it.

## 9. Opening load

Each existing application is entered separately, with its original date and
amount, and a balance as of a reference date. The original date, the reference
date and the load timestamp are three fields. The load shows counts, totals,
unknown fields and likely duplicates before confirmation; a duplicate warns and
does not block. Confirmation is one transaction. A load is reversed as a whole
only while no later event touches its applications.

There are two ways to load a title. One row per purchase, when the dates and
amounts are known. Or a single aggregate position with today's balance, marked
as aggregate: with no purchase date its holding period and tax are unknown, and
with no cost its profit is unknown. Either way the user may inform the interest
already received, already net, as one figure; it moves no cash and writes no
ledger row, and it counts in the net profit.

## 10. Test matrix

| Area | Kind |
|---|---|
| E1 to E5, truth table 5.1, IOF table, bracket edges (180, 181, 360, 361, 720, 721) | unit |
| INV-BR-001, 002, 004, 008, concurrent redemption | integration, real PostgreSQL |
| Row-level security, backup round trip | integration |
| Events refused for a product that does not admit them | unit and integration |
| Opening load writes no ledger row | integration |
| International holdings, reports and net worth unchanged | existing suites plus one integration case |
| Opening load and a redemption | end to end |

## 11. Versioning and recomputation

A valuation or a tax figure names the rule version it used. A new rule never
rewrites a past event: it applies from its validity date. Calculated balances
are derived and may be recomputed; informed ones are never overwritten.

## 12. Screens approved on 2026-12-28

The purpose of the module, in the user's words, is to follow and know the
**net profit** of each investment. A screen shows nothing that does not serve
that result. Inflation is not deducted.

### 12.1 Figures

| Figure | Definition |
|---|---|
| Net profit | Net amounts received by events, plus the current net balance, minus the amount applied, acquisition costs and fees charged apart. `null` when any part is unknown |
| Gross profit, taxes and fees | Shown beside the net profit; taxes and fees include what the institution would take on a redemption today (gross balance minus net balance) |
| Percentage, total | Net profit over the amount applied |
| Percentage, per year | Internal rate of return over the dated flows (purchases, receipts, current net balance); shown only with complete data and at least 90 days |

The periodic fund tax is not deducted a second time: the balance already fell by
it. An overall figure that leaves out an incomplete title is a known subtotal in
its own field and its label names what is left out; the total is `null`.

### 12.2 Projection on a new purchase

Before confirming a purchase the side panel shows the expected gross profit,
income tax, IOF, custody and net profit at a chosen date (the maturity by
default). It is an estimate, is labelled as one and is never stored. The
expected index rate (CDI, IPCA) is typed by the user and starts **empty**: no
outbound provider and no default rate. Without it, or for a tax rule section 5
does not confirm (funds), the figure is unknown. It depends on the rules of
stage 4.

### 12.3 Screens and names

- **Positions** tab: overall net profit, then one row per title, ranked by the
  yearly percentage; then what is missing and the next expected payments.
- **Title**: net profit, the path from gross to net, its purchases and its
  transactions.
- **Transactions** tab: history with a type and title filter; a reversal asks
  for a reason.
- **Update balances** tab: gross and net balance per purchase, from the
  statement.
- **Opening load** (Portuguese "Posição inicial"): title, way of loading, data,
  review.
- **New Investment Transaction**: field order is title, transaction type (a
  select box), brokerage account.

Where a function is the same, the label is the one the application already uses
(Portuguese catalog): "Nova Transação de Investimento", "Tipo de Transação",
"Conta de Corretagem", "Fundos Provenientes de" / "Fundos Destinados a", "Criar
Transação", "Comprar", "Resgate de CD/título", "Devolução de capital", "Outras
despesas", "Rendimento de Capital", "Custo de Aquisição", "Posições",
"Transações". "Lucro líquido", "Posição inicial", "Vencimento", "Come-cotas",
"Estornar" and "Atualizar saldos" have no equivalent and stay.

## 13. Monthly income of a title (dashboard widget "Receitas mensais", approved 2026-12-31)

One figure per title and account for the current month, with its percentage.
Read only; nothing is stored.

### 13.1 Realised

Used when every purchase held at the start has a net balance dated on the last
balance date of the previous month, and every open purchase has one dated on the
last balance date of this month.

`amount = end net - start net - applied in between + net received in between`

`percent = amount / (start net + applied in between)`

The period is the two balance dates, not the calendar month.

### 13.2 Forecast

Used otherwise, per purchase held, over its latest gross balance:
`gross = balance x monthly rate`, `amount = gross - gross x income tax rate`,
`percent = amount / balance`. A balance older than a movement is not used.

| Rate form | Monthly rate (`r` contracted, `i` expected yearly index) |
|---|---|
| `PREFIXED` | `(1 + r)^(1/12) - 1` |
| `CDI_PERCENT` | `((1 + i)^(1/12) - 1) x r` |
| `CDI_PLUS`, `IPCA_PLUS`, `SELIC_PLUS` | `((1 + i)(1 + r))^(1/12) - 1` |

The expected index is typed by the user and starts empty. The income tax rate is
the regressive rate of section 5 by calendar days from the purchase to the last
day of the month (CDB, RDB, LC, LF, Tesouro Direto), or section 5.1 (LCI, LCA,
CRI, CRA, LIG). Twelve equal months, calendar days and no custody fee are
stated approximations: the figure is labelled as a forecast.

### 13.3 Missing data

`amount` and `percent` are `null`, with the reason, when there is no usable
balance, no contracted rate (funds), no expected index, no purchase date, a
purchase younger than 30 days (IOF is not estimated) or a product with no
confirmed tax rule. A total that leaves a title out is shown as partial and the
widget names the title and the reason.

### 13.4 Examples (CDI 11% a year)

| Title | Balance | Gross | Tax | Net | Percent |
|---|---|---|---|---|---|
| CDB at 100% of CDI, 400 days | 50,000.00 | 436.73 | 76.43 (17.5%) | 360.30 | 0.72% |
| LCA at 92% of CDI, exempt | 30,000.00 | 241.08 | 0.00 | 241.08 | 0.80% |

## 14. Rates and quotes widget

A dashboard band, full width by default, with EUR and USD in BRL, CDI, Selic and IPCA, each with the date it is for. The currencies are the system's stored rates (`resolveStoredRate`, filled by the exchange rate provider when the span is empty). The indexes come from the Central Bank of Brazil: CDI yearly (SGS 4389), the Selic in force, not the target (1178), and the IPCA of the last 12 months (13522). A figure that could not be obtained is shown as unavailable.

The same indexes fill the blank CDI, IPCA and Selic of section 13; a typed value wins. The published IPCA is the past 12 months used as the expectation, not a forecast.

## 15. Tesouro Direto balances from the official prices (approved 2027-01-01)

The balance of a Tesouro Direto purchase can be worked out from the price file
the Tesouro Nacional publishes on Tesouro Transparente
(`precotaxatesourodireto.csv`, one row per title, maturity and price date).
It runs on weekdays and from New Transaction, "Update Tesouro Direto", where
nothing is written before the confirmation. The file is read as it arrives and
is never stored.

A title is matched by its kind and exact maturity date. The price date is the
newest one in the file; the redemption price (`PU Venda Manha`) is used.

| Figure | Rule |
|---|---|
| Gross | open quantity on the price date x redemption price, to the cent |
| IOF | the regressive table of Decree 6.306/2007 on the gain, under 30 days |
| Income tax | section 5 rate by calendar days, on the gain less IOF; a loss pays none |
| Custody | 0.20% a year of the gross over the days held. Tesouro Selic: only the part of the reader's total Selic gross above BRL 10,000, shared by gross. RendA+ and Educa+: unknown |
| Net | gross less IOF, income tax and custody; `null` when one of them is unknown |

The gain is the gross less the principal left. Net, taxes and custody are
estimates and are labelled so. Custody is an approximation: it does not follow
the balance day by day.

| Case | Result |
|---|---|
| No quantity, title kind or maturity | not updated, with the reason |
| Title or maturity absent from the file | not updated, with the reason |
| Purchase after the price date | not updated, with the reason |
| A balance the user informed on the price date | kept, never overwritten (INV-BR-009) |
| An automatic balance on the price date | replaced |
| No principal or no purchase date | gross written; tax and net unknown |

An automatic balance is derived. A movement or its reversal removes the
automatic balances dated on or after it, and correcting an opening load removes
those of its purchases; the next update works them out again.

Example, prices of 2026-12-30: 2.00 of Tesouro IPCA+ 2035 at 2,627.92 bought on
2025-03-10 for 5,000.00 is 5,255.84 gross; 660 days, so income tax 17.5% of
255.84 = 44.77; custody 5,255.84 x 0.20% x 660 / 365 = 19.01; net 5,192.06.
