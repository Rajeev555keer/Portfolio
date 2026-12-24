// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { gzipSync } from "node:zlib";

export default defineConfig({
  plugins: [
    {
      // Ship the optional decoder as one small, cacheable asset. The raw
      // WebAssembly file is too large for some static hosting targets.
      name: "prestore-reel-decoder",
      enforce: "pre",
      resolveId(id) {
        if (id !== "virtual:reel-decoder?url") return;
        const wasm = createRequire(import.meta.url).resolve("@ffmpeg/core/wasm");
        const dir = resolve("node_modules/.cache/prestore");
        const packed = resolve(dir, "decoder-" + statSync(wasm).mtimeMs + ".bin");
        if (!existsSync(packed)) {
          mkdirSync(dir, { recursive: true });
          writeFileSync(packed, gzipSync(readFileSync(wasm)));
        }
        return packed + "?url";
      },
    },
  ],
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
});
