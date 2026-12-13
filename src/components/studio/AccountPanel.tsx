import { useEffect, useState, type ReactNode } from "react";
import { requestStudio, StudioFailure } from "@/lib/studio-api";
import type { Workspace } from "@/lib/studio";

export function AccountPanel({
  children,
}: {
  children: (data: Workspace | null, refresh: () => void) => ReactNode;
}) {
  const [workspace, setWorkspace] = useState<Workspace | null>();
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let version = 0;
    async function refresh() {
      const current = ++version;
      setFailed(false);
      try {
        const reply = await requestStudio();
        if (version === current) setWorkspace(reply.workspace ?? null);
      } catch (error) {
        if (current !== version) return;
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
      version++;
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
  return children(workspace, () => {
    setWorkspace(undefined);
    setRetry((n) => n + 1);
  });
}
