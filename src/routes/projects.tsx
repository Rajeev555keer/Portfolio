import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { CalendarDays, Check, CircleCheck, Clapperboard, Pencil, Plus, Share2 } from "lucide-react";
import { motion } from "motion/react";
import { ProjectEditor } from "@/components/ProjectEditor";
import { useInstalled } from "@/lib/installed";
import {
  finalStage,
  formatDay,
  percent,
  projectKey,
  readProjects,
  stages,
  statusText,
  type TrackedProject,
} from "@/lib/project-tracker";

export const Route = createFileRoute("/projects")({
  head: () => ({
    meta: [{ title: "Projects — Rajeev Keer" }, { name: "robots", content: "noindex" }],
  }),
  component: ProjectsPage,
});

function ProjectsPage() {
  const installed = useInstalled();
  if (!installed) {
    return (
      <div className="mx-auto max-w-md px-6 pt-40 pb-24">
        <h1 className="text-3xl font-semibold">Project tracker</h1>
        <p className="mt-3 text-muted-foreground">
          Open the installed Rajeev Keer app on the device where you saved your projects.
        </p>
      </div>
    );
  }
  return <Tracker />;
}

function list() {
  try {
    return readProjects();
  } catch {
    return null;
  }
}

function Tracker() {
  const [items, setItems] = useState(list);
  const [complete, setComplete] = useState(
    () => !!items?.length && items.every((item) => item.stage === finalStage),
  );
  const [editor, setEditor] = useState<TrackedProject | "new" | null>(null);
  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === projectKey || event.key === null) setItems(list());
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);
  const finished = (items ?? []).filter((p) => p.stage === finalStage);
  const current = (items ?? []).filter((p) => p.stage !== finalStage);
  const shown = complete ? finished : current;
  const add = (
    <button type="button" className="app-primary px-4" onClick={() => setEditor("new")}>
      <Plus size={18} />
      New project
    </button>
  );

  return (
    <section className="app-page app-tracker">
      <div className="flex items-center justify-between gap-2">
        <h1>Projects</h1>
        {!!items?.length && add}
      </div>
      {items === null ? (
        <p className="mt-6" role="alert">
          Projects could not be loaded. Check site storage on this device and reopen the app.
        </p>
      ) : items.length === 0 ? (
        <div className="tracker-empty">
          <div className="tracker-art" aria-hidden="true">
            <Clapperboard />
            <div>
              <span />
              <span />
              <span />
              <span />
            </div>
          </div>
          <h2>Track your first project</h2>
          <p>Set a deadline, update each stage and share progress from brief to delivery.</p>
          {add}
        </div>
      ) : (
        <>
          <div className="app-options" role="group" aria-label="Filter projects">
            {[false, true].map((done) => (
              <button
                key={String(done)}
                type="button"
                aria-pressed={complete === done}
                onClick={() => setComplete(done)}
              >
                {complete === done && (
                  <motion.span
                    className="app-choice"
                    layoutId="tracker-tab"
                    transition={{ type: "spring", stiffness: 410, damping: 35 }}
                  />
                )}
                {done ? "Delivered" : "Active"} · {done ? finished.length : current.length}
              </button>
            ))}
          </div>
          <div className="grid gap-4" aria-live="polite">
            {shown.map((item) => (
              <ProjectCard key={item.id} item={item} edit={() => setEditor(item)} />
            ))}
            {!shown.length && (
              <p className="my-10 text-center text-muted-foreground">
                {complete ? "No deliveries yet." : "All projects delivered."}
              </p>
            )}
          </div>
        </>
      )}
      {items && (
        <p className="tracker-footnote">
          Saved on this device only. Clearing app data removes projects.
        </p>
      )}
      {editor && (
        <ProjectEditor
          item={editor === "new" ? undefined : editor}
          onClose={() => setEditor(null)}
          onSaved={(next, removed) => {
            if (!removed) setComplete(next[0].stage === finalStage);
            else if (next.length > 0 && next.every((p) => (p.stage === finalStage) !== complete))
              setComplete(!complete);
            setItems(next);
            setEditor(null);
          }}
        />
      )}
    </section>
  );
}

function ProjectCard({ item, edit }: { item: TrackedProject; edit: () => void }) {
  const [feedback, setFeedback] = useState("");
  const value = percent(item.stage);
  const done = item.stage === finalStage;
  const overdue =
    !done && !!item.deadline && new Date(item.deadline + "T23:59:59.999").getTime() < Date.now();

  async function share() {
    const text = statusText(item);
    setFeedback("");
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ text });
        return;
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      setFeedback("Update copied");
    } catch {
      setFeedback(text);
    }
  }

  return (
    <article className="tracker-card glass" data-delivered={done}>
      <div className="flex items-center justify-between gap-2">
        <span className="tracker-stage">
          {done ? <CircleCheck /> : <Clapperboard />}
          {stages[item.stage]}
        </span>
        <strong className="tabular-nums">{value}%</strong>
      </div>
      <h2>{item.name}</h2>
      <div
        className="tracker-rail"
        role="progressbar"
        aria-label={item.name}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={value}
      >
        {stages.slice(1).map((step, i) => (
          <span key={step} data-filled={i < item.stage} />
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        {item.deadline && (
          <span
            className={
              overdue ? "flex items-center gap-1 text-destructive" : "flex items-center gap-1"
            }
          >
            <CalendarDays /> {overdue ? "Overdue" : "Target"} {formatDay(item.deadline)}
          </span>
        )}
        <span>Updated {formatDay(item.updated)}</span>
      </div>
      {item.notes && (
        <p className="mt-4 text-sm whitespace-pre-wrap text-muted-foreground">{item.notes}</p>
      )}
      <div className="mt-5 flex gap-2">
        <button
          className="app-primary flex-1"
          onClick={() => {
            setFeedback("");
            edit();
          }}
        >
          <Pencil />
          Update
        </button>
        <button className="tracker-action flex-1" onClick={share}>
          <Share2 />
          Share update
        </button>
      </div>
      {feedback && (
        <p role="status" className="mt-3 text-sm whitespace-pre-wrap">
          {feedback === "Update copied" && <Check className="inline" />} {feedback}
        </p>
      )}
    </article>
  );
}
