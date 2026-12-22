# PreStore for Windows

The website header, mobile homepage and PreStore storefront link directly to the Windows ZIP. The Windows x64 download at https://editor-rajeev-keer.vercel.app/download is an unsigned desktop launcher. It opens PreStore in Edge or Chrome. The ZIP contains PreStore.exe and short instructions in Hindi and English.

The release ZIP SHA-256 is `228a4d103b05caafe86a817cf3bfa747a169652571361133f164a6dc2d450e29`. The executable SHA-256 is `9c82c8aca1d95eafd2491d7ffac38512bc19311898d45d852d0d29a16048d084`.

## Verification

The Windows test runs on a disposable GitHub-hosted Windows Server 2022 instance. It verifies direct download links on both homepages, compares the public package to the candidate, verifies the Android download, checks the version resource, invokes Open once, installs for the current user, validates the shortcut targets and arguments, starts each route, and removes the installed copy. It exercises Windows shell calls. Page content is checked separately.

## Reusing the download page changes

Production uses a bundled source overlay on top of the Git revision 5d60d7761adf0ba175ea4a6b5db7ad0f2fcdc08d. Keep the full production source overlay when updating the web application. The Windows additions are in prestore-windows.mjs. At the project root, place this script and the verified ZIP alongside the existing production build inputs. Run `node prestore-windows.mjs` once on the restored app sources after `node prestore-build.mjs` and before the normal installation and build. The script checks the file digest and the existing Android route before it adds the Windows download card, desktop store link, profile link, ZIP and checksum. The app, database and APK are independent of the Windows installer.