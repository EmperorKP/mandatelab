# Razorpay webhook signature verification failing? It's probably the raw body

Your webhook endpoint receives the event, your secret looks right, and
verification still returns false. In most integrations this is not a Razorpay
problem and not a crypto problem. It's a bytes problem: **you verified a
different string than the one Razorpay signed.**

## How Razorpay signs webhooks

When a webhook has a secret configured, Razorpay sends an
`X-Razorpay-Signature` header with every delivery. The value is:

```
HMAC-SHA256(key = webhook_secret, message = raw_request_body)  →  hex
```

Nothing else goes into it — no timestamp, no URL. Razorpay's docs state it
plainly, in bold: **do not parse or cast the webhook request body** while
generating the signature at your end; pass the raw webhook request body.
([Razorpay: Validate and Test Webhooks](https://razorpay.com/docs/webhooks/validate-test))

## The raw-body trap

HMAC signs bytes, not objects. The failure sequence looks like this:

1. `express.json()` (or your framework's body parser) runs first.
2. Your handler gets a parsed object.
3. You `JSON.stringify()` it to verify.
4. Key order, whitespace, escaped characters, or number formatting differ
   from the bytes Razorpay sent.
5. Signature mismatch — forever, no matter how correct the secret is.

The fix is ordering: **capture raw bytes → verify → then parse.**

```js
// Express — raw body only on the webhook route
const crypto = require("node:crypto");

function isValid(rawBody, signature, webhookSecret) {
  const expected = crypto.createHmac("sha256", webhookSecret)
    .update(rawBody) // Buffer, untouched
    .digest("hex");
  const a = Buffer.from(expected), b = Buffer.from(signature || "");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

app.post("/webhooks/razorpay", express.raw({ type: "*/*" }), (req, res) => {
  if (!isValid(req.body, req.get("x-razorpay-signature"), process.env.RAZORPAY_WEBHOOK_SECRET)) {
    return res.status(400).send("invalid signature");
  }
  const event = JSON.parse(req.body.toString("utf8")); // parse only after verify
  // ... dedupe + handle (see the idempotency guide)
  res.sendStatus(200);
});
```

In Next.js App Router, read `await req.text()` first, verify against that
string, then `JSON.parse` it. Never `await req.json()` first and re-stringify.

## The other classic: wrong secret

Razorpay has two signatures and two secrets, and they are not interchangeable:

| | Signed message | Secret | Arrives as |
|---|---|---|---|
| Webhook | raw request body | **webhook secret** — a string *you* choose when creating the webhook | `X-Razorpay-Signature` header |
| Checkout | `order_id + "\|" + razorpay_payment_id` | **key secret** from your API keys | `razorpay_signature` in the browser handler |

If you're verifying a webhook with your API key secret, it will never match.
If you're verifying a Checkout signature against the webhook body, same.
For Checkout, also use the `order_id` from your own server/DB — Razorpay's
docs explicitly say not to trust the one returned to the browser.

Two more checks worth doing before you blame the code:

- **Rotated secret:** if you changed the webhook secret, older deliveries and
  retries were signed with the old one. Razorpay's docs call this out.
- **No secret configured:** a webhook created without a secret is delivered
  without the signature header at all. Set one.

## Debug it in the browser

Paste the raw body, webhook secret, and header into the free
[signature tester](../index.html#tools) — it runs entirely in your browser
(WebCrypto), sends nothing anywhere, and if the signature matches a
re-stringified version of your JSON instead of the raw body, it tells you
that's the bug. There's a self-test fixture with a known expected signature
so you can prove the tool itself is correct first.

---

*MandateLab is an independent developer tool, not affiliated with Razorpay.
This guide is based on Razorpay's published documentation; behaviour can
change — check the linked docs. The full kit (signed fixtures, lifecycle
simulator, replay harness) is in validation: [join the waitlist](../index.html#waitlist)
if you want it built.*
