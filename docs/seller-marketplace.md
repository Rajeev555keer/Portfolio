# PreStore Seller Marketplace
- Owner products and verified seller marketplace products are shown in separate Store sections.
- Sellers can use a verified email ID or Indian mobile number. The password and application flow remains available for existing accounts and when OTP delivery is disabled.
- A successful OTP creates or reuses one Seller ID (PS- followed by a random hex ID). In a verified OTP session, the dashboard offers **Publish now**. The server validates file ownership, size, registration, price and rights. It activates the listing and creator page in one transaction. The original file stays private. Only the listing and optional demo are public.
- The seller uploads an original product to private object storage. The seller's ownership of the upload path is checked server-side.
- The dashboard sends `publishNow: true` with new OTP listings. Older clients and password-only uploads go to manual review. Existing drafts and rejected or withdrawn listings stay hidden. Suspending a seller hides their products. An owner restriction survives a fresh OTP login.
- Buyers can browse public listings, save items to a cart and review the total. A seller item blocks payment for the entire cart unless the gateway, provider, seller checkout and that seller’s verification are all ready. An OTP does not authorize an order or payout.
- Initially supports digital editing assets: presets, plugins, LUTs, templates, transitions, overlays, motion graphics, sound effects, fonts, stock footage. Allowed file types are ZIP, RAR, 7z, CUBE, PRFPSET, MOGRT, FFX, DRFX, PDF, MP4, WebM, MOV.
- Default PreStore commission: 10%, adjustable by admin between 1% and 50%.
- For seller purchases, checkout snapshots seller ID and commission rate; verified captured payments write per-item ledger entries using actual discounted sale price. Refunds reverse the seller earnings.
- Seller dashboard shows products, approvals and earnings; it does NOT transfer money.
- Admin can approve/reject/suspend sellers, review private files, approve/reject products, set the commission rate and mark **real external payouts** as settled after 7 days.
- **Before enabling seller payments** review seller identity/KYC, GST and invoices, payouts/settlement/tax treatment, refund policy, copyright takedowns, data retention and chargeback/disputes. Razorpay marketplace/split settlement features require provider-specific onboarding and approval.
- Owners can remove published listings. Inspect files before enabling sales. File format checks do not scan the contents for malware.
- Existing signed Android v2 app displays deployed website changes automatically, subject to connectivity and cache refresh. Native package rebuild is not required for website UI updates.

## Enable seller OTP in Preview

1. Create a dedicated [Twilio Verify service](https://console.twilio.com/us1/develop/verify/services) for Preview. Configure SMS for Indian numbers. For email, [connect SendGrid and a verification template](https://www.twilio.com/docs/verify/email) to the service. Only enable channels you have tested and authorized for billing.
2. In the same Twilio account create an API key with permission to start and check verifications. In Vercel, open the project's **Settings → Environment Variables**, select **Preview** and the feature branch. Add the following server variables. Keep the secret in Vercel and out of source code and chat.

   | Variable | Value |
   | --- | --- |
   | `TWILIO_VERIFY_SERVICE_SID` | Verify service SID, beginning with VA |
   | `TWILIO_API_KEY_SID` | API key SID, beginning with SK |
   | `TWILIO_API_KEY_SECRET` | Secret for the same key |
   | `PRESTORE_OTP_CHANNELS` | `email`, `sms` or `email,sms` |

3. Redeploy the protected Preview, open `/seller` and use your own authorized test destination. After verification, confirm that the dashboard shows a Seller ID and the Publish now button. Sign out and use the **same** email or number to confirm that the ID and products are unchanged. Clear the channel list and redeploy to stop new OTP sends.

Email and phone are independent sign-in identities. Existing email users should use their original email. The server normalizes Indian numbers to +91 and stores that identifier in the unique login column. A store name is optional. The default public name uses random characters from the Seller ID. Admin, invited, disabled, project-only, rejected and suspended accounts cannot switch to seller OTP.

Twilio checks the code. PreStore stores a hashed challenge handle, a destination digest and provider reference during verification. Challenges expire within 10 minutes, allow five attempts and are consumed once. There is a 60-second resend delay, a five-send hourly limit per destination, 12 sends per IP per 15 minutes and a 100-send cap per channel per 24-hour window. Provider fees may apply. The private upload permission belongs to the verified session. Payout verification remains separate.

Run `npm run test:seller` locally. The OTP tests use temporary data and simulated network calls. They send no messages and do not use a live storage bucket.

## Live seller access

Production uses its own restricted Verify API key, private Blob database and file store. Keep the Preview database and B2 credentials separate. Set `PRESTORE_SMS_TRIAL=1` to show the verified-number restriction and the email/password option. Existing production Seller IDs remain tied to their original accounts.

Trial production builds check SQLite integrity and the private backup before any additive schema update. The live database stays at `studio/v1.sqlite`. Retain the initial backup without restoring it over newer orders, sessions or accounts.
