# Duplicate and out-of-order Razorpay webhooks: idempotency that holds

Your handler fulfilled an order twice. Or a `subscription.cancelled` arrived
after the customer re-subscribed and locked them out. Both are the same root
cause: webhook delivery is **at-least-once and unordered**, and the handler
assumed exactly-once, in-order.

Razorpay's webhook model, from its documentation
([Validate and Test Webhooks](https://razorpay.com/docs/webhooks/validate-test),
[All Webhook Events](https://razorpay.com/docs/webhooks/all)):

- The same event can be delivered more than once — that's expected behaviour,
  not an error.
- Non-2xx responses (and timeouts) are retried, so a slow handler that
  actually processed the event will see it again.
- Events may not arrive in the order they occurred.

Your handler must produce the same end state whether it sees an event once,
three times, or after a later event already arrived. Three layers do that.

## Layer 1: dedupe on the event ID

Every delivery carries an `x-razorpay-event-id` header, unique per event;
retries of the same event share it. Record it under a unique constraint —
the database, not your code, decides who wins a race between two retries:

```sql
create table processed_webhook_events (
  event_id    text primary key,
  event_type  text not null,
  received_at timestamptz not null default now()
);
```

```js
// After signature verification on the raw body (see the signature guide):
const { rowCount } = await db.query(
  `insert into processed_webhook_events (event_id, event_type)
   values ($1, $2) on conflict (event_id) do nothing`,
  [req.get("x-razorpay-event-id"), event.event]
);
if (rowCount === 0) return res.sendStatus(200); // duplicate — ack and stop
```

Key on the **event**, not the payment. One payment legitimately produces
several different events (`payment.authorized`, `payment.captured`,
`order.paid`); deduping on `pay_…` drops real events. Insert the claim in
the same transaction as the work it triggers, so a crash doesn't turn a
retry into a permanent skip — or a double-apply.

## Layer 2: make the business effect idempotent too

Event-ID dedupe stops exact duplicates. It does not stop two *different*
events describing the same fact: a renewal can produce both
`payment.captured` and `subscription.charged`, each with its own event ID,
both carrying the same payment ID. Key every side effect on the business
identifier:

- One fulfilment per order: unique constraint on `fulfilments(order_id)`.
- One access extension per charge: unique constraint on
  `subscription_charges(payment_id)`.
- Pick **one** event type as the trigger for each effect, and ignore the
  others for that effect.

## Layer 3: guard state transitions against stale events

Out-of-order delivery means an older event can arrive after a newer one.
Never blindly overwrite state with whatever arrived last:

- Transition only from valid predecessor states
  (`update subscriptions set status='halted' where id=$1 and status='pending'`).
- Store the event's `created_at` and ignore state changes older than the
  last applied one for that subscription.
- A terminal state (`cancelled`, `completed`) must not be resurrected by a
  late `subscription.charged` from before the cancellation — check
  timestamps and current state, and reconcile against the API when in doubt.

## Acknowledge fast, process safely

Verify the signature, record the event, return 2xx quickly, and do heavy
work after (or from the recorded row). A handler that does fulfilment,
invoicing, and email inline risks timing out, being retried, and doing it
all again — Layers 1–2 make that survivable, but fast acks make it rare.

## Test it before Razorpay does

Replay the same signed event three times; send `subscription.halted` before
`subscription.pending`; send a stale `cancelled` after re-activation.
Assert one fulfilment, one charge record, correct final state. The free
[signature tester](../index.html#tools) verifies payloads in your browser;
the MandateLab replay/idempotency harness (in validation) automates the
duplicate/out-of-order sequences against your local handler.

---

*MandateLab is an independent developer tool, not affiliated with Razorpay.
Based on Razorpay's published documentation — check the linked pages for
current behaviour. Want the harness built?
[Join the waitlist](../index.html#waitlist).*
