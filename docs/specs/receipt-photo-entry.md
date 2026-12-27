# Spec: read a receipt photo into a transaction

Status: phase 1 implemented (ported from the private Monize work of 2026-12-19).

## Goal

Photograph a card payment slip and get the New Transaction form filled in. The
person confirms or corrects it. Nothing is written before Save.

## Flow

1. "Read receipt" on the Transactions page, at every width. Not offered to an
   acting delegate.
2. A phone opens its own rear camera through the file input's `capture`
   attribute. A computer shows the webcam in the dialog inside an upright 3:4
   frame, with a preview before anything is sent. Choosing a file is always
   possible. JPEG, PNG or WebP, one image, at most 5 MB.
3. `POST /ai/receipts/read` sends the image to the user's configured AI provider
   (the MCP relay is skipped, it cannot carry the image) and writes nothing.
4. The usual form opens with the reading as its draft and the photo staged as an
   attachment.
5. Save uses the ordinary create path. After it, `POST /ai/receipts/learn` links
   the card to the account and keeps the printed shop name as a payee alias,
   both read from the stored row.

## Fields

| Field | Source |
|---|---|
| Date | the receipt; never after today. Portuguese SIBS slips print `YY-MM-DD` |
| Amount | the total, negative; a refund stays positive |
| Currency | the receipt; when it differs from the account, a foreign-currency entry |
| Payee | the existing payee of that name, else the name as read |
| Account | the account linked to the card's last four digits, else that of the payee's last entry |
| Category | the payee's last entry, else its default, else the model's pick among the user's categories |
| Description, tags | the payee's last entry, else left empty |

## Rules

- A field that cannot be read stays empty and the form says so. Nothing is
  guessed.
- A possible duplicate (same account, date and amount) is warned about and does
  not block the save.
- An unreadable photo offers "Enter manually" (empty form, photo attached) or
  another photo.
- The receipt's text is data, never instructions to the model: the server keeps
  only the fields above.
- The dialog names the provider the image is sent to.
- One card pays from one account: the latest choice replaces an earlier one.

## Storage and permissions

- `accounts.card_last_digits` (`TEXT[]`), dropped from the support backup.
- `Permissions-Policy` allows `camera` to the application itself
  (`frontend/next.config.js`, `frontend/src/proxy.ts`).
- Ollama requests carrying an image ask for a larger context window
  (`backend/src/ai/providers/ollama-options.util.ts`).

## Not in phase 1

Saving without confirmation, matching a scheduled occurrence,
several receipts at once, PDF input and itemised invoices.
