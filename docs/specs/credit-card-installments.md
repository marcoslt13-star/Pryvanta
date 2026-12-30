# Spec: credit card installment purchases

Status: approved by the user on 2026-12-27. This feature was first built and
approved in an earlier fork; this document is that specification adapted to
Pryvanta. Where the two differ, this one rules. The differences, each decided
by the user on 2026-12-27:

1. A purchase on the card's closing day is on the **next** statement.
2. A card may charge every N days from a first charge date instead of on a
   monthly statement (section 3.3).
3. Single-payment card purchases will count in the budget on their statement's
   due date (section 11, a later stage).

Delivery is staged: (A) storage, plan, preview and create; (B) statement
surfaces and available credit; (C) edit, delete, cancel and liabilities;
(D) single-payment purchases in the budget.
Proposes INV-INSTALLMENT-001, INV-INSTALLMENT-002, INV-INSTALLMENT-003,
INV-INSTALLMENT-004 and INV-CREDIT-001 for `docs/system-invariants.md`, each
registered by the stage that ships it. Restates INV-BALANCE-001, INV-CACHE-001,
INV-MONEY-001 and INV-TRANSFER-001 for the new write paths.

Read `docs/financial-semantics.md` sections 1, 4 and 7,
`docs/financial-calculation-contract.md` sections 1, 7 and 8 and
`docs/concurrency-and-idempotency.md` before changing anything here. The
fixtures of every later task are copied from section 6; a fixture that
disagrees with it is wrong, or this document is, and the disagreement is
resolved here first, in its own commit.

## 1. Goal and scope

A purchase on a credit card paid in N monthly installments ("parcelado") is
recorded as N ledger rows, each dated on the due date of the statement it
falls in, so a monthly budget reads what is paid in each month and what is
still to be paid. The card's available credit drops by the whole purchase at
the moment it is made, and stays where it is when an installment comes due.

In scope:

- Accounts of type `CREDIT_CARD` with both `statementSettlementDay` (closing
  day) and `statementDueDay` (due day) set.
- One currency: the installments are in the card's currency. A foreign-currency
  entry (`originalAmount` / `originalCurrencyCode`) is refused for an
  installment purchase.
- A purchase: a negative total on an ordinary (non-split, non-transfer) row.
- 2 to 99 installments.
- Available credit as one server-computed figure, read by every surface,
  including the AI assistant and MCP.
- The statement each installment is on, read by the card's statement panel
  and by the suggested statement payment (section 7).

Out of scope, each refused by name (section 9):

- Splits, transfers, statement payments and refunds (a positive amount) as
  installment purchases.
- Changing an installment's account, converting it to a transfer, splitting
  it.
- Re-dividing a group after it was created (editing the total or the count).
- A cancel tool for the assistant or MCP (they write no transaction status today; section 8.1).

Out of scope, described only (section 11): a `budget_date` for single-payment
purchases, and a "To pay in the coming months" screen.

## 2. Terms

- **Closing day** `C` = `accounts.statement_settlement_day`; **due day** `D` =
  `accounts.statement_due_day`; both 1..31.
- **Day clamp**: a day number applied to a month shorter than it means that
  month's last day (`C = 31` in February 2027 is 28 February 2027).
- **Purchase date** `P`: the calendar date the purchase was made, in the
  user's financial timezone.
- **Group**: the N rows of one purchase. Each carries the group's id, its own
  number `k` (1..N), the count N and `P`.
- **Statement** `S`: the statement that closes on a closing date `S` and holds
  the rows of the cycle `[S - 1 month, S)`; the closing day already belongs to
  the next one. It is paid on the first due day after `S`.
- **Statement date** of a row: the date a statement surface buckets it by. An
  ordinary row's is its `transaction_date`; an installment's is the **last day
  of its statement's cycle**, `S - 1`, stored on the row (section 3.2).
- **Interval card**: a card with `installment_interval_days` set; it has no
  statement for its installments (section 3.3).
- **Today**: the user's financial today (`todayYMD`), as every other
  future-dated row uses it.

## 3. Due-date derivation (INV-INSTALLMENT-001)

```text
closing(P) = clamp(C, month(P))            if day(P) < clamp(C, month(P))
           = clamp(C, month(P) + 1)        otherwise
closing(k) = clamp(C, month(closing(P)) + (k - 1))    for k = 1..N
due(k)     = the first date strictly after closing(k) whose day is clamp(D, its month)
```

A purchase on the closing day itself is on the next statement. `D` equal to `C`
puts the due date in the following month. Installment k is dated on the due date
of its own statement (section 3.2). Each `closing(k)` and `due(k)` is clamped
from `C` and `D`, never from the previous date, so `D = 31` gives 31 Jan,
28 Feb, 31 Mar rather than drifting to the 28th.

The derivation is one pure function on the server (`buildInstallmentPlan`),
called by the preview endpoint and by the create's validation alike; the
client never derives a date (AGENTS.md: a preview computes what the commit will
do, through the same code).

### 3.1 Truth table

