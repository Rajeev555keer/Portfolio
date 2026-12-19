# PreStore security controls

This release keeps the existing checkout, account and private storage providers. The table distinguishes code changes, existing safeguards covered by tests, and settings that need provider access. It records defensive checks and makes no claim of a penetration test or security certification.

## Changes customers and sellers can see

- A coupon applies once per customer account across a whole cart. A refund does not restore the coupon. An owner-created discounted order also uses the code.
- A partially refunded store payment under review pauses new delivery links and licence validation. A complete refund voids the receipt. Existing signed links can still work until their expiry.
- Sellers with a verified OTP session can publish a fully parsed 3D LUT up to 4 MiB directly. Other accepted files require owner review. The server checks the format and keeps files private. Review archives with a malware scanner before approval. Never run an untrusted installer during review.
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
| 12 | Uploads | Private storage, scoped grants, size and format checks, approval gates and isolated demo paths. | Format checks only. No antivirus service configured by this release |
| 13 | Environment variables | Check source and public output for private configuration and common credential formats. Log generic failure details. | Build safeguard. Provider rotation and historical secret review remain separate |
| 14 | Query safety | Values are bound in SQL. Dynamic identifiers and query fragments come from server code. | SQL storage |
| 15 | JWT | Google verification pins the algorithm, issuer, audience, age and nonce. App sessions use opaque random identifiers. | Simulated identity tests |
| 16 | Rate limits | Shared storage backs login, OTP and AI budgets. A bounded instance-level API limiter and streamed byte caps reduce bursts. | No new network-wide provider firewall rule |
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

If a release needs rollback, select the previous known working production deployment. Reconcile in-flight payments against the provider. Never overwrite current order history with an older database snapshot.
