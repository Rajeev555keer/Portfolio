# PreStore security controls

This release keeps the existing checkout, account and private storage providers. The table distinguishes code changes, existing safeguards covered by tests, and settings that need provider access. It records defensive checks and makes no claim of a penetration test or security certification.

## Changes customers and sellers can see

- A coupon applies once per customer account across a whole cart. A refund does not restore the coupon. An owner-created discounted order also uses the code.
- A partially refunded store payment under review pauses new delivery links and licence validation. A complete refund voids the receipt. Existing signed links can still work until their expiry.
- Sellers with a verified OTP session can publish a fully parsed 3D LUT up to 4 MiB directly. Other accepted files require owner review. The server checks the format and keeps files private. Owners must confirm a completed antivirus scan for each manual approval. Never run an untrusted installer during review.
- Online assistant requests use a shared one-minute budget. Local editing and previews still work on the device.

## Coverage

| # | Area | Control or verification | Scope |
|---|---|---|---|
| 1 | Access control | Sensitive actions require an enabled account and server-side permissions. | Application |
| 2 | Ownership | Purchases, project files, seller uploads and licence lookups check ownership. The catalog uses public seller IDs. | Application |
| 3 | API keys | Provider credentials stay on the server. The browser only needs public identifiers and short-lived scoped grants. | Application and build checks |
| 4 | Price | The server recomputes cart lines, discounts, integer totals and job balances. | Application |
| 5 | Quantity | Each digital item appears once. Extra price and quantity fields are rejected. | Application |
| 6 | Payments | Verify the signature, payment reference, order, currency, amount and capture with the provider. Match net receipts to paid orders before granting digital access. | Simulated provider tests |
| 7 | Coupons and rewards | Check redemption on quote and on credit. Commit cart receipts together. Referral attribution and settlement remain idempotent. | Application and transaction tests |
| 8 | Roles | Role assignment stays in owner setup and server-side moderation. Seller status and OTP privileges come from the session. | Application |
| 9 | OTP and login | Expiry, limited attempts, provider verification, one-time consumption and per-destination budgets. | Simulated provider tests |
| 10 | AI | Editing chat and seller drafts have no transaction tools. Reject tool calls and filter private details. Generated advice may be inaccurate. | Application |
| 11 | XSS | React text rendering, per-response nonces, script restrictions and a ban on inline event attributes. | SSR and browser tests |
| 12 | Uploads | Private storage, scoped grants, size and format checks, approval gates and isolated demo paths. | ZIP directory checks and explicit owner scan confirmation. No hosted antivirus |
| 13 | Environment variables | Check source and public output for private configuration and common credential formats. Log generic failure details. | Gateway keys support a verified upgrade. Referral signing uses a separate production key. Vendor keys rotate separately |
| 14 | Query safety | Values are bound in SQL. Dynamic identifiers and query fragments come from server code. | SQL storage |
| 15 | JWT | Google verification pins the algorithm, issuer, audience, age and nonce. App sessions use opaque random identifiers. | Simulated identity tests |
| 16 | Rate limits | Shared storage backs login, OTP and AI budgets. A bounded instance-level API limiter and streamed byte caps reduce bursts. | Application budgets plus two edge filters. No paid edge rate limiter |
| 17 | Row access | Production uses private storage with server-side ownership filters. The optional PostgreSQL adapter enables RLS on six server-owned tables and revokes public access. | Tested in isolated PostgreSQL. No production migration |
| 18 | Tokens | Secure random sources generate sessions, invites, licence keys, OAuth challenges and page nonces. | Application |
| 19 | CSRF | Exact origin, Fetch Metadata and route-specific headers for browser writes. Provider notifications use signed raw bytes. | Application |
| 20 | CORS | API responses remove cross-origin credential and origin grants. | App API only. Storage provider CORS is a separate setting |
| 21 | Outbound requests | Fixed provider endpoints and restricted storage hosts, with timeouts and redirect checks on direct fetches. | Application |
| 22 | Sessions | Secure host-only HTTPS cookies, HttpOnly, SameSite, expiry, rotation, logout and duplicate-cookie rejection. | Application |
| 23 | OAuth | Google identity is bound to a browser challenge and purpose. Linking requires a current eligible session. | Simulated identity tests |
| 24 | Object safety | Reject unsafe keys before copying nested JSON. Limit key count, key length and nesting. | Application |
| 25 | Regex workload | Cap request sizes and LUT line lengths. Numeric LUT parsing avoids overlapping digit runs. | Application |
| 26 | WebSocket | The app has no public WebSocket endpoint. API upgrade requests are rejected. | No browser socket feature |
| 27 | Templates | Rendering uses fixed components and text fields. There is no user-defined server template facility. | No dynamic template feature |
| 28 | Dependencies | Updated dependency lock, schema validator and Vercel SDKs. Re-run the registry audit for future advisories. | Point-in-time audit |
| 29 | Mass assignment | Sensitive commands allow only their expected keys. Other mutations use explicit fields and schema validation. | Application |
| 30 | Deployment | No-store API and HTML responses, clickjacking, MIME, referrer, browser permission and HTTPS protections. | Dynamic pages and API responses |