| C | D | P | closing(P) | due(1) | due(2) | due(3) |
|---|---|---|---|---|---|---|
| 5 | 15 | 2027-04-04 | 2027-04-05 | 2027-04-15 | 2027-05-15 | 2027-06-15 |
| 5 | 15 | 2027-04-05 | 2027-05-05 | 2027-05-15 | 2027-06-15 | 2027-07-15 |
| 4 | 14 | 2026-10-04 | 2026-11-04 | 2026-11-14 | 2026-12-14 | 2027-01-14 |
| 4 | 14 | 2026-10-01 | 2026-10-04 | 2026-10-14 | 2026-11-14 | 2026-12-14 |
| 25 | 5 | 2026-10-20 | 2026-10-25 | 2026-11-05 | 2026-12-05 | 2027-01-05 |
| 25 | 5 | 2026-10-26 | 2026-11-25 | 2026-12-05 | 2027-01-05 | 2027-02-05 |
| 10 | 10 | 2026-10-10 | 2026-11-10 | 2026-12-10 | 2027-01-10 | 2027-02-10 |
| 31 | 10 | 2027-02-15 | 2027-02-28 | 2027-03-10 | 2027-04-10 | 2027-05-10 |
| 31 | 10 | 2027-03-31 | 2027-04-30 | 2027-05-10 | 2027-06-10 | 2027-07-10 |
| 20 | 31 | 2027-01-05 | 2027-01-20 | 2027-01-31 | 2027-02-28 | 2027-03-31 |
| 30 | 15 | 2028-02-29 | 2028-03-30 | 2028-04-15 | 2028-05-15 | 2028-06-15 |

### 3.2 The statement each installment is on (INV-INSTALLMENT-003)

Installment k is on the statement that closes on `closing(k)` and is dated on
that statement's due date, which lies in a later cycle. A surface that buckets
rows by `transaction_date` would therefore put it one statement late. The row
stores `statement_close_date = closing(k) - 1 day`, the last day of its
statement's cycle, so that `COALESCE(statement_close_date, transaction_date)`
puts an installment and an ordinary row on the same side of every closing day.

For a date the person edited, the statement is recomputed by one function,
`statementDateForDueDate(date, C)`: the day before the latest closing date
strictly before `date`. Where a short month clamps both days two statements can
fall due on one day, which is why the plan's own rows store their statement
rather than re-deriving it from the date.

### 3.3 Interval cards (a charge every N days)

A card with `installment_interval_days = n` charges a purchase on its own
calendar (Klarna: every 30 days), with no statement:

```text
date(k) = F + n * (k - 1) days,  F = first charge date, F >= P (default P)
```

`statement_close_date` is null on these rows, so every surface reads the charge
date. The closing and due days are not used and not required. Every date,
planned or edited, is on or after `P`.

| n | P | F | dates |
|---|---|---|---|
| 30 | 2027-04-10 | 2027-04-10 | 2027-04-10, 2027-05-10, 2027-06-09, 2027-07-09 |
| 30 | 2027-01-31 | 2027-02-02 | 2027-02-02, 2027-03-04, 2027-04-03 |

## 4. Amount division (INV-INSTALLMENT-002)

The amount typed is the total actually paid, interest included. It is divided
at the currency's **display** places (`currencies.decimal_places`, 2 for BRL),
not at the money storage precision (`moneyDecimalsFor`, 4 for every fiat):
an installment is a whole number of centavos.

```text
units      = moneyUnits(total, decimalPlaces)        (integer, negative)
base       = trunc(units / N)                         (toward zero)
amount(k)  = base                                     for k = 1..N-1
amount(N)  = units - base * (N - 1)                   (absorbs the remainder)
```

Invariant, checked on every create: `sumMoney(amount(1..N), decimals) == total`
exactly, every `amount(k) < 0`, each at most `decimalPlaces` places. The person
may edit any date or amount in the list; the create refuses (422, nothing
written) a list whose sum differs from the total, an amount of the wrong sign
or precision, a date on or before `closing(P)` (an installment is paid after
the purchase's first statement closes, so its statement is never one that
closed before the purchase), or a list whose length is not N. The same date
rule refuses a later edit of one installment's date.

| Total | N | Installments |
|---|---|---|
| -100.00 | 3 | -33.33, -33.33, -33.34 |
| -1000.00 | 5 | -200.00 x 5 |
| -99.99 | 2 | -49.99, -50.00 |
| -0.05 | 3 | -0.01, -0.01, -0.03 |
| -0.02 | 3 | refused: base is 0, an installment would be zero |

## 5. Storage

Five nullable columns on `transactions`:

```text
installment_group_id  UUID      the group; no table of its own
installment_number    SMALLINT  k
installment_count     SMALLINT  N
purchase_date         DATE      P
statement_close_date  DATE      the statement date of section 3.2; null on an interval card
CHECK the first four all null (and then the fifth too), or all set with
      1 <= number <= count, 2 <= count <= 99, purchase_date <= transaction_date,
      and, when statement_close_date is set,
      purchase_date <= statement_close_date < transaction_date
UNIQUE (installment_group_id, installment_number) WHERE installment_group_id IS NOT NULL
INDEX  (account_id, transaction_date) WHERE installment_group_id IS NOT NULL
```

