"use strict";
/**
 * GST split math for SaaS pricing. Arithmetic only — not tax advice.
 * Confirm rate, place-of-supply, and registration obligations with your CA.
 *
 * All money values are in rupees (numbers, may be fractional paise before
 * rounding). Use round2() at display/invoice boundaries; for invoicing,
 * round per your accountant's policy and keep totals consistent.
 */

function round2(n) {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/**
 * Split a price into base + GST components.
 * @param {object} args
 * @param {number} args.amount        Price in rupees.
 * @param {boolean} [args.inclusive]  true if amount already includes GST.
 * @param {number} [args.rate]        GST rate percent, e.g. 18.
 * @param {boolean} [args.intraState] true → CGST+SGST, false → IGST.
 * @returns {{base:number, gst:number, cgst:number, sgst:number, igst:number, total:number}}
 */
function splitGst({ amount, inclusive = true, rate = 18, intraState = true }) {
  if (!(amount >= 0)) throw new TypeError("amount must be a non-negative number");
  if (!(rate >= 0)) throw new TypeError("rate must be a non-negative number");
  const base = inclusive ? amount / (1 + rate / 100) : amount;
  const gst = base * (rate / 100);
  return {
    base: round2(base),
    gst: round2(gst),
    cgst: intraState ? round2(gst / 2) : 0,
    sgst: intraState ? round2(gst / 2) : 0,
    igst: intraState ? 0 : round2(gst),
    total: round2(base + gst),
  };
}

/**
 * Net received after gateway fee + GST charged on the fee.
 * Defaults model a 2% fee + 18% GST on fee = 2.36% effective — check your plan.
 * @param {object} args
 * @param {number} args.total     Amount the customer pays (fee is charged on this).
 * @param {number} [args.feePct]  Gateway fee percent before GST on fee.
 * @param {number} [args.feeGstPct] GST percent applied to the fee.
 * @returns {{fee:number, feeGst:number, net:number}}
 */
function netAfterGatewayFee({ total, feePct = 2, feeGstPct = 18 }) {
  const fee = total * (feePct / 100);
  const feeGst = fee * (feeGstPct / 100);
  return { fee: round2(fee), feeGst: round2(feeGst), net: round2(total - fee - feeGst) };
}

module.exports = { round2, splitGst, netAfterGatewayFee };
