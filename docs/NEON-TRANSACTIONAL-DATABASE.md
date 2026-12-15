# PreStore transactional database migration (Preview first)

## Architecture

The experimental `feature/prestore-b2-storage` branch supports a **transactional Neon PostgreSQL database** for account/session, seller, product, and admin-review state. Backblaze B2 remains the private store for newly uploaded seller archives.

To preserve existing PreStore actions while migrating, `src/server/neon-db.ts` holds the canonical SQLite-compatible application image as a PostgreSQL `bytea` row, under an advisory lock and `SELECT ... FOR UPDATE`. It **atomically projects** users, sessions, sellers, products, and seller moderation records into separate relational PostgreSQL tables in the same transaction. If a write fails, both the state and projections roll back. No Blob compare-and-swap conflicts occur on this path.

**This is a transitional bridge**. Existing business rules still execute against a temporary SQLite copy; full direct SQL conversion is a later optimization. Serializing all database writes and projecting whole tables per update adds overhead. Do not claim high-scale production readiness before load testing.

## Create a separate Neon Preview database

1. Open the Vercel project `portfolio-84at` → Storage → **Neon** via Vercel Marketplace.
2. Create a **new project/database strictly for testing**. Check the free-tier terms before creating it and do not authorize paid plans unknowingly.
3. Connect this Neon instance to **Preview** only, ideally the `feature/prestore-b2-storage` branch. **Do not enable Production or connect the existing live database.**
4. Make sure Vercel's environment variables include `DATABASE_URL` (or `POSTGRES_URL` / `NEON_DATABASE_URL`) for the Preview branch. Treat these as secrets. Don't share connection URLs in chat, screenshots or Git.
5. Set `PRESTORE_DB_PROVIDER=neon` for the B2 Preview branch only.
6. To import the current **separate Preview Blob SQLite database exactly once**, set `PRESTORE_NEON_IMPORT_PREVIEW_BLOB=1` for the Preview branch. Import runs only if the Neon state image is empty; the Blob store must be the isolated `prestore-preview-db`. This is **not** a migration of Production accounts.
7. Redeploy **Preview** after all variables are set. Keep `B2_STORAGE_ENABLED=1` and the bucket-scoped B2 variables as already configured.

## Verify before activating

- `npm run test:neon` — rollback, atomic seller approval and buyer-protected file reference tests.
- Run the GitHub Actions workflow: build, TypeScript, B2 tests and seller-regression tests.
- On the new Preview deployment, test account creation, login, seller application, admin approval, private upload and a purchase-authorized download.
- Confirm Preview sessions and listings are durable across deployments and simultaneous writes. Confirm rejected/pending files never become public.
- Only after successful end-to-end verification consider Production migration, with **explicit backup and a separate migration plan**.

## Rollback

Remove `PRESTORE_DB_PROVIDER` or set it to `blob` on Preview and redeploy. The old isolated Preview Blob database remains untouched by Neon writes. Any changes made *after* switching to Neon will **not automatically appear in Blob**. Plan reconciliation before a production rollback. Never share Production/Preview database URLs.

## Important

The B2 object store is **not** a database. Files stay private in Backblaze; database rows store paths like `b2:assets/.../preset.cube`. Seller products remain pending until an admin approves them. Existing media already in Vercel Blob are not migrated by this change.
