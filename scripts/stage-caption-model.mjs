import { copyFile, mkdir } from "node:fs/promises";

// The Tesseract worker resolves <language>.traineddata.gz relative to
// langPath. Keep its filename stable instead of using a hashed Vite URL.
const source = import.meta.resolve("@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz");
const dest = new URL("../public/quality/v1/", import.meta.url);
await mkdir(dest, { recursive: true });
await copyFile(new URL(source), new URL("eng.traineddata.gz", dest));
