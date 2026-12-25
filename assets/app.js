"use strict";
/* MandateLab Week 1 — all logic client-side. No network calls, no storage of
   secrets or emails. Waitlist form is a labelled local demo (see TODO in HTML). */

const $ = (id) => document.getElementById(id);
const enc = new TextEncoder();

async function hmacHex(secret, message) {
  const key = await crypto.subtle.importKey(
    "raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(message));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function timingSafeEqualHex(a, b) {
  a = String(a).toLowerCase(); b = String(b).toLowerCase().trim();
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
function showResult(el, ok, verdict, lines) {
  el.className = "result show " + (ok ? "ok" : "bad");
  el.innerHTML = "";
  const v = document.createElement("p"); v.className = "verdict"; v.textContent = verdict; el.appendChild(v);
  for (const line of lines) {
    const p = document.createElement("p");
    if (line.code) { const c = document.createElement("code"); c.textContent = line.code; p.appendChild(c); }
    else p.textContent = line;
    el.appendChild(p);
  }
}

/* ---- signature tool ---- */
let mode = "webhook";
function setMode(next) {
  mode = next;
  $("mode-webhook").setAttribute("aria-pressed", String(next === "webhook"));
  $("mode-checkout").setAttribute("aria-pressed", String(next === "checkout"));
  $("webhook-fields").hidden = next !== "webhook";
  $("checkout-fields").hidden = next !== "checkout";
  $("sig-result").className = "result";
}
$("mode-webhook").addEventListener("click", () => setMode("webhook"));
$("mode-checkout").addEventListener("click", () => setMode("checkout"));

const FIXTURE = {
  body: '{"event":"subscription.charged","payload":{"subscription":{"entity":{"id":"sub_demo123","status":"active"}}}}',
  secret: "whsec_demo_secret",
  signature: "42079295dd8fa774e4718b1000b4549d941bdc664bbb6114cea6cfc4a44bc036",
};
$("selftest-btn").addEventListener("click", () => {
  setMode("webhook");
  $("wh-body").value = FIXTURE.body;
  $("wh-secret").value = FIXTURE.secret;
  $("wh-sig").value = FIXTURE.signature;
  showResult($("sig-result"), true, "Self-test fixture loaded.",
    ["Now click Verify — it should match. Then pretty-print the body (add newlines/indentation) and verify again to see the raw-body diagnosis."]);
});

$("verify-btn").addEventListener("click", async () => {
  const out = $("sig-result");
  try {
    if (mode === "webhook") {
      const body = $("wh-body").value, secret = $("wh-secret").value, sig = $("wh-sig").value.trim();
      if (!body || !secret || !sig)
        return showResult(out, false, "Missing input.", ["Paste the raw body, webhook secret, and X-Razorpay-Signature header."]);
      const expected = await hmacHex(secret, body);
      if (timingSafeEqualHex(expected, sig))
        return showResult(out, true, "✓ Signature matches the raw body.",
          ["This payload is authentic for this webhook secret. Expected signature:", { code: expected }]);
      const lines = ["Expected signature for the body exactly as pasted:", { code: expected }];
      // Diagnose the classic traps (whitespace first: trimmed body may equal compact JSON).
      if (body !== body.trim() &&
          timingSafeEqualHex(await hmacHex(secret, body.trim()), sig)) {
        lines.push("Diagnosis: the signature matches the body with leading/trailing whitespace trimmed. Check for copy/paste whitespace.");
        return showResult(out, false, "✗ Mismatch — whitespace around the body.", lines);
      }
      try {
        const parsed = JSON.parse(body);
        for (const [label, variant] of [
          ["compact re-stringified JSON", JSON.stringify(parsed)],
          ["pretty-printed (2-space) JSON", JSON.stringify(parsed, null, 2)],
        ]) {
          if (variant !== body && timingSafeEqualHex(await hmacHex(secret, variant), sig)) {
            lines.push(`Diagnosis: the signature matches ${label}, not the raw body. ` +
              "Something parsed and re-serialised the payload before signing/verifying. " +
              "Verify against the raw bytes your server received, then parse.");
            return showResult(out, false, "✗ Mismatch — wrong bytes were signed.", lines);
          }
        }
      } catch { lines.push("Note: the body is not valid JSON. Webhook bodies are JSON — check for truncation or copy errors."); }
      lines.push("Other common causes: using the API key secret instead of the webhook secret, " +
        "a rotated webhook secret, or verifying a Checkout payment signature here (use the other tab).");
      return showResult(out, false, "✗ Signature does not match.", lines);
    }
    const order = $("co-order").value.trim(), payment = $("co-payment").value.trim(),
          secret = $("co-secret").value, sig = $("co-sig").value.trim();
    if (!order || !payment || !secret || !sig)
      return showResult(out, false, "Missing input.", ["Fill order_id, razorpay_payment_id, key secret, and razorpay_signature."]);
    const expected = await hmacHex(secret, `${order}|${payment}`);
    if (timingSafeEqualHex(expected, sig))
      return showResult(out, true, "✓ Checkout signature matches.",
        [`HMAC-SHA256(key_secret, "${order}|${payment}")`, { code: expected }]);
    const flipped = await hmacHex(secret, `${payment}|${order}`);
    const lines = ["Expected signature:", { code: expected }];
    if (timingSafeEqualHex(flipped, sig))
      lines.push("Diagnosis: the signature matches payment_id|order_id — the fields are flipped. Razorpay signs order_id first.");
    lines.push("Also check: order_id must be the one from your server/DB (not the browser's copy), " +
      "and the secret must be the key secret — webhook signatures use a different secret and the raw body (other tab).");
    return showResult(out, false, "✗ Signature does not match.", lines);
  } catch (err) {
    showResult(out, false, "Could not compute.", [String(err && err.message || err)]);
  }
});

/* ---- GST calculator ---- */
const inr = (n) => "₹" + n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
function gstCalc() {
  const amount = parseFloat($("gst-amount").value) || 0;
  const inclusive = $("gst-mode").value === "inclusive";
  const rate = parseFloat($("gst-rate").value) || 0;
  const intra = $("gst-supply").value === "intra";
  const feePct = parseFloat($("gst-fee").value) || 0;
  const feeGstPct = parseFloat($("gst-fee-gst").value) || 0;
  const base = inclusive ? amount / (1 + rate / 100) : amount;
  const gst = base * rate / 100;
  const total = base + gst;
  const fee = total * feePct / 100;
  const feeGst = fee * feeGstPct / 100;
  const net = total - fee - feeGst;
  const rows = [
    ["Base price (ex-GST)", inr(base)],
    ...(intra
      ? [["CGST (" + rate / 2 + "%)", inr(gst / 2)], ["SGST (" + rate / 2 + "%)", inr(gst / 2)]]
      : [["IGST (" + rate + "%)", inr(gst)]]),
    ["Customer pays", inr(total)],
    [`Gateway fee (${feePct}% of amount paid)`, "− " + inr(fee)],
    [`GST on fee (${feeGstPct}%)`, "− " + inr(feeGst)],
  ];
  $("gst-out").innerHTML =
    rows.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join("") +
    `<tr class="total"><td>You receive (before remitting GST)</td><td>${inr(net)}</td></tr>` +
    `<tr><td style="color:var(--muted)">Of which GST to remit (if registered)</td><td style="color:var(--muted)">${inr(gst)}</td></tr>`;
}
for (const id of ["gst-amount", "gst-mode", "gst-rate", "gst-supply", "gst-fee", "gst-fee-gst"])
  $(id).addEventListener("input", gstCalc);
gstCalc();

/* ---- waitlist: local demo only, sends/stores nothing ---- */
$("wl-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const email = $("wl-email").value.trim();
  const msg = $("wl-msg");
  msg.className = "wl-msg show";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    msg.textContent = "That doesn't look like an email address — check it and try again. (Nothing was sent or stored.)";
    return;
  }
  msg.textContent = "Local preview only: the waitlist provider isn't connected yet, so this email was " +
    "not sent or stored anywhere. Once KP approves a free provider, this form will actually record signups.";
});