One nullable column on `accounts`, `installment_interval_days SMALLINT`
(7 to 90, credit cards only): set for an interval card, null for a card with a
monthly statement.

No group table: the group's total is the sum of its surviving rows and its
count is on every row, so "3 de 5" still reads correctly after another
installment is deleted. This keeps RLS unchanged (the columns sit on a table
that already carries its policy). The backup export and restore carry the
columns; the support backup classifies them `keep` (an id, two counts, two
dates); the deleted-transactions audit snapshot carries them.

A restore mints fresh group ids (decision 11, 2026-12-12). The restore gives
every row a fresh id, but `installment_group_id` names no row, so it would be
kept as written, and the unique index is global: the same file restored into a
second user of one deployment, while the first still holds the purchase, would
meet the index and fail. So the restore maps each distinct group id of the file
to one fresh id, the same for every row of that group, as it does for row ids
(`collectRowIdRemap`). B1 classifies the column as canonicalised and kept
(`RESTORE_HISTORICAL_ID_COLUMNS`); B4 moves it to the re-minted class. Test:
restoring one file into two users of one deployment succeeds both times, and
each restored purchase keeps its N rows in one group.

The statement is stored, not derived at read time, for two reasons: the due
date alone is ambiguous in the clamped cases of section 3.2, and a stored date
keeps one spelling for the SQL readers (`COALESCE(t.statement_close_date,
t.transaction_date)`, written once as a helper beside `LEDGER_MOVEMENT_PREDICATE`)
instead of a second copy of the closing-date arithmetic in SQL. The cost: if
the person later changes the card's closing day, ordinary rows move to the new
cycles and existing installments keep the statement they were created on.
Decision D7.

The group id is supplied by the client (`newClientId()`), so a retried create
meets the unique index and returns the group already written instead of a
second one, as `externalId` does for a single row.

## 6. Available credit (INV-CREDIT-001)

```text
pendingInstallments = SUM(amount) over the account's rows with
                      installment_group_id IS NOT NULL
                      AND transaction_date > today
                      AND LEDGER_MOVEMENT_PREDICATE   (non-VOID, top-level)
availableCredit     = roundMoney(creditLimit + currentBalance + pendingInstallments)
                      null when creditLimit is null or <= 0
```

