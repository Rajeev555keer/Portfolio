# PreStore Android APK signing & update safety

This repository publishes the Android Trusted Web Activity (TWA) for `https://editor-rajeev-keer.vercel.app/`.

## Current status (December 14, 2026)

- The publicly released `PreStore-v1.apk` was signed with SHA-256 certificate fingerprint
  `9E:19:F9:F2:BD:28:83:27:41:2B:4E:67:D4:57:A1:97:9E:1E:FD:A7:A4:9C:C3:6B:D5:BA:53:07:74:FE:BD:FF`.
- A keystore recovered from a saved earlier build environment has fingerprint
  `9F:19:7B:EE:2F:0E:01:D1:B0:95:49:56:0B:38:C9:6C:2E:64:8A:5F:6F:12:12:34:27:74:95:FE:3F:9F:CA:94`.
  **These certificates do not match**. That key cannot update a v1 installation.
- The GitHub Actions run that published v1 did **not** upload a signing-key backup artifact.
  A signed APK or certificate fingerprint cannot be used to recover its private key.
- The owner generated a new long-lived PreStore release keystore on their Android device, verified
  an encrypted backup and configured GitHub `android-release` Environment secrets. Its **public**
  SHA-256 certificate fingerprint is:
  `04:CA:AC:D9:B4:86:22:E4:DD:B4:14:46:6A:49:B8:0D:0A:90:6A:7E:37:15:F0:4F:0D:53:BD:1C:23:69:5F:D7`.
- The release workflow now checks APK signatures against the **new permanent v2** fingerprint.
  The `assetlinks.json` file temporarily trusts both original v1 and new v2 fingerprints.
  **This does not make v1 APK updates compatible with v2:** the certificates differ.
- The APK website download link still points to v1. Do not replace it until a new APK has been
  built, verified and tested.

## Before a new release

1. **Check for an original v1 keystore backup elsewhere.** If one exists, use `keytool -list -v`
   to verify that its SHA-256 fingerprint exactly matches v1's fingerprint above. Do not share
   the file or password in an issue, pull request, chat, or public repository.
2. If the original matching private key is truly unavailable, **there is no seamless direct APK
   upgrade for the published v1**. Plan a clearly announced reinstall-based transition to a
   new signing identity. Removing the old app can erase its local data. Keep purchases tied
   to a customer account and verify recovery before recommending uninstall.
3. Generate a **new long-lived keystore on a device you control**, not in an ephemeral build
   runner. On a trusted machine with a JDK:
   
   ```sh
   keytool -genkeypair -v -storetype PKCS12 -keystore prestore-release.jks \
     -alias android -keyalg RSA -keysize 3072 -validity 10000 \
     -dname "CN=PreStore, OU=Apps, O=Rajeev, C=IN"
   ```
   
   Choose a strong unique keystore password. Preserve a securely encrypted, offline copy
   and a second backup in a separate location. Store passwords in a password manager.
   Never commit `.jks`, `.keystore`, or any passwords.
4. On GitHub for `Rajeev555keer/Portfolio`, open **Settings → Environments → New environment**
   and create `android-release`. Configure required reviewers and restrict deployment
   branches to `main`. In this environment create these three **Environment secrets**:
   
   - `PRESTORE_KEYSTORE_BASE64` — base64 of the keystore file, *not* a password;
   - `PRESTORE_KEYSTORE_PASSWORD` — keystore password;
   - `PRESTORE_KEY_PASSWORD` — the password for alias `android` (often the same for PKCS12).
   
   On Linux or Android Termux, `base64 -w0 prestore-release.jks` produces one line. On macOS,
   `base64 < prestore-release.jks | tr -d '\n'` does the same. Treat the base64 output as
   a **secret**, even though it is not encrypted. Do not paste it into chat or commit it.
5. **Completed:** The signing fingerprint is updated in the workflow, and both original v1
   and new v2 fingerprints are published in `public/.well-known/assetlinks.json`. Preserve
   both fingerprints during the reinstall transition. The existing APK v1 certificate must
   remain valid for users who haven't migrated.
6. From **Actions → Build PreStore Android APK → Run workflow** on the **main** branch enter a fresh version name
   (e.g. `2.0`) and a higher numeric `version_code` (e.g. `2`). The build checks
   that keystore secrets exist, verifies the signer, and will refuse to publish on mismatch.
   It creates a distinct GitHub Release tag and asset for the selected version.
7. Verify the newly published v2 APK's package ID (`app.vercel.editor_rajeev_keer.twa`), versionCode and signing
   SHA-256, and manually test fresh installs and an update from a previous APK with the
   **same** new signing key before changing the website's APK download link.

## What changes without a new APK?

The TWA opens the live PreStore website. Website layout, products, checkout and AI updates can
normally be deployed independently. Native Android package, signing, permissions and version
changes require a newly signed APK, distributed explicitly by the user. Website updates are
**not** the same as automatic native APK updates.

## References

- Android signing: https://developer.android.com/studio/publish/app-signing
- Android update requirements: https://developer.android.com/google/play/app-updates
- GitHub Actions secrets: https://docs.github.com/en/actions/security-for-github-actions/security-guides/using-secrets-in-github-actions

## One-time migration from original v1 to permanent v2

Android rejects an APK with the same package name but a different signing key. Users who
installed the first v1 APK **must not** expect a normal in-place update. Before uninstalling
it, confirm that any account or purchase data is synced or recoverable; local app data may
be cleared. Install v2 afresh, then future releases signed with this same permanent key can
upgrade v2 without a reinstall when the versionCode increases. Keep the keystore password
and encrypted backup separately and do not expose them in issues, commits or chats.

Note: Creating GitHub Environment secrets proves the secret names exist, not that their
contents decrypt correctly. The `apksigner` verification step must pass when the workflow
runs before the release can be considered ready.
