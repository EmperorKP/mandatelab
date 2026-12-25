"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const {
  hmacHex, verifyWebhookSignature, diagnoseWebhookSignature, verifyCheckoutSignature,
} = require("../webhook");

test("HMAC-SHA256 known vector", () => {
  // Widely published vector: key "key", message "The quick brown fox…"
  assert.equal(
    hmacHex("key", "The quick brown fox jumps over the lazy dog"),
    "f7bc83f430538424b13298e6aa6fb143ef4d59a14946175997479dbc2d1a3cd8");
});

const BODY = '{"event":"subscription.charged","payload":{"subscription":{"entity":{"id":"sub_demo123","status":"active"}}}}';
const SECRET = "whsec_demo_secret";
const SIG = "42079295dd8fa774e4718b1000b4549d941bdc664bbb6114cea6cfc4a44bc036";

test("webhook fixture verifies (string and Buffer)", () => {
  assert.equal(verifyWebhookSignature(BODY, SIG, SECRET), true);
  assert.equal(verifyWebhookSignature(Buffer.from(BODY), SIG, SECRET), true);
});

test("wrong secret / tampered body / missing inputs fail", () => {
  assert.equal(verifyWebhookSignature(BODY, SIG, "whsec_other"), false);
  assert.equal(verifyWebhookSignature(BODY.replace("active", "halted"), SIG, SECRET), false);
  assert.equal(verifyWebhookSignature("", SIG, SECRET), false);
  assert.equal(verifyWebhookSignature(BODY, "", SECRET), false);
  assert.equal(verifyWebhookSignature(BODY, SIG, ""), false);
});

test("diagnosis catches re-stringified and whitespace traps", () => {
  const pretty = JSON.stringify(JSON.parse(BODY), null, 2);
  assert.equal(diagnoseWebhookSignature(BODY, SIG, SECRET), "match");
  // Signature was made over compact body; server verified pretty version:
  assert.equal(diagnoseWebhookSignature(pretty, SIG, SECRET), "restringified-compact");
  // Signature made over pretty body; compact pasted:
  const prettySig = hmacHex(SECRET, pretty);
  assert.equal(diagnoseWebhookSignature(BODY, prettySig, SECRET), "restringified-pretty");
  assert.equal(diagnoseWebhookSignature("  " + BODY + "\n", SIG, SECRET), "whitespace");
  assert.equal(diagnoseWebhookSignature("not json", SIG, SECRET), "not-json");
  assert.equal(diagnoseWebhookSignature(BODY, "0".repeat(64), SECRET), "mismatch");
});

test("checkout signature: order|payment with key secret", () => {
  const sig = hmacHex("key_secret_demo", "order_demo123|pay_demo456");
  assert.equal(verifyCheckoutSignature({
    orderId: "order_demo123", paymentId: "pay_demo456", signature: sig, keySecret: "key_secret_demo",
  }), true);
  // Flipped fields must fail:
  assert.equal(verifyCheckoutSignature({
    orderId: "pay_demo456", paymentId: "order_demo123", signature: sig, keySecret: "key_secret_demo",
  }), false);
  // Webhook secret is not the key secret:
  assert.equal(verifyCheckoutSignature({
    orderId: "order_demo123", paymentId: "pay_demo456", signature: sig, keySecret: SECRET,
  }), false);
});