Both sums are read live against the same `today`, in one query batch, by one
helper on the accounts service, and returned on the account (`availableCredit`,
`pendingInstallmentsTotal`) by `findAll`, `findOne` and the assistant's and
MCP's `list_accounts`. No surface recomputes it: the credit card summary
cards, the account info widget, the credit utilization report and its
dashboard widgets, and the post-transaction over-limit warning read the
server's figure; utilization becomes `(creditLimit - availableCredit) /
creditLimit`.

The figure is signed (decision 2). A negative available credit is shown as a
negative figure, never clamped to zero, with a warning that says both things
it can mean: the card is over the limit recorded for it, or the recorded limit
is out of date (a bank that raised the limit and the account that was not
edited), with a link to the account's limit field. A card in credit (a
positive balance) shows more available than its limit.

Net worth counts what a card still owes from the day it is entered
(INV-INSTALLMENT-005, `backend/src/net-worth/pending-installments.util.ts`):
installments of purchases already made, and every other charge or credit on a
`CREDIT_CARD` account dated after the measured day, installment or not. A
transfer dated later (a card payment posted ahead) is not counted until its
date, because the money has not left the other account. A past month-end counts
a non-installment row only if it had been entered by then. The monthly series,
the accounts summary and the balances-as-of report read the same predicate
(`pendingCardRowSql`). `currentBalance` is unchanged.

Only installment rows reduce available credit early: an ordinary future-dated
row on the card reduces it on its own date. That is the formula agreed in the
request.

### 6.1 Numerical example

Limit 5,000.00; closing 4, due 14; balance -1,000.00 from single purchases.
On 2026-10-10 a purchase of -1,200.00 in 3 installments (-400.00 on
2026-11-14, 2026-12-14, 2027-01-14).

| Day | currentBalance | pendingInstallments | availableCredit |
|---|---|---|---|
| 2026-10-09 | -1,000.00 | 0.00 | 4,000.00 |
| 2026-10-10 | -1,000.00 | -1,200.00 | 2,800.00 |
| 2026-11-13 | -1,000.00 | -1,200.00 | 2,800.00 |
| 2026-11-14 | -1,400.00 | -800.00 | 2,800.00 |
| 2026-11-14, after a 1,400.00 payment | 0.00 | -800.00 | 4,200.00 |
| 2027-01-14 | -800.00 | 0.00 | 4,200.00 |

Row four is the invariant the request names: an installment coming due moves
an amount from pending to the balance and leaves available credit unchanged.

### 6.2 Over-limit warning

The installment preview returns `availableCreditAfter` and `exceedsLimit`
(`availableCreditAfter < 0`); a single purchase on a card reads the account's
`availableCredit` minus its amount. Both warn in the form and never block the
write.

## 7. Statement surfaces (INV-INSTALLMENT-003)

Two surfaces divide a card's ledger into statements: the statement panel of
the credit card page, and the floor that raises an estimated scheduled payment
into the card to what its statement owes. They are the only backend callers of
`computeStatementCycle` (`backend/src/accounts/statement-cycle.util.ts`); the
panel's spending breakdown and its link into the register are the frontend's
two reads of the cycle window
(`frontend/src/components/accounts/credit-card-detail/CreditCardDetailView.tsx`).
Balances, the register's order, reports and the forecast keep
`transaction_date` by design: the due date is when an installment is paid. A
budget counts every card purchase on the day it is paid: a purchase with no
installments counts on its statement's due date (`budgetDateSql`,
`backend/src/budgets/budget-card-date.sql.ts`), its exchange rate still that of
the purchase date.

A link from a budget figure into the register passes `budgetDates=true`, so
the list compares the same date the figure counted (`registerDateSql`).

### 7.1 What the code does today (read 2026-12-12)

**Statement panel** (`backend/src/accounts/statement-cycle.service.ts` and the
spending breakdown).

- The cycle window is `[lastSettlement, nextSettlement - 1]`: the closing day
  is the **first** day of the new cycle, and on the closing day itself the
  window ends the day before (pinned by "treats the settlement day itself as
  the next settlement" in `backend/src/accounts/statement-cycle.util.spec.ts`).
  That contradicts the rule agreed in the request (a purchase on the closing
  day is on the statement closing that day) and the suggested payment below,
  which treats the closing day as the **last** day of its cycle.
- The spending breakdown (`getGroupedTotals` with the window,
  `includeUnreconciledBeforeStart`) buckets rows by `transaction_date`, so
  installment k is counted on statement k+1.
- `expensesSinceStatement` and `amountPaidSinceStatement` sum every
  unreconciled row whatever its date: on the day of the purchase all N
  installments appear at once as "expenses since the statement".
- `statementBalance` reads reconciled rows only and is not affected.

**Suggested payment** (`backend/src/scheduled-transactions/transfer-estimate-floor.ts`,
its ledger read in `backend/src/scheduled-transactions/transfer-estimate-ledger.ts`).

- The cycle is `(lastSettlement, openSettlement]`, the closing day included:
  the agreed rule.
- `balanceAtLastSettlement`, for a statement not reconciled on its closing
  date, sums the rows dated on or before `S`. Installment k is dated after
  `closing(k)`, so the occurrence paying statement `S` is raised to less than
  that statement holds, by the installment it is missing.
- `balanceToday` sums the rows dated on or before today. The installment on
  the open statement is dated after today and is missing from the open
  cycle's floor; once the closed statement's installment comes due it is
  counted in the open cycle's floor instead of the closed one's.
- A statement reconciled on its closing date is read from its reconciled rows.
  An installment the person reconciles with its statement is already read
  correctly on that path.

### 7.2 What they read instead

Every comparison of a row with a statement boundary reads the row's statement
date, `COALESCE(t.statement_close_date, t.transaction_date)`, through the one
helper of section 5. Ordinary rows read exactly what they read today.

**Statement panel.**

- The window becomes `(lastSettlement, nextSettlement]`: `cycleStart` is the
  day after the last closing, `cycleEnd` the next closing. Decision D8.
- The spending breakdown asks `getGroupedTotals` for statement dates (a new
  `statementDates=true`, refused unless the request names exactly one credit
  card account); the carry-over of unreconciled rows before the start compares
  the statement date too. The register link from a category passes the same
  flag, so the register lists the rows the breakdown counted.
- `expensesSinceStatement` and `amountPaidSinceStatement` count an installment
  only while its statement has closed or is the open one
  (`statement_close_date <= nextSettlementDate`). An installment on a later
  statement is not "since the statement": it is pending, and the account's
  `pendingInstallmentsTotal` already reports it. Ordinary rows are unchanged.

**Suggested payment.**

- The unreconciled branch of `balanceAtLastSettlement` sums the rows whose
  statement date is on or before `S`.
- A new ledger figure, `installmentsOnOpenStatements`: the installments dated
  after today whose statement closes on or before `openSettlement` (<= 0).
  Statement mode reads what is owed today as `-(balanceToday +
  installmentsOnOpenStatements) - creditsAfterToday`, so a charge already on a
  closed or open statement counts before its due date, once. Balance mode
  (not a monthly payment into a card) is unchanged.
- The reconciled branch and the credits are unchanged: an installment is a
  charge, and the credits sum only positive rows.

### 7.3 Numerical example

Closing 4, due 14. Unreconciled: a single purchase of -1,000.00 on 2026-10-20,
and on 2026-10-10 a purchase of -1,200.00 in 3 installments (section 3.2,
first three rows). No payments. Today is 2026-11-10: the statement closing
2026-11-04 is closed and unpaid (due 2026-11-14), the one closing 2026-12-04
is open.

| Figure | Today's code | Section 7.2 |
|---|---|---|
| Floor of the payment due 2026-11-14 (statement 2026-11-04) | 1,000.00 | 1,400.00 |
| Floor of the payment due 2026-12-14 (statement 2026-12-04), before the run-rate | 0.00 | 400.00 |
| Panel window | 2026-11-04 to 2026-12-03 | 2026-11-05 to 2026-12-04 |
| Panel spending in the window, before the unreconciled carry-over | 400.00 (installment 1, the closed statement's) | 400.00 (installment 2) |
| Expenses since the statement | 2,200.00 | 1,800.00 |

On 2026-11-20, after a 1,400.00 payment dated 2026-11-14, section 7.2 reads
0.00 for the paid statement and 400.00 for the open one (installment 2).
Today's code reads 0.00 and 0.00: installment 1 has moved into the open
cycle's balance, where the payment's credit cancels it, and installment 2,
dated 2026-12-14, is in neither figure.

### 7.4 Decisions for review

- **D7, the statement is stored.** `statement_close_date` on each installment
  (section 5), not derived from the due date at read time. Recommended: the
  due date alone is ambiguous where a short month clamps both days, and SQL
  reads one column instead of a second copy of the arithmetic. Cost: a later
  change of the card's closing day does not move existing installments.
- **D8, the panel's window is unchanged.** Pryvanta's panel already treats the
  closing day as the first day of the next cycle, which is the rule of section
  2. The suggested payment counts the closing day in the closing cycle and is
  what stage B changes. The window bullet of section 7.2 and the closing-day
  figures of section 7.3 are recomputed by stage B before it is built.

## 8. Endpoints and write paths

```text
POST   /transactions/installments/preview   { accountId, purchaseDate, amount, count }
       -> { installments: [{ number, date, amount }], availableCreditBefore,
            availableCreditAfter, exceedsLimit }
