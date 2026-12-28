# Spec: investments of the Brazilian market

Status: **draft, awaiting approval**. Nothing described here is implemented.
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
| Valuation | Application, date, gross balance or unit price, origin | A movement of money |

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
| CRA | Securitiser*, debtor, issue number*, series*, issue date*, maturity*, rate form*, rate*, interest payment*, first interest date+, principal repayment, instalments+ | Code, ISIN, distributor, nominal value, day count, IPCA reference+, guarantee, trustee, registry number, reference document, note |
| Fund | Name*, registry number*, category*, structure*, class name+, tax classification, come-cotas, quotation days*, settlement days* | Administrator, manager, distributor, ANBIMA code, benchmark, risk rating, administration and performance fees (informative: already in the quota), start date, currency, reference document, note |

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

## 4. Events

| Event | `VALUE` | `UNIT` | `QUOTA` | Cash |
|---|---|---|---|---|
| Application | yes | yes | yes | out |
| Redemption or sale | yes | yes | yes | in |
| Interest or coupon | by contract | by contract | no | in |
| Amortisation | by contract | by contract | by fund | in |
| Maturity | yes | yes | no | in |
| Periodic fund tax (come-cotas) | no | no | by fund | none |
| Capital call | no | no | FIP | out |
| Revaluation | writes a valuation, not an event | | | none |
| Reversal | yes | yes | yes | reverses |

An event a product does not admit is refused by the server, not only hidden.

Lots: the user chooses which applications a redemption consumes. A product
takes a mandatory order only where a documented rule imposes it.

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
