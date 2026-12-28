# Investments of the Brazilian market: task list

> Companion to [`brazil-investments.md`](./brazil-investments.md) and to
> [the specification](../specs/brazil-investments.md). Tasks are in dependency
> order; a stage is one pull request. Nothing starts before the specification is
> approved.

## Stage 1: registration and opening load

- [ ] S1.1 Table for assets, with row-level security, backup and support-backup
  classification. Done when the integration suites for isolation and backup
  pass.
- [ ] S1.2 Per-user market switch, enforced by the server. Done when a user
  without it is refused on every route.
- [ ] S1.3 Asset API, one schema per product; an unknown product is refused.
- [ ] S1.4 Asset registration screen (specification 2.1). The user reviews it
  before S1.5 starts.
- [ ] S1.5 Tables, API and account rule for applications and valuations
  (INV-BR-004).
- [ ] S1.6 Opening load: preview, warnings, single confirmation, reversal
  (INV-BR-007, INV-BR-008).
- [ ] S1.7 Screens for applications and opening load.

## Stage 2: movements

- [ ] S2.1 Append-only events and allocations (INV-BR-001).
- [ ] S2.2 Redemption with lot choice and locking (INV-BR-002, examples E1
  without tax, E5).
- [ ] S2.3 Interest, amortisation, maturity, reversal; product compatibility.
- [ ] S2.4 Movement screen with before and after preview, computed by the same
  code that commits.

## Stage 3: net worth

- [ ] S3.1 Brazilian value in net worth, with completeness.
- [ ] S3.2 Cash leg excluded from income and expense (INV-BR-005), on every
  consumer of the exclusion.

## Stage 4: taxes

- [ ] S4.0 Read and record the items not confirmed in section 5.
- [ ] S4.1 Versioned rules (INV-BR-006).
- [ ] S4.2 Brackets and IOF (examples E1, E2).
- [ ] S4.3 Exemption by dates (example E3, truth table 5.1).

## Stage 5: funds

- [ ] S5.1 Periodic fund tax and quota cancellation (example E4).
- [ ] S5.2 Supplement at redemption, once its rule is confirmed.

## Stage 6: indexes (needs authorisation)

- [ ] S6.1 Banco Central provider for CDI, Selic and IPCA.
- [ ] S6.2 Accrual of post-fixed and hybrid applications.

## Every stage

User-facing strings in English with `npm run i18n:pseudo`; the other locales as
the last commit. Invariants are registered in `docs/system-invariants.md` and
`docs/verification-contract.md` in the stage that ships them.
