import { Link } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  BookOpen,
  Check,
  ChevronDown,
  Copy,
  Download,
  Eye,
  EyeOff,
  History,
  KeyRound,
  RefreshCw,
} from "lucide-react";
import { SoftwareMark } from "@/components/PackArt";
import { software } from "@/lib/store";
import { requestStudio, StudioFailure } from "@/lib/studio-api";
import { when, type LibraryItem, type Workspace, type Job } from "@/lib/studio";
import { InvoiceButton } from "./InvoiceButton";

function problem(error: unknown) {
  return error instanceof StudioFailure ? error.message : "Couldn’t connect. Please try again.";
}

function Licence({ item }: { item: LibraryItem }) {
  const [key, setKey] = useState("");
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState("");
  const version = useRef(0);
  const invalidate = useCallback(() => {
    version.current++;
  }, []);
  const hide = useCallback(() => {
    invalidate();
    setKey("");
    setStatus("");
    setLoading(false);
  }, [invalidate]);
  useEffect(() => {
    function privateView() {
      if (document.hidden) hide();
    }
    document.addEventListener("visibilitychange", privateView);
    return () => {
      invalidate();
      document.removeEventListener("visibilitychange", privateView);
    };
  }, [hide, invalidate]);
  useEffect(() => {
    if (!key) return;
    const timeout = window.setTimeout(hide, 60000);
    return () => window.clearTimeout(timeout);
  }, [key, hide]);
  async function reveal() {
    const current = ++version.current;
    setLoading(true);
    setStatus("");
    try {
      const result = await requestStudio({ action: "licence", job: item.job });
      if (current !== version.current) return;
      if (!result.licence) throw new Error();
      setKey(result.licence);
    } catch (error) {
      if (current === version.current) setStatus(problem(error));
    } finally {
      if (current === version.current) setLoading(false);
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(key);
      setStatus("Key copied");
    } catch {
      setStatus("Select the key to copy it manually.");
    }
  }
  if (item.licence === "none") return null;
  return (
    <details
      onToggle={(event) => {
        if (!event.currentTarget.open) hide();
      }}
    >
      <summary>
        <KeyRound /> Plugin licence key <ChevronDown />
      </summary>
      {item.licence === "pending" ? (
        <p>Your key will appear here when the seller assigns it.</p>
      ) : (
        <div className="library-secret">
          <code>{key || "•••••••• ••••••••"}</code>
          {key ? (
            <div className="hub-pair">
              <button type="button" onClick={hide}>
                <EyeOff /> Hide key
              </button>
              <button type="button" className="hub-secondary" onClick={copy}>
                {status === "Key copied" ? <Check /> : <Copy />} Copy key
              </button>
            </div>
          ) : (
            <button type="button" className="hub-secondary" disabled={loading} onClick={reveal}>
              <Eye /> {loading ? "Loading…" : "Show key"}
            </button>
          )}
          {status && <p role="status">{status}</p>}
        </div>
      )}
    </details>
  );
}

const setupByFormat: Record<string, string> = {
  prfpset:
    "In Premiere Pro, open Effects, right-click the Presets folder and choose Import Presets. Select the .prfpset file.",
  mogrt:
    "In Premiere Pro, open Graphics Templates. Use the install icon to choose the .mogrt file. Find it in My Templates and drag it to the timeline.",
  ffx: "In After Effects, select a layer and move the playhead to the start of the effect. Choose Animation → Apply Animation Preset and open the .ffx file.",
  drfx: "With DaVinci Resolve open, double-click the .drfx file on your computer and confirm the template installation.",
};

function Installation({ item }: { item: LibraryItem }) {
  const app = software[item.tool];
  const archive = ["rar", "7z", "zip"].includes(item.format);
  return (
    <details>
      <summary>
        <BookOpen /> Installation guide <ChevronDown />
      </summary>
      {item.guide ? (
        <p className="library-notes">{item.guide}</p>
      ) : (
        <ol className="library-steps">
          <li>
            Download the file on the computer you use for {app}.
            {archive && " Extract the archive first."}
          </li>
          <li>
            {setupByFormat[item.format] ??
              (item.kind === "Plugin"
                ? "Close " +
                  app +
                  ". Follow the package instructions to install the plugin, then reopen the editor."
                : item.kind === "LUTs" || item.format === "cube"
                  ? "Open the colour controls in " +
                    app +
                    " and import the .cube file as a custom LUT."
                  : "Open " +
                    app +
                    " and import the included preset or template using the instructions in the pack.")}
          </li>
          {item.licence !== "none" && (
            <li>When prompted, paste the key from Plugin licence key above.</li>
          )}
          <li>
            Try the {item.kind === "Plugin" ? "plugin" : "effect"} on a test clip before using it in
            your project.
          </li>
        </ol>
      )}
      <Link
        className="hub-secondary"
        to="/finder"
        search={{ tab: "install", editor: item.tool, format: item.format }}
      >
        <BookOpen /> Installation assistant
      </Link>
    </details>
  );
}

export function LibraryProduct({
  data,
  job,
  item,
  updates,
  onDownload,
}: {
  data: Workspace;
  job: Job;
  item: LibraryItem;
  updates: boolean;
  onDownload: () => void;
}) {
  const latest = item.releases[0];
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const update = item.hasUpdate;
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  async function start() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const reply = await requestStudio({
        action: "libraryDownload",
        job: item.job,
        release: latest.id,
      });
      if (!active.current) return;
      if (!reply.downloadUrl) throw new Error();
      window.location.assign(reply.downloadUrl);
      onDownload();
    } catch (e) {
      setError(problem(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <article className="hub-card library-product">
      <header className="account-heading">
        <SoftwareMark tool={item.tool} />
        <div>
          <h2>{job.title}</h2>
          <p>
            {software[item.tool]} · {item.kind}
          </p>
        </div>
        <span className="library-version">v{latest.version}</span>
      </header>
      {update && (
        <span className="hub-badge">
          <RefreshCw /> Update available · {when(latest.created)}
        </span>
      )}
      <button type="button" className="hub-primary" onClick={start} disabled={busy}>
        <Download />{" "}
        {busy
          ? "Preparing file…"
          : update
            ? "Download update"
            : item.requested !== null
              ? "Re-download"
              : "Download product"}
      </button>
      {error && (
        <p className="hub-error" role="alert">
          {error}
        </p>
      )}
      <div className="library-tools">
        <Licence item={item} />
        <Installation item={item} />
        <details open={updates}>
          <summary>
            <History /> Product updates <ChevronDown />
          </summary>
          <div className="library-versions">
            {item.releases.map((release, index) => (
              <div key={release.id}>
                <div className="hub-line">
                  <b>
                    v{release.version} {index === 0 && "· Latest"}
                  </b>
                  <small>{when(release.created)}</small>
                </div>
                <p className="library-notes">
                  {release.notes ||
                    (index === item.releases.length - 1
                      ? "First release"
                      : "Updated product files")}
                </p>
              </div>
            ))}
          </div>
        </details>
      </div>
      <div className="hub-line library-receipt">
        <small>{when(job.created)}</small>
        <InvoiceButton data={data} job={job} />
      </div>
    </article>
  );
}
