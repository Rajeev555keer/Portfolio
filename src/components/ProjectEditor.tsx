import { useState, type FormEvent } from "react";
import { Check, Trash2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import {
  formatDay,
  removeProject,
  saveProject,
  stages,
  type ProjectDraft,
  type TrackedProject,
} from "@/lib/project-tracker";

type Props = {
  item?: TrackedProject;
  initial?: Partial<ProjectDraft>;
  onClose: () => void;
  onSaved: (items: TrackedProject[], removed: boolean) => void;
};

export function ProjectEditor({ item, initial, onClose, onSaved }: Props) {
  const [name, setName] = useState(item?.name ?? initial?.name ?? "");
  const [deadline, setDeadline] = useState(item?.deadline ?? initial?.deadline ?? "");
  const [notes, setNotes] = useState(item?.notes ?? "");
  const [stage, setStage] = useState(item?.stage ?? 0);
  const [error, setError] = useState("");
  const [deleting, setDeleting] = useState(false);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!name.trim()) return setError("Enter a project name.");
    try {
      onSaved(
        saveProject({ name: name.trim(), deadline, stage, notes: notes.trim() }, item),
        false,
      );
    } catch (e) {
      setError(
        e instanceof Error && e.message.startsWith("This project changed")
          ? e.message
          : "Could not save on this device. Check available space and site storage.",
      );
    }
  }

  function remove() {
    if (!item) return;
    try {
      onSaved(removeProject(item.id), true);
    } catch {
      setError("Could not remove this project from this device.");
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="project-sheet">
        <div>
          <DialogTitle>
            {deleting ? "Remove project?" : item ? "Update project" : "New project"}
          </DialogTitle>
          <DialogDescription>
            {deleting
              ? "This removes the project and its history from this device."
              : "Saved on this device only. You control the stage."}
          </DialogDescription>
        </div>
        {deleting ? (
          <div className="flex gap-3">
            <button className="tracker-action flex-1" onClick={() => setDeleting(false)}>
              Cancel
            </button>
            <button className="tracker-action flex-1 text-destructive" onClick={remove}>
              Remove project
            </button>
          </div>
        ) : (
          <form onSubmit={submit} className="grid min-w-0 gap-4">
            <label>
              Project name
              <input
                required
                maxLength={80}
                placeholder="e.g. Channel launch reel"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <fieldset>
              <legend>Current stage</legend>
              <div className="stage-choices">
                {stages.map((label, i) => (
                  <button
                    type="button"
                    aria-pressed={i === stage}
                    key={label}
                    onClick={() => setStage(i)}
                  >
                    {i === stage && <Check size={15} aria-hidden="true" />}
                    {label}
                  </button>
                ))}
              </div>
            </fieldset>
            <label>
              Deadline <span>(optional)</span>
              <input type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
            </label>
            <label>
              Private notes <span>(optional)</span>
              <textarea
                rows={2}
                maxLength={500}
                placeholder="Next steps or feedback"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </label>
            {item && (
              <details>
                <summary>Stage history</summary>
                <ol>
                  {item.history.map((entry, i) => (
                    <li key={i} className="mt-2 flex justify-between gap-2 text-sm">
                      {stages[entry.stage]}
                      <span className="text-muted-foreground">{formatDay(entry.at)}</span>
                    </li>
                  ))}
                </ol>
              </details>
            )}
            <div className="flex gap-2">
              {item && (
                <button
                  type="button"
                  className="tracker-action text-destructive"
                  aria-label="Remove project"
                  onClick={() => setDeleting(true)}
                >
                  <Trash2 size={19} />
                </button>
              )}
              <button className="app-primary flex-1" type="submit">
                {item ? "Save changes" : "Create project"}
              </button>
            </div>
          </form>
        )}
        {error && (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}
