# Subscription pending, then halted: the UPI AutoPay mandate lifecycle

A customer subscribed, the first charge worked, and a month later they're
locked out while your dashboard shows a state you never designed for:
`halted`. This is the Razorpay subscription lifecycle doing exactly what it
documents — the bug is usually that the integration only handled the happy
path.

## The states that matter

From Razorpay's subscription states documentation
([Subscriptions States](https://tfs.np.razorpay.in/docs/payments/subscriptions/states),
[webhook events](https://razorpay.com/docs/webhooks/all)):

- **`created`** — subscription exists, authentication not completed. With an
  immediate start date it stays `created` until the first charge, then moves
  straight to `active`.
- **`authenticated`** — customer completed the authentication transaction
  (mandate registration for UPI AutoPay / e-mandate for cards); billing
  hasn't started yet (trial or future start).
- **`active`** — billing cycle has started; charges are attempted each cycle.
  `subscription.charged` fires on each successful charge.
- **`pending`** — an auto-charge failed. Razorpay keeps retrying while the
  subscription is in this state (`subscription.pending` fires, and fires
  again if a retry fails).
- **`halted`** — all retries exhausted. This is the state that surprises
  people, below.
- **`cancelled` / `completed`** — terminal. Cancelled cannot be restarted;
  completed means the plan's cycles are done.

## What "halted" actually does

Two documented behaviours cause most of the damage:

1. **Invoices keep generating, charges stop.** When a subscription moves
   from `pending` to `halted`, invoices continue to be generated per billing
   cycle, but no auto-charge is attempted.
2. **Recovery doesn't backfill.** The subscription returns to `active` when
   the customer changes their payment method and a charge succeeds — but
   *previous charges are not re-attempted*. Only future cycles charge
   automatically.

So a halted customer who fixes their mandate next month does not
automatically pay the missed month. If your access logic keys off "latest
invoice paid", you will either lock out a paying customer or grant free
months. Decide explicitly: forgive the gap, collect it manually, or start a
fresh subscription — and encode that decision, don't discover it.

## Why mandates fail in the first place

UPI AutoPay and card e-mandates are bank-side authorisations, not just a
saved payment method. Authentication can fail or never complete, mandates
can be revoked by the customer in their banking/UPI app, balances can be
insufficient at debit time, and higher-value mandates carry additional
authentication requirements under RBI's e-mandate framework. Your
integration cannot prevent these; it can only react correctly:

- Treat `subscription.pending` as a dunning trigger (email/WhatsApp the
  customer to fix their payment method) — don't wait for `halted`.
- Keep access during `pending` if your policy allows a grace period, and
  define the exact day access ends.
- On `subscription.halted`, stop expecting automatic recovery; prompt the
  customer to update their payment method, and handle the missed-cycle
  question above.
- On `subscription.activated` from pending/halted, remember only subsequent
  invoices will be charged.

## Store Razorpay's state, don't derive your own

Don't compute "active because 7 days passed". Persist the status Razorpay
sends via webhooks, guard transitions (a stale `cancelled` arriving after a
new subscription started must not overwrite it — see the
[idempotency guide](duplicate-out-of-order-razorpay-webhooks-idempotency.md)),
and reconcile periodically against the API for events you may have missed
entirely.

## Test the unhappy paths before production does

You cannot wait a month to see a halt. Simulate it: signed
`subscription.pending` → `subscription.halted` → `subscription.activated`
fixtures against your handler, and assert access, dunning, and invoice
behaviour at each step. The free [signature tester](../index.html#tools)
verifies individual payloads in your browser today; the MandateLab kit's
lifecycle simulator (in validation) steps the whole sequence locally.

---

*MandateLab is an independent developer tool, not affiliated with Razorpay.
Based on Razorpay's published documentation — check the linked pages for
current behaviour. Want the simulator built?
[Join the waitlist](../index.html#waitlist).*