POST   /transactions/installments           { groupId, accountId, purchaseDate, amount, count,
                                              payeeId | payeeName, categoryId, description,
                                              tagIds, installments: [{ number, date, amount }] }
PATCH  /transactions/installments/:groupId  { payeeId | payeeName, categoryId, description, tagIds }
DELETE /transactions/installments/:groupId
```

Every route under `AuthGuard('jwt')`, `ParseUUIDPipe` on `:groupId`, DTOs
with `whitelist` + `forbidNonWhitelisted`, `@ArrayMaxSize(99)` on the list,
messages through `tr(...)`.

**Create.** One `withScopedDb` transaction. Inside it, before any write: the
account is the user's, open, a `CREDIT_CARD` with both days; the request
passes section 4; the category fits an ordinary row (`fitCategory`). Then each
row goes through the existing single-row create (`TransactionsService.create`)
with `deferDerivedRecompute` and the group columns passed as an option, never
as a DTO field, so precision, rules, tags and the future-dated balance branch
(`recalculateCurrentBalance` with `openOnly`) are the ones every row uses.
Rules change only descriptive data on an installment (decision 5): the
create runs the rules engine on each row with structural actions disallowed,
so `add_tags`, `remove_tags`, `set_category`, `set_payee`,
`set_payee_from_text` and `set_description` apply, and `convert_to_transfer`,
`split` and `settle_loan_installment` are skipped (the engine skips the one
action, not the rule, `rule-effects.ts`). The skip records its own reason,
`structural_not_allowed_for_installment`, not the existing
`structural_not_allowed_for_actor`, which would tell the person a joint
member or delegate wrote the row. `request_ai_review` changes no data and
runs on the first installment of the group only (decision 10, 2026-12-12):
one purchase asks for one review, not one per installment. On installments 2
to N it is skipped with the reason `ai_review_first_installment_only`, so the
rule's trace says why.
The derived-state recompute is
dispatched once, after the commit (INV-CACHE-001). One action-history entry
for the group, so undo removes the whole purchase.

**Edit one installment** (the existing `PATCH /transactions/:id`): payee,
category, description, tags, date, amount and status as for any row. Refused
for an installment row, on every route that reaches the same write (the
register, bulk update, the assistant's and MCP's update and convert tools):
a change of account, a conversion to a transfer, adding splits.

**Edit the group**: payee, category, description and tags on every row of the
group whose status is not `RECONCILED`, under a row lock on the group's rows
(`FOR UPDATE`, ascending id). Amounts and dates are edited one installment at
a time; the group total then changes, which is the point of editing one.

**Delete the group**: locks the group's rows (`FOR UPDATE`, ascending id),
then deletes the ones whose status is not `RECONCILED`, each reversed through
`deletionBalanceEffect` and written to the deleted-transactions audit. Returns
how many were deleted and how many reconciled ones were kept. Delete one
installment is the existing `DELETE /transactions/:id`. Deleting is for a
purchase entered by mistake; a purchase that happened and was then cancelled
is cancelled (section 8.1), so it stays on the record.

### 8.1 Cancel the purchase (INV-INSTALLMENT-004)

**Rule.** Cancelling a purchase marks every installment of the group that is
not `RECONCILED` as `VOID`. Nothing is deleted and no refund row is written:
the purchase stays in the register with no financial effect. A VOID row moves
no balance, counts in no budget, report or statement surface (each excludes it
through `LEDGER_MOVEMENT_PREDICATE` or its own VOID filter), and leaves
`pendingInstallments`, so available credit comes back by what was voided. A
`RECONCILED` installment is on a statement the person has settled and is kept
as it is.

**Name on screen.** "Cancel purchase" ("Cancelar compra"), an action of an
installment row (beside edit and delete) and of the group's detail. It is
offered only while at least one installment would be voided.

**Confirmation.** The action always confirms, with the counts from the
preview: "N installments will be voided". When reconciled installments exist
the dialog adds "M reconciled installments will be kept" and names them by
number and date ("1 of 5, 2026-11-14"); the confirm button repeats the count
("Void N installments"). Decision D9: a confirmation in both cases, the
reconciled warning only when there is one.

**How a voided installment looks.** As every VOID row does today
(`TransactionRow`): payee, date and amount struck through, the status cell
"Void" ("Anulada"). The "3 of 5" badge keeps its text, because the row is
still installment 3 of a purchase of 5; it sits outside the struck-through
text, muted, with the accessible name "Installment 3 of 5, void". The group's
detail lists every installment with its status, so a cancelled purchase reads
as "5 installments: 1 reconciled, 4 void".

**Balance of an installment already due.** For each row the cancel voids, the
balance moves by what the row contributed, `deletionBalanceEffect(row)` read
from the locked row before its status changes: a row dated on or before today
moves its account by `-amount` (the charge leaves the balance); a future-dated
row moved nothing and needs only the recompute its `needsRecalc` asks for. The
deltas of one account are summed with `sumMoney` at the account's money
precision and applied once through the atomic `updateBalance`; a
`needsRecalc` runs `recalculateCurrentBalance` for that account, inside the
transaction, as the single-row status path does for a future row. An
installment is an ordinary row with no transfer leg, mirror or split, so
INV-TRANSFER-001 has nothing to propagate; the cancel still asks
`assertVoidTransitionAllowedOnRow` per row so a future change that gave one a
leg would be refused, not voided alone.

**After the commit.** Nothing derived is recomputed inside the transaction.
After it commits, the cancel dispatches the net-worth recompute
(`triggerDebouncedRecalc`) for the card and records the history entry
(INV-CACHE-001); the client calls `invalidateBalanceCaches()` on the response.

**Undo.** One action-history entry for the whole cancel, in the shape the bulk
update records (`entityType: "bulk_transaction"`, `action: "bulk_update"`,
the voided rows' prior status in `beforeData`), built by the snapshot reader
the bulk update uses. The existing `undoBulkUpdate` then restores it: it
locks the rows, refuses under the strict reconciled lock, writes each prior
status back and recomputes the account's balance, so one Undo brings the
whole purchase back and Redo cancels it again. An installment deleted since
the cancel is skipped and the rest restored. An installment given a third
status since (neither VOID, which the cancel wrote, nor its prior status) makes
the whole Undo refuse with `UNDO_STATUS_CHANGED_SINCE` (409) and write nothing,
the existing rule of `undoBulkUpdate` (`shouldRestoreStatus`): leaving that one
row as it is would restore a purchase the person had partly changed by hand.
Undo is LIFO: after a later action, or after that refusal, the purchase is
restored one installment at a time from the status cell, which is the
ordinary VOID path.

**Endpoints.**

```text
GET  /transactions/installments/:groupId/cancel-preview
     -> { toVoid: [{ id, number, date, amount }], keptReconciled: [{ id, number, date, amount }],
          alreadyVoid: number, availableCreditAfter: number | null }
