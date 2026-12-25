# MandateLab

Test Razorpay subscriptions like production — on localhost.

Free, local-first developer tools for the hard parts of Razorpay integration:

- **Webhook signature tester** — client-side HMAC-SHA256 verification with diagnosis of the raw-body trap. Your secret never leaves your browser.
- **GST pricing calculator for SaaS** — inclusive/exclusive pricing, CGST+SGST vs IGST, net after gateway fees.
- **Guides** — signature verification failures, pending/halted UPI AutoPay subscriptions, duplicate and out-of-order webhook idempotency.
- **Lite utilities** (`lite/`) — dependency-free Node webhook verifier/diagnoser and GST helpers, with tests.

A paid kit with signed event fixtures, a full subscription-lifecycle simulator, and copy-in Next.js/Express handlers is in development.

Not affiliated with Razorpay. Not tax or legal advice.
