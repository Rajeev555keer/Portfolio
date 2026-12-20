// Private workstation helper. Only uses a locally installed ClamAV. Does not
// open an archive, upload a file, delete a file or change publication status.
import { execFile } from "node:child_process";
import { lstat, readdir } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";

const run = promisify(execFile);
const program =
  process.platform === "win32"
    ? join(process.env.ProgramFiles || "C:\\Program Files", "ClamAV", "clamscan.exe")
    : "clamscan";
const options = [
  "--fail-if-cvd-older-than=3",
  "--scan-archive=yes",
  "--alert-encrypted=yes",
  "--alert-exceeds-max=yes",
  "--alert-macros=yes",
  "--max-filesize=205M",
  "--max-scansize=1024M",
  "--max-recursion=12",
  "--max-files=4096",
  "--max-scantime=90000",
];
const supported = /\.(?:zip|rar|7z|cube|prfpset|mogrt|ffx|drfx|pdf|mp4|webm|mov)$/i;
const fingerprint = (info) => [info.dev, info.ino, info.size, info.mtimeMs, info.ctimeMs].join("/");
const eligible = (info) =>
  info.isFile() && info.nlink === 1 && info.size > 0 && info.size <= 200 * 1024 * 1024;

export async function reviewFile(input, execute = run) {
  const file = resolve(input);
  try {
    const before = await lstat(file);
    if (!eligible(before) || !supported.test(file)) return "hold";
    const { stdout, stderr } = await execute(program, [...options, file], {
      cwd: dirname(fileURLToPath(import.meta.url)),
      timeout: 120000,
      maxBuffer: 65536,
      shell: false,
      windowsHide: true,
      encoding: "utf8",
      env: { ...process.env, LC_ALL: "C" },
    });
    const after = await lstat(file);
    if (
      !eligible(after) ||
      fingerprint(before) !== fingerprint(after) ||
      stderr.trim() ||
      !/^Scanned files:\s*1\s*$/m.test(stdout) ||
      !/^Infected files:\s*0\s*$/m.test(stdout) ||
      /^(?:Total errors:\s*[1-9]|ERROR|WARNING)/im.test(stdout)
    )
      return "hold";
    return "no-detection";
  } catch (err) {
    if (err?.code === 1) return "alert";
    return "hold";
  }
}

async function report(file) {
  const result = await reviewFile(file);
  const name = basename(file).replace(/[^a-z0-9_. -]/gi, "_");
  console.log(
    name,
    result === "no-detection"
      ? "No detection. Complete owner review before publishing."
      : result === "alert"
        ? "ALERT. Keep private. Do not open or publish."
        : "HOLD. Check the file and ClamAV installation, update signatures and rescan.",
  );
  return result === "no-detection";
}

async function watchFolder(directory) {
  if (!(await lstat(directory)).isDirectory()) throw Error();
  console.log("Watching the dedicated review folder. Press Ctrl+C to stop.");
  let previous = new Map();
  for (;;) {
    const next = new Map();
    const entries = await readdir(directory, { withFileTypes: true });
    if (entries.length > 500) throw Error();
    for (const entry of entries) {
      if (!entry.isFile() || !supported.test(entry.name)) continue;
      const file = join(directory, entry.name);
      const stat = await lstat(file).catch(() => null);
      if (!stat) continue;
      const stamp = fingerprint(stat);
      const last = previous.get(file);
      let done = last?.stamp === stamp && last.done;
      if (!done && last?.stamp === stamp) {
        await report(file);
        done = true;
      }
      next.set(file, { stamp, done });
    }
    previous = next;
    await sleep(3000);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  if (args.length === 2 && args[0] === "--watch") {
    try {
      await watchFolder(resolve(args[1]));
    } catch {
      console.error("HOLD. Use a dedicated, accessible review folder with fewer than 500 files.");
      process.exitCode = 2;
    }
  } else if (args.length === 1 && args[0] !== "--watch") {
    if (!(await report(args[0]))) process.exitCode = 1;
  } else {
    console.error(
      "Usage: node scripts/scan-review.mjs FILE or node scripts/scan-review.mjs --watch FOLDER",
    );
    process.exitCode = 2;
  }
}
