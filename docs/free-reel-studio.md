# PreStore Reel Creator

Open **AI Studio → AI Reel Creator** at `/reel-creator`. Pick a style, add files and create a reel. You can also preview the built-in demo without uploading anything. The editor has no subscription, credit counter or export watermark. Store prices and checkout are separate.

## Editing

- Mix up to 12 clips and photos in a 90-second timeline. Native videos can be trimmed to a later point in the source. Photos start at three seconds.
- Pick a preset or use the instruction box. Recognized tags override defaults. This is a local command parser. For example, try `Travel reel, warm, fit, 9:16, title "Manali"` or `Podcast, Hinglish captions, smart cuts, 4:5`.
- Auto framing keeps the whole picture visible when the source and destination have opposite orientations. Choose Fit or Fill for manual control.
- Check generated captions before export. Import UTF-8 SRT or WebVTT, adjust timing, type a script or save subtitles as SRT.
- Sound comes from the clips or an audio file you supply. Silent footage stays silent. Save a draft on this device or download the finished MP4 or WebM.

## Browser requirements

Use HTTPS or localhost and a recent browser with WebCodecs. H.264 MP4 and WebM are good starting points. Other containers and codecs depend on the browser, available memory and the input file. Export uses H.264/AAC when available, or VP9/VP8 and Opus. Available layouts are 9:16, 4:5, 1:1 and 16:9 at 720p or 1080p.

When direct decoding fails, the editor can load an optional compressed decoder of about 10 MB and convert up to the first 90 seconds on the device. The isolated worker is released after each clip. Converted clips use a working copy for trimming and drafts. The original file is untouched.

The first auto-caption run downloads model data from Hugging Face. Inference runs locally in a worker. You can skip the download and add subtitles manually. Saving a draft uses this browser's IndexedDB and replaces the previous draft after confirmation. Clearing site data removes it.

## Development checks

Use Node 24 and the committed npm lockfile.

```sh
npm ci
npm run test:reel
npx tsc --noEmit
npm run build
```

For a local production server, run `NITRO_PRESET=node-server npm run build` and then `node .output/server/index.mjs`.

For a browser smoke test, mix a vertical MP4, a landscape WebM and a JPG. Try the template gallery, apply a style, import subtitles, save and restore a draft, and play the downloaded file. Check an HEVC clip and an AVI with speech separately to exercise conversion on browsers without a native decoder. Cancel an import and confirm you can select a different clip.

## Decoder dependencies

The conversion worker uses [ffmpeg.wasm](https://github.com/ffmpegwasm/ffmpeg.wasm) with `@ffmpeg/ffmpeg` 0.12.15 (MIT) and the single-threaded `@ffmpeg/core` 0.12.10 (GPL-2.0-or-later). The Vite plugin compresses the installed WebAssembly asset and restores the same bytes in the browser.
