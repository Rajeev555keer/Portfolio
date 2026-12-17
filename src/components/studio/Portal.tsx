import { AppLogin } from "./AppLogin";
import { useState, useEffect, useCallback, useRef, type ReactNode } from "react";
import {
  ArrowLeft,
  Cloud,
  HardDrive,
  LogOut,
  RefreshCw,
  ShieldCheck,
  ChevronRight,
} from "lucide-react";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { useInstalled } from "@/lib/installed";
import { announceAccountChange, requestStudio, StudioFailure } from "@/lib/studio-api";
import type { Workspace } from "@/lib/studio";
import { Dashboard } from "./Dashboard";
import { StudioForm, type Sheet } from "./StudioForm";
import profile from "@/assets/profile.png";

const landing = () =>
  typeof window === "undefined"
    ? "Overview"
    : window.location.hash === "#payments"
      ? "Payments"
      : window.location.hash === "#store"
        ? "Store"
        : "Overview";

export function Portal({ local }: { local: ReactNode }) {
  const installed = useInstalled();
  const navigate = useNavigate();
  const fromLibrary = useRouterState({ select: (s) => s.location.hash === "library" });
  const [device, setDevice] = useState(false);
  const [workspace, setWorkspace] = useState<Workspace | null>();
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const pending = useRef(false);
  const epoch = useRef(0);
  function invalidate() {
    epoch.current++;
    pending.current = false;
  }
  const [progress, setProgress] = useState("");
  const owner = workspace?.user.role === "admin";
  const [screen, setScreen] = useState(landing);

  function open(next: Sheet | null) {
    setError("");
    setNotice("");
    setProgress("");
    setSheet(next);
  }
  const run = useCallback(async (body?: Record<string, unknown>, success = "") => {
    if (pending.current) return;
    const stamp = ++epoch.current;
    pending.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const reply = await requestStudio(body);
      if (stamp !== epoch.current) return;
      if (!("workspace" in reply)) throw new Error("Studio unavailable. Refresh to try again.");
      setWorkspace(reply.workspace ?? null);
      if (body || !reply.workspace) setSheet(null);
      if (body?.action === "logout") {
        setScreen(landing());
        announceAccountChange();
      }
      if (reply.invite)
        setSheet({ kind: "code", code: reply.invite, email: String(body?.email || "") });
      else if (reply.order) {
        setScreen("Payments");
        setSheet({ kind: "payment", jobId: reply.order });
      } else setNotice(success);
    } catch (e) {
      if (stamp !== epoch.current) return;
      if (e instanceof StudioFailure && e.status === 401) {
        setWorkspace(null);
        setSheet(null);
        if (!body) return;
      }
      setError(e instanceof Error ? e.message : "Connection failed.");
    } finally {
      if (stamp === epoch.current) {
        pending.current = false;
        setBusy(false);
        setProgress("");
      }
    }
  }, []);
  useEffect(() => {
    void run();
    function reset(event: StorageEvent) {
      if (event.key !== "rk.account.changed") return;
      invalidate();
      setBusy(false);
      setSheet(null);
      setWorkspace(null);
      setScreen(landing());
      void run();
    }
    function routeSection() {
      if (["#payments", "#store"].includes(window.location.hash)) setScreen(landing());
    }
    window.addEventListener("hashchange", routeSection);
    window.addEventListener("storage", reset);
    return () => {
      invalidate();
      window.removeEventListener("hashchange", routeSection);
      window.removeEventListener("storage", reset);
    };
  }, [run]);
  useEffect(() => {
    if (!workspace || sheet || device) return;
    const refresh = () => {
      if (!document.hidden) void run();
    };
    document.addEventListener("visibilitychange", refresh);
    const timer = window.setInterval(refresh, 120000);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [workspace, sheet, device, run]);
  if (device && installed)
    return (
      <>
        <button className="studio-device-link" onClick={() => setDevice(false)}>
          <ArrowLeft />
          Cloud dashboard
        </button>
        {local}
      </>
    );
  return (
    <section className={"rk-hub " + (installed ? "app-page" : "browser-hub")}>
      <header className="hub-header">
        <div className="hub-identity">
          <img src={profile} alt="" />
          <div>
            <span>
              {workspace ? (owner ? "Admin dashboard" : "Client dashboard") : "Rajeev Keer"}
            </span>
            <h1>{workspace ? workspace.user.name : "PreStore"}</h1>
          </div>
        </div>
        <div className="hub-actions">
          {workspace && (
            <button
              title="Refresh"
              aria-label="Refresh dashboard"
              disabled={busy}
              onClick={() => run(undefined, "Up to date")}
            >
              <RefreshCw className={busy ? "animate-spin" : ""} />
            </button>
          )}
          {workspace ? (
            <button
              title="Sign out"
              aria-label="Sign out"
              disabled={busy}
              onClick={() => run({ action: "logout" })}
            >
              <LogOut />
            </button>
          ) : (
            <ShieldCheck />
          )}
        </div>
      </header>
      {workspace === undefined ? (
        <div className="hub-card hub-empty" role="status">
          <Cloud />
          <h2>{error ? "Unable to load studio" : "Opening studio…"}</h2>
          {error && (
            <button className="hub-primary" onClick={() => run()}>
              Try again
            </button>
          )}
        </div>
      ) : !workspace ? (
        <AppLogin
          onSignedIn={(data) => {
            invalidate();
            setBusy(false);
            setWorkspace(data);
            setScreen(landing());
            open(null);
            if (fromLibrary)
              void navigate({ to: "/library", search: { app: undefined }, replace: true });
          }}
        />
      ) : (
        <>
          {!sheet && error && (
            <div role="alert" className="hub-error">
              {error}
            </div>
          )}
          {notice && (
            <div className="hub-success" role="status">
              {notice}
            </div>
          )}
          <Dashboard
            data={workspace}
            screen={screen}
            change={(next) => {
              open(null);
              setScreen(next);
            }}
            open={open}
            busy={busy}
            run={run}
          />
          {sheet && (
            <StudioForm
              key={sheet.kind}
              data={workspace}
              sheet={sheet}
              close={() => open(null)}
              error={error}
              busy={busy}
              run={run}
              progress={progress}
              setProgress={setProgress}
            />
          )}
        </>
      )}
      {installed && (!workspace || owner) && (
        <button className="hub-local" onClick={() => setDevice(true)}>
          <HardDrive />
          <span>
            <strong>On this device</strong>
            <small>Open the original offline tracker</small>
          </span>
          <ChevronRight />
        </button>
      )}
    </section>
  );
}
