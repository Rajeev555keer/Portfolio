# PreStore Seller Assets: Private Backblaze B2

Status: **optional integration**. This branch does not enable or migrate production storage. Seller ZIP/preset assets can move to B2; existing Vercel Blob files, demo videos, job deliverables and the Studio SQLite database remain on Vercel Blob.

## 1. Secure your Backblaze account

- Use two-factor authentication.
- Keep the bucket `prestore-products-rk-2026` **Private**; encryption enabled, Object Lock disabled.
- Under **Caps & Alerts**, turn on low usage notifications. Understand that alerts and app-level limits are *not* a guaranteed billing stop. Stay under Backblaze's actual free allowance. This code reserves at most **8 GiB** for new B2 seller uploads in the Studio SQLite ledger; manually uploaded files, versions or other costs are not included.
- Do **not** upload large files before the bucket's CORS rule is configured.

## 2. Create a bucket-specific application key

Backblaze dashboard → **B2 Cloud Storage → Application Keys → Add a New Application Key**.

- **Key name:** `prestore-seller-uploads`
- **Allow access to Bucket(s):** `prestore-products-rk-2026` only.
- **Type of access:** Read and Write (needs upload, HEAD verification and signed GET downloads).
- **Allow List All Bucket Names:** If required for the S3-compatible API, enable for the limited key; do not grant account-wide file permissions.
- No short expiry unless you intend to rotate before expiry.
- Record the Key ID and Application Key **privately**. The Application Key is only shown once. **Never paste either key into chat, a GitHub issue or repository code.**

The bucket screenshot shows the S3 endpoint `s3.us-east-005.backblazeb2.com`; confirm this in your Backblaze dashboard.

## 3. CORS for direct browser PUT

Backblaze dashboard → Buckets → `prestore-products-rk-2026` → **CORS Rules**.

Allow **only the actual PreStore website origins** that will upload seller products, using HTTPS. For example, if uploading from `https://editor-rajeev-keer.vercel.app`, set that exact origin; add another origin only if it is a real app hostname.

The rule must allow a browser preflight and `PUT` to the S3-compatible endpoint with the `Content-Type` request header; Backblaze's B2 CORS UI/API may describe the operation as `s3_put`. Configure only that write operation and expose `ETag` if needed. Do **not** use `*` origins or make the bucket Public. Check the current Backblaze documentation for the UI's rule format.

## 4. Configure Vercel, **privately**

Dashboard: https://vercel.com/rajeev-don/portfolio-84at/settings/environment-variables

Add these as server-side Environment Variables for the intended **Preview** environment first. Do not store keys in `VITE_*` (browser-exposed) variables.

| Variable | Value |
|---|---|
| `B2_BUCKET` | `prestore-products-rk-2026` |
| `B2_ENDPOINT` | `https://s3.us-east-005.backblazeb2.com` (confirm your bucket endpoint) |
| `B2_KEY_ID` | Backblaze Application Key ID |
| `B2_APPLICATION_KEY` | Backblaze Application Key secret |
| `B2_STORAGE_ENABLED` | `1` (set only after CORS and credentials are correct) |

Never enable `B2_STORAGE_ENABLED` until all other values are valid. Vercel variables are read on deployment; **redeploy the intended branch after setting them**.

**Do not delete `BLOB_READ_WRITE_TOKEN`.** The existing app database, demo videos, prior seller assets and job files still depend on Vercel Blob.

## 5. Verify a private test upload before production

1. Deploy this branch as a **Preview**.
2. Sign into PreStore as an approved seller.
3. Upload a small test `.cube` or `.zip` (under 2 MB).
4. Verify the file appears under `assets/...` in the **private Backblaze bucket**.
5. Confirm that it appears as **Pending review**, not publicly available.
6. Sign in as admin, use **Review file**, confirm private temporary access, and only then approve the test product.
7. Purchase/entitle a buyer in the existing checkout flow; confirm the buyer can download the verified file.
8. Confirm the buyer cannot retrieve unapproved or unpurchased files, and confirm an unauthenticated user cannot download using just a bucket path.
9. Verify the storage totals and alerts before enabling production variables.

Signed upload links expire after 10 minutes; download/review links expire after 5 minutes. Do not log or share signed URLs; they act as temporary bearer credentials.

## Important limitations

- This only moves **seller product assets**. Demo videos still use Vercel Blob.
- Files already stored on Vercel Blob remain where they are; existing orders continue to use those paths. There is no automatic migration.
- B2's free-tier usage and billing must be checked in Backblaze. The 8 GiB app-level reservation cap does **not** stop charges from manual uploads, read/write operations, object versions, downloads outside a free allowance, or other account activity.
- Each upload is limited to 200 MiB by the app. Application keys must have read/write on this *one bucket*, not all storage.
- Enabling B2 is optional and should happen only after an authorized test upload and review.
