# Investments of the Brazilian market

Status: **proposal, not authorised**. The specification is
[`brazil-investments.md`](../specs/brazil-investments.md) and rules where the
two differ. The task list is
[`brazil-investments-tasks.md`](./brazil-investments-tasks.md).

## Why

The user holds CDB, Tesouro Direto, LCA, LCI, CRA and fixed-income funds in
Brazil. The existing investment module keeps an average cost per holding and
lets a row be edited or deleted; these products need one lot per application, a
ledger that is only appended to, and Brazilian tax rules with dates.

## Restated assumptions (for a fresh session)

- Stocks, ETFs, FIIs and BDRs stay where they are. The user holds none in Brazil
  today and expects to buy from 2027.
- The specification's assumption A2 is settled (the rate belongs to the asset);
  A1, A3 and A4 await confirmation.
- The screens of specification section 12 were approved on 2026-12-28;
  implementation still awaits the user's final authorisation.
- A5 is settled: the existing titles are counted in no other account, so adding
  them to net worth in stage 3 counts nothing twice.
- No new infrastructure, dependency or outbound provider without authorisation.
- Development and tests run on the user's Mac; production is never restored
  into.

## What to edit

| Where | What |
|---|---|
| `backend/src/br-investments/` (new) | Entities, DTOs, services, controllers, tax rules |
| `database/migrations/` and `database/schema.sql` | `br_` tables, constraints, row-level-security policies |
| `backend/src/net-worth/net-worth.service.ts` | Add the Brazilian value of an account |
| `backend/src/common/investment-filter.util.ts` | Exclude the Brazilian cash leg from income and expense |
| `backend/src/backup/` | Export, restore and support-backup classification |
| `frontend/src/app/br-investments/` (new) | Assets, applications, movements, opening load |
| `frontend/src/lib/nav-links.ts` | Menu entry, shown only with the market switched on |

The three edits to existing behaviour are net worth, the report exclusion and
the backup. Each carries a regression test showing that nothing changes for a
user who has not switched the market on.

## Stages

| Stage | Delivers | Observed when done |
|---|---|---|
| 1 | Market switch and the four asset registration forms | The user's titles are registered with their contracted terms |
| 2 | Opening load: purchases or one aggregate position, gross and net balance, interest already received | Each application is listed on its own, with unknowns marked |
| 3 | Ledger, redemption with lot choice, interest, amortisation, maturity, fee, reversal, the net-profit screens, together with net worth and the report exclusion | The net gain is what was received less what was invested and the taxes and fees on the statement; an application is not an expense |
| 4 | Tax engine: brackets, IOF, exemption by dates, and the projection on a new purchase | Examples E1 to E3; the projection names its assumptions |
| 5 | Periodic fund tax | Example E4 |
| 6 | Index accrual from the Banco Central (needs authorisation) | A post-fixed CDB has a daily calculated balance |

Each stage is one pull request and is usable alone. Movements never ship before
net worth and the report exclusion: a cash row without them would read as an
expense. Stage 4 is preceded by reading the items the specification lists as not
confirmed.

## What to run

`backend/`: `npm run lint && npx tsc --noEmit && npm run typecheck`,
`npm run test:changed`, `npm run migration:lint`,
`npm run build && npm run test:integration`. `frontend/`: `npm run lint`,
`npm run type-check`, `npm run i18n:check`, `npm run test:changed`,
`npm run build`. Root: `scripts/verify-schema.sh`,
`node scripts/check-migration-prefixes.mjs`.

## Risks

| Risk | Answer |
|---|---|
| The law changes again | Rules are versioned data |
| The same money counted twice | INV-BR-004 and INV-BR-005 |
| A balance goes stale without index data | The screen shows the date of the last informed balance |
| Scope | Stages ship separately; families are enabled one at a time |