## Private file review

The server checks ZIP, MOGRT and DRFX directory entries at submission and approval. It rejects common executable and script extensions, encrypted entries, links, ambiguous paths and excessive declared sizes. It reads at most 1 MiB from the end and an initial header. It checks local entry headers for files up to 1 MiB. Limits include 2,048 directory entries and 1 GiB of declared expanded data. A directory check cannot establish that the contents are harmless. RAR and 7z files receive only format checks before owner review.

1. In the seller dashboard, choose **Review file**. Save the file in a dedicated folder on a controlled workstation. Do not open the file.
2. Scan the exact download with current antivirus definitions. For local ClamAV, update the official signatures with FreshClam. Use Node 24 and a current ClamAV installation with clamscan on PATH on Unix, or the standard Program Files installation on Windows. From the repo, use either command below.
3. Keep the product private on any alert, incomplete scan, changed file, or uncertain result. The watcher checks new or changed supported files after two matching directory polls. After a failed scan or a definitions update, rerun the single-file command. The helper never deletes files, sends results or publishes a listing.
4. After completing the scan and checking the product, tick the confirmation for this specific item and select **Publish**. The server requires owner confirmation for manual approval. This is an owner declaration, with no automated verification of a scanner report. Fully parsed, eligible small 3D LUTs retain the existing direct-publish path.

```sh
npm run scan:review -- "/path/to/review/pack.zip"
npm run scan:review -- --watch "/path/to/review"
```

## Deployment controls

The two Vercel custom deny rules are recorded in `scripts/prestore-firewall.json`. One denies unsupported write methods under /api/. The other denies browser cross-site POSTs to five first-party API handlers. The signed Razorpay callback and the external licence client are excluded from that browser rule. Changes to the JSON alone do not change the provider configuration. Verify the active rules when routes change.

Use distinct production-only sensitive settings for the 32-byte base64 payment wrapping key `RK_PAYMENT_ENCRYPTION_KEY_V2` and the referral key `RK_REFERRAL_SIGNING_KEY`. Keep `RK_PAYMENT_ENCRYPTION_KEY` during transition. The production storage check verifies existing configuration without changing payment data. The next successful owner **Check live connection**, re-enable or save upgrades an existing gateway to v2. New saves use v2. A failed provider check leaves the prior record intact. The provider's own credentials stay unchanged.

`RK_REFERRAL_LEGACY_UNTIL` is a fixed Unix millisecond timestamp. Only prior signatures expiring by that deadline remain acceptable, with the original expiry enforced. Remove the grace setting after that window. Reconcile older private backups before retiring the legacy key. Once v2 data has been written, use only a rollback build supporting v2 with the same keys. Never roll back to a v1-only reader.

## Rechecking a release

Use Node 24 in an isolated checkout without production credentials. Keep external integration tests disabled during local runs.

```sh
npm ci --ignore-scripts
npm audit
node --test tests/*.test.mjs
npx tsc --noEmit
NITRO_PRESET=node-server npm run build
```

The automated tests use disposable accounts, SQLite snapshots and provider fixtures. Use separate authorized test accounts for an end-to-end payment or OTP delivery check. Before changing live credentials, plan per-provider revocation and replacement, verify dependent services, and preserve the ability to decrypt stored payment configuration. Review any externally exposed credentials immediately.

If a release needs rollback, select a known working production deployment compatible with the stored key version. Reconcile in-flight payments against the provider. Never overwrite current order history with an older database snapshot.