POST /transactions/installments/:groupId/cancel   { expectedVoidIds: uuid[] (ArrayMaxSize 99) }
     -> { voided: number, keptReconciled: number, alreadyVoid: number }
```

The preview and the commit decide the set through one function
(`planGroupCancel`, over the group's rows); the commit runs it again under
the row locks and refuses unless the set equals `expectedVoidIds`, so what the
dialog showed is what is voided.

**Other entry points that write VOID on an installment.** Verified 2026-12-12:
the single-row status endpoint (`PATCH /transactions/:id/status`), the row edit
(`PATCH /transactions/:id`, whose DTO carries `status`), the joint register's
status cell (both reach `applyStatusTransition`), and the bulk update's status
change. The assistant and MCP write no transaction status (no
`TransactionStatus` in their tools) and get no cancel tool in this stage.
Those routes void one or many installments individually, which stays allowed;
they are not a cancel and take no new refusal. What each must hold on an
installment row is the VOID rule itself, that the balance moves by exactly
the row's contribution, and the test matrix checks it per route. A finding
recorded, not fixed here: the bulk update reverses a VOID by a hand-written
per-account `SUM` (`handleStatusBalanceChanges` in
`backend/src/transactions/transaction-bulk-update.service.ts`) instead of
`deletionBalanceEffect`, without `roundMoney` and without the future-row
recompute; the cancel does not reuse that write for that reason.

**Numerical example.** The purchase of section 6.1 (limit 5,000.00, a single
purchase of -1,000.00, three installments of -400.00 due 2026-11-14,
2026-12-14 and 2027-01-14), no payments, installment 1 reconciled with its
statement. Cancelled on 2026-12-20:

| Figure | Before | After |
|---|---|---|
| Installment 1 (2026-11-14, reconciled) | -400.00 | kept, -400.00 |
| Installment 2 (2026-12-14, due) | -400.00 | VOID, balance +400.00 |
| Installment 3 (2027-01-14, future) | -400.00 | VOID, recompute only |
| currentBalance | -1,800.00 | -1,400.00 |
| pendingInstallments | -400.00 | 0.00 |
| availableCredit | 2,800.00 | 3,600.00 |
| Budget, December 2026 / January 2027 | -400.00 / -400.00 | 0.00 / 0.00 |
| Budget, November 2026 | -400.00 | -400.00 |
| After Undo | | every Before figure again |

## 9. Refusals (all 4xx, nothing written)

| Case | Code |
|---|---|
| Account is not a credit card | `installment_account_not_card` |
| Card lacks closing or due day | `installment_statement_days_missing` |
| Account closed | existing closed-account refusal |
| Total >= 0 (refund, zero) | `installment_not_a_purchase` |
| Count outside 2..99, list length differs | `installment_count_invalid` |
| Sum differs from the total | `installment_sum_mismatch` |
| An amount is zero, of the wrong sign or over precision | `installment_amount_invalid` |
| A date on or before the purchase's first closing (interval card: before the purchase), on create or on a date edit | `installment_date_before_statement` |
| Foreign-currency entry, splits, transfer | `installment_unsupported_entry` |
| Change account / convert / split an installment | `installment_structural_edit` |
| Group not found or not the user's | 404 |
| Cancel: no installment left to void (every one reconciled or already void) | `installment_cancel_nothing_to_void` (422) |
| Cancel: the set to void under the lock differs from `expectedVoidIds` (a reconcile, a status change or a delete committed since the preview) | `installment_cancel_changed` (409) |
| Cancel: the card is closed | existing closed-account status refusal (`assertStatusChangeAccountsOpen`) |

## 10. Client

- **Field.** Revised by the user on 2026-12-13, after seeing the screen:
  "Number of installments" ("Número de parcelas") right below the amount,
  always shown there on create, in normal mode on the user's own
  `CREDIT_CARD` account, whatever the amount; a two-digit `NumericInput`,
  default 1, which is a single purchase. There is no checkbox: the amount
  keeps its "Amount" label and its sign toggle, and its sign comes from the
  category as on any entry. Past 1 a help line says each installment can be
  edited later and the last absorbs the cents, and the plan is asked for an
  expense only; on a positive amount the field says installments are for a
  purchase and Confirm stays disabled. Hidden in transfer and split modes and
  on an edit. A foreign-currency entry shows one line saying why instead of
  the field (decision 4). On a card without closing and due days the field is
  disabled with a notice naming the missing setting and linking to the
  account edit.
- **Plan.** With more than 1, the form shows a summary (N x amount, first due
  date, total) and the editable list (one `DateInput` and one `CurrencyInput`
  per row), seeded from the preview endpoint and re-seeded when the total, the
  purchase date, the count or the account changes. The running sum and its
  difference from the total are shown; Confirm is disabled while they differ.
  The over-limit warning comes from the preview.
- **Register.** An installment row shows a "3 de 5" badge; its detail shows
  the purchase date.
- **Edit and delete.** Opening an installment row's edit or delete asks "Only
  this installment" or "All unreconciled installments of this purchase". The
  group delete's confirmation says it is for a purchase entered by mistake
  and points to "Cancel purchase" otherwise.
- **Cancel purchase.** The action, confirmation, row and badge of section
  8.1; a failed preview or commit is shown as a failed request with a retry,
  and a 409 re-reads the preview and asks again.
- **Writes** call `invalidateBalanceCaches()`.
- **Credit figures** read `availableCredit` from the account; no client
  arithmetic on the limit.
- Every string through `useTranslations` / `tr`, English first, pseudo-locale
  regenerated, every locale translated as the final commit.
- The user guide page for transactions and for credit card accounts, and their
  screenshots, change in the same PR (`website/README.md`).
- **Interval card** (section 3.3). The account form of a credit card offers
  "Installments are charged": with the monthly statement, or every N days. On an
  interval card the installment field needs no closing or due day, and the plan
  shows a "First charge" date, the purchase date by default.

## 11. Stage 2: described only, not built here

- **`budget_date` for single-payment purchases** (stage D, decided by the user
  on 2026-12-27). A single purchase on a card
  is dated on the purchase day, so the budget counts it in the month it was
  bought, not the month its statement is paid. A later change adds a
  `budget_date` (the statement due date, derived as in section 3 with N = 1)
  that the budget's actuals read in place of `transaction_date`; the register
  and the balance keep the purchase date.
- **"To pay in the coming months".** A screen listing, per future month, the
  installments (and later the single purchases by `budget_date`) due on each
  card, from the same rows `pendingInstallments` sums.
- **Installments to come beside net worth.** The net-worth surfaces show the
  installments still to come as a figure of their own, next to net worth and
  not subtracted from it (decision 6), from the same rows.

## 12. Missing data

- No limit: `availableCredit` is null and every surface says the limit is not
  set (the existing "Not set" label), never 0.
- No statement days: the installment field is disabled with the reason; the
  server refuses with `installment_statement_days_missing`.
- A failed preview request is shown as a failed request with a retry, never
  as an empty plan.

## 13. Concurrency

- Create: the account's balance-write lock is taken by the future-dated
  branch of each row's create; a close committed meanwhile is refused
  (INV-BALANCE-001). A retried create meets the unique index on
  `(installment_group_id, installment_number)` and answers with the existing
  group (idempotent by the index, not by a pre-check).
- Group edit and delete: row locks on the group, decisions read from the
  locked rows, so a reconcile that commits first keeps its row.
- Cancel: row locks on the group (`FOR UPDATE`, ascending id) before the
  set is decided, then the balance writes in the order the single-row status
  path takes them. A reconcile, status change or delete that commits between
  the preview and the commit changes the locked set and refuses the cancel
  with 409 before anything is written; a second cancel of the same group
  finds nothing to void and answers 422, so a retried request voids nothing
  twice.

## 14. Test matrix

| Claim | Test kind |
|---|---|
| Section 3.1, every row, plus a leap year | unit, `buildInstallmentPlan` |
| Section 4, every row | unit |
| Section 3.2: `closing(k)` per row; `statementCloseForDueDate` agrees with the plan except on the clamped pairs, and the clamped example is pinned | unit |
| Section 7.3, every figure, both columns (today's code fails the right column) | unit over `transferBalanceFloors`, integration over `loadTransferDestinations` and `getStatementCycle` |
| The spending breakdown and the register link list the same rows for a cycle holding an installment | integration plus frontend unit |
| An ordinary row dated on the closing day is in the closing statement on the panel and on the floor (D8) | unit, `computeStatementCycle` |
| A refusal of each section 9 row writes nothing | integration, reload after the 4xx |
| Group create is atomic: a failure on row k leaves no row | integration |
| Retried create with the same group id writes one group | integration |
| Section 6.1, every row, `today` injected before and on a due date | integration |
| Available credit is the same figure on `findAll`, `findOne`, `list_accounts` (assistant and MCP) | unit plus a source scan that no frontend file computes limit minus balance |
| Group delete keeps reconciled rows, reverses the rest | integration |
| Group edit skips reconciled rows | integration |
| Section 8.1 example, every figure, `today` injected; the reconciled row's status and amount untouched | integration |
| The cancel's balance delta per row equals `deletionBalanceEffect` of the locked row (past row moves, future row recomputes, VOID row skipped) | unit |
| Each cancel refusal of section 9 writes nothing: 422, 409 after a reconcile committed between preview and commit, closed card, another user's group | integration, reload after the 4xx |
| Two concurrent cancels of one group: one voids, the other answers 422, balances moved once | integration, two connections |
| The net-worth recompute and the history entry happen after the commit, never inside it | unit, call order against the transaction callback |
| One Undo restores every voided installment and the balance and available credit of the example; Redo voids them again; an installment deleted since the cancel is skipped and the rest restored; an installment given a third status since makes the Undo refuse with 409 and write nothing (the existing `undoBulkUpdate` rule, `shouldRestoreStatus`) | integration |
| Budget actuals, the statement panel and the suggested payment exclude the voided installments | integration |
| Every other route that voids an installment (status endpoint, row edit, joint register, bulk update) moves the balance by the row's contribution | integration per route |
| Cancel action: shown only with something to void; dialog counts; reconciled warning and names; `invalidateBalanceCaches()` on success; a 409 re-reads | frontend unit |
| Voided installment row: struck-through text, badge legible with its accessible name | frontend unit |
| Structural edits of an installment are refused on every route | unit per route |
| Form: field visibility per mode, sign, account type and statement days | frontend unit |
| Form: Confirm disabled on a sum mismatch, enabled when it matches | frontend unit |
| Form: over-limit warning shows and does not block | frontend unit |
| A negative available credit renders as a negative figure with the over-limit or outdated-limit warning and its link, never as zero | frontend unit |
| An installment created by a rule-matching payee takes the rule's descriptive actions; a structural action is skipped with `structural_not_allowed_for_installment` | unit, rules applier |
| A rule with `request_ai_review` asks for one review per purchase: on installment 1 only, skipped on 2 to N with `ai_review_first_installment_only` | unit, rules applier, plus an integration count of review requests for a 3-installment create |
| Net worth on the purchase day is unchanged; each installment enters the monthly series on its due date | integration |
| Creating a 3-installment purchase end to end | Playwright |
| Cancelling it with one installment reconciled, then Undo | Playwright |
