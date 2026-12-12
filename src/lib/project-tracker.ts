import { z } from "zod";

export const stages = ["Brief", "Editing", "Review", "Revisions", "Delivered"] as const;
export const finalStage = stages.length - 1;
const stage = z.number().int().min(0).max(finalStage);
const project = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1).max(80),
  deadline: z.union([z.string().date(), z.literal("")]),
  notes: z.string().max(500),
  stage,
  updated: z.number(),
  history: z.array(z.object({ stage, at: z.number() })),
});

export type TrackedProject = z.infer<typeof project>;
export type ProjectDraft = Pick<TrackedProject, "name" | "deadline" | "notes" | "stage">;
export const projectKey = "rk.projects.v1";

export function readProjects(): TrackedProject[] {
  const raw = localStorage.getItem(projectKey);
  return raw === null ? [] : z.array(project).parse(JSON.parse(raw));
}

// Read again on each write to preserve unrelated changes from another window.
export function saveProject(draft: ProjectDraft, previous?: TrackedProject) {
  const all = readProjects();
  if (
    previous &&
    !all.some((item) => item.id === previous.id && item.updated === previous.updated)
  ) {
    throw new Error("This project changed. Close and reopen it before editing.");
  }
  const now = Date.now();
  const history = previous?.history ?? [];
  const entry = project.parse({
    ...draft,
    id: previous?.id ?? crypto.randomUUID(),
    updated: now,
    history:
      previous?.stage === draft.stage ? history : [...history, { stage: draft.stage, at: now }],
  });
  const items = [entry, ...all.filter((item) => item.id !== entry.id)];
  localStorage.setItem(projectKey, JSON.stringify(items));
  return items;
}

export function removeProject(id: string) {
  const items = readProjects().filter((item) => item.id !== id);
  localStorage.setItem(projectKey, JSON.stringify(items));
  return items;
}

export function formatDay(value: number | string) {
  const date = new Date(typeof value === "number" ? value : value + "T00:00:00");
  return date.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

export function percent(index: number) {
  return Math.round((index / finalStage) * 100);
}

// Do not include the private notes or the original brief in a client update.
export function statusText(item: TrackedProject) {
  return [
    item.name,
    stages[item.stage] + " · " + percent(item.stage) + "%",
    item.deadline && "Target date · " + formatDay(item.deadline),
    "Updated " + formatDay(item.updated),
  ]
    .filter(Boolean)
    .join("\n");
}
