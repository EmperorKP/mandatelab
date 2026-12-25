# mandatelab-lite

Free, dependency-free utilities from [MandateLab](../index.html) — a local-first
Razorpay webhook + UPI AutoPay subscription-lifecycle test toolkit (in validation).
Not affiliated with Razorpay. Not tax/legal advice.

## Install

No dependencies. Node ≥ 18. Copy the folder or, once published, `npm i mandatelab-lite`.

## Webhook signature verification

```js
const { verifyWebhookSignature, diagnoseWebhookSignature } = require("mandatelab-lite");

// Express: capture the RAW body on the webhook route — verify, then parse.
app.post("/webhooks/razorpay", express.raw({ type: "*/*" }), (req, res) => {
  const signature = req.get("x-razorpay-signature");
  if (!verifyWebhookSignature(req.body, signature, process.env.RAZORPAY_WEBHOOK_SECRET)) {
    // In tests/logs (never log the secret):
    console.warn("webhook rejected:", diagnoseWebhookSignature(req.body, signature, process.env.RAZORPAY_WEBHOOK_SECRET));
    return res.status(400).send("invalid signature");
  }
  const event = JSON.parse(req.body.toString("utf8"));
  // Dedupe on req.get("x-razorpay-event-id") before fulfilling. See guides/.
  res.sendStatus(200);
});
```

Two signatures, two secrets — don't mix them:

| | Signed message | Secret | Where it arrives |
|---|---|---|---|
| Webhook | raw request body | webhook secret (you set it) | `x-razorpay-signature` header |
| Checkout | `order_id\|payment_id` | key secret | `razorpay_signature` in browser handler |

```js
const { verifyCheckoutSignature } = require("mandatelab-lite");
const ok = verifyCheckoutSignature({
  orderId: storedOrderId,          // from YOUR DB, not the browser
  paymentId: req.body.razorpay_payment_id,
  signature: req.body.razorpay_signature,
  keySecret: process.env.RAZORPAY_KEY_SECRET,
});
```

## GST split

```js
const { splitGst, netAfterGatewayFee } = require("mandatelab-lite");

splitGst({ amount: 1180, inclusive: true, rate: 18, intraState: true });
// { base: 1000, gst: 180, cgst: 90, sgst: 90, igst: 0, total: 1180 }

netAfterGatewayFee({ total: 1180 }); // 2% fee + 18% GST on fee by default
// { fee: 23.6, feeGst: 4.25, net: 1152.15 }
```

Arithmetic only — confirm rate/place-of-supply/registration with your CA, and
your actual gateway fee with your Razorpay plan.

## Tests

```sh
npm test   # node --test, no dependencies
```

Includes a published HMAC-SHA256 known vector and a fixed webhook fixture
(body + secret → expected signature), so correctness is provable offline.

## Licence

MIT (proposed — KP to confirm before publishing).
