// Fail the build without printing matching text or environment values.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const sensitiveName =
  /(?:SECRET|PASSWORD|PRIVATE_KEY|ACCESS_KEY|TOKEN|DATABASE_URL|POSTGRES_URL|OWNER_SETUP|ENCRYPTION_KEY|SIGNING_KEY|API_KEY|B2_APPLICATION_KEY|RK_COLOR_STUDIO_V1)/i;
const formats = [
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
  /(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?):\/\/[^\s"/:]+:[^\s"/@]+@/i,
  /\b(?:vercel_blob_rw_|ghp_|github_pat_|sk_live_|sk-proj-)[a-z\d_-]{20,}/i,
  /\bAKIA[A-Z0-9]{16}\b/,
];

export function checkPublicData(roots, env) {
  const values = [];
  for (const [key, value] of Object.entries(env)) {
    if (!value || !sensitiveName.test(key)) continue;
    if (/^(VITE_|NEXT_PUBLIC_|PUBLIC_)/.test(key)) {
      throw Error("Remove sensitive settings from public environment variables.");
    }
    if (value.length >= 12) values.push(value);
  }
  let checked = 0;
  function scan(dir) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const file = join(dir, entry.name);
      if (entry.isDirectory()) scan(file);
      if (!entry.isFile()) continue;
      if (/^(?:\.env(?:\..+)?|.*\.(?:key|pem|sqlite|jks|pfx|p12))$/i.test(entry.name))
        throw Error("Private file found in release inputs.");
      if (!/\.(?:[cm]?[jt]sx?|css|json|html|webmanifest|xml|txt|map|svg)$/i.test(file)) continue;
      const text = readFileSync(file, "utf8");
      if (values.some((v) => text.includes(v)) || formats.some((pattern) => pattern.test(text)))
        throw Error(
          "Possible credential found in release files. Review privately before publishing.",
        );
      checked++;
    }
  }
  for (const root of roots) if (existsSync(root)) scan(root);
  if (!checked) throw Error("Release files unavailable for the public data check.");
  return checked;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const roots = process.argv.includes("--built")
    ? [".vercel/output/static", ".output/public", "dist/client", "public"]
    : ["src", "public", "scripts"];
  console.log("Release data check passed for", checkPublicData(roots, process.env), "text files.");
}
