"use strict";
/**
 * Razorpay signature verification, no dependencies.
 *
 * Two different signatures, two different secrets — do not mix them up:
 *  - Webhook:  HMAC-SHA256(webhookSecret, rawRequestBody)
 *              delivered in the `x-razorpay-signature` header.
 *              The body MUST be the raw bytes received. If your framework
 *              parsed the JSON and you re-stringify it, the bytes change
 *              and verification fails. Razorpay docs: "Do not parse or cast
 *              the webhook request body."
 *              https://razorpay.com/docs/webhooks/validate-test
 *  - Checkout: HMAC-SHA256(keySecret, `${orderId}|${paymentId}`)
 *              returned to the browser as `razorpay_signature`.
 *              Use the order_id from YOUR server/DB, not the browser's copy.
 */
const crypto = require("node:crypto");

function hmacHex(secret, message) {
  return crypto.createHmac("sha256", secret).update(message).digest("hex");
}

function timingSafeEqualHex(a, b) {
  const ba = Buffer.from(String(a).toLowerCase());
  const bb = Buffer.from(String(b).toLowerCase().trim());
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

/**
 * @param {Buffer|string} rawBody  Raw request body exactly as received.
 * @param {string} signature       Value of the x-razorpay-signature header.
 * @param {string} webhookSecret   Secret configured on the webhook (not the API key secret).
 * @returns {boolean}
 */
function verifyWebhookSignature(rawBody, signature, webhookSecret) {
  if (!rawBody || !signature || !webhookSecret) return false;
  return timingSafeEqualHex(hmacHex(webhookSecret, rawBody), signature);
}

/**
 * Diagnose why a webhook signature failed. Returns one of:
 *  "match" | "restringified-compact" | "restringified-pretty" |
 *  "whitespace" | "not-json" | "mismatch"
 * Useful in logs/tests — never log the secret itself.
 */
function diagnoseWebhookSignature(rawBody, signature, webhookSecret) {
  const body = Buffer.isBuffer(rawBody) ? rawBody.toString("utf8") : String(rawBody);
  if (verifyWebhookSignature(body, signature, webhookSecret)) return "match";
  if (body !== body.trim() && verifyWebhookSignature(body.trim(), signature, webhookSecret))
    return "whitespace";
  let parsed;
  try { parsed = JSON.parse(body); } catch { return "not-json"; }
  if (timingSafeEqualHex(hmacHex(webhookSecret, JSON.stringify(parsed)), signature))
    return "restringified-compact";
  if (timingSafeEqualHex(hmacHex(webhookSecret, JSON.stringify(parsed, null, 2)), signature))
    return "restringified-pretty";
  return "mismatch";
}

/**
 * @param {{orderId: string, paymentId: string, signature: string, keySecret: string}} args
 *        orderId must come from your server/DB.
 * @returns {boolean}
 */
function verifyCheckoutSignature({ orderId, paymentId, signature, keySecret }) {
  if (!orderId || !paymentId || !signature || !keySecret) return false;
  return timingSafeEqualHex(hmacHex(keySecret, `${orderId}|${paymentId}`), signature);
}

module.exports = {
  hmacHex,
  timingSafeEqualHex,
  verifyWebhookSignature,
  diagnoseWebhookSignature,
  verifyCheckoutSignature,
};
