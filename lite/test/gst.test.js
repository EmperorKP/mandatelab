"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { splitGst, netAfterGatewayFee } = require("../gst");

test("inclusive 18% intra-state: ₹1,180 → base ₹1,000, CGST/SGST ₹90 each", () => {
  assert.deepEqual(splitGst({ amount: 1180, inclusive: true, rate: 18, intraState: true }),
    { base: 1000, gst: 180, cgst: 90, sgst: 90, igst: 0, total: 1180 });
});

test("exclusive 18% inter-state: ₹1,000 → IGST ₹180, total ₹1,180", () => {
  assert.deepEqual(splitGst({ amount: 1000, inclusive: false, rate: 18, intraState: false }),
    { base: 1000, gst: 180, cgst: 0, sgst: 0, igst: 180, total: 1180 });
});

test("inclusive ₹999 at 18% splits and re-adds within a paisa", () => {
  const r = splitGst({ amount: 999, inclusive: true, rate: 18, intraState: true });
  assert.equal(r.base, 846.61);
  assert.equal(r.gst, 152.39);
  assert.equal(r.cgst + r.sgst, 152.38); // per-component rounding; documented
  assert.equal(r.total, 999);
});

test("zero rate and zero amount", () => {
  assert.deepEqual(splitGst({ amount: 500, inclusive: true, rate: 0 }),
    { base: 500, gst: 0, cgst: 0, sgst: 0, igst: 0, total: 500 });
  assert.equal(splitGst({ amount: 0 }).total, 0);
  assert.throws(() => splitGst({ amount: -1 }), TypeError);
});

test("net after 2% fee + 18% GST on fee (2.36% effective)", () => {
  assert.deepEqual(netAfterGatewayFee({ total: 1000 }),
    { fee: 20, feeGst: 3.6, net: 976.4 });
  assert.deepEqual(netAfterGatewayFee({ total: 1180, feePct: 2, feeGstPct: 18 }),
    { fee: 23.6, feeGst: 4.25, net: 1152.15 });
});
