import { useEffect, useRef, useState, type ReactNode } from "react";
import { requestStudio, StudioFailure } from "@/lib/studio-api";
import type { Workspace } from "@/lib/studio";

export function AccountPanel({
  children,
}: {
  children: (
    data: Workspace | null,
    refresh: () => void,
    signedIn: (data: Workspace) => void,
  ) => ReactNode;
}) {
  const [workspace, setWorkspace] = useState<Workspace | null>();
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);

  const version = useRef(0);
  useEffect(() => {
    let active = true;
    async function refresh() {
      const current = ++version.current;
      setFailed(false);
      try {
        const reply = await requestStudio();
        if (active && version.current === current) setWorkspace(reply.workspace ?? null);
      } catch (error) {
        if (!active || current !== version.current) return;
        if (error instanceof StudioFailure && error.status === 401) setWorkspace(null);
        else setFailed(true);
      }
    }
    function changed(event: StorageEvent) {
      if (event.key !== "rk.account.changed") return;
      setWorkspace(undefined);
      void refresh();
    }
    function visible() {
      if (!document.hidden) void refresh();
    }
    void refresh();
    window.addEventListener("storage", changed);
    document.addEventListener("visibilitychange", visible);
    return () => {
      active = false;
      window.removeEventListener("storage", changed);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [retry]);

  if (failed)
    return (
      <div className="hub-card">
        <p role="alert">Couldn’t load your account. Check your connection.</p>
        <button className="hub-secondary" onClick={() => setRetry((n) => n + 1)}>
          Try again
        </button>
      </div>
    );
  if (workspace === undefined)
    return (
      <div className="hub-card" role="status">
        Loading account…
      </div>
    );
  return children(
    workspace,
    () => {
      setWorkspace(undefined);
      setRetry((n) => n + 1);
    },
    (data) => {
      version.current++;
      setFailed(false);
      setWorkspace(data);
    },
  );
}
