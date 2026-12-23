import type { Options, Cue } from "./plan";
import type { Clip, Song } from "./media";

export type Project = { clips: Clip[]; song?: Song; options: Options; cues: Cue[] };
type Draft = {
  clips: Pick<Clip, "file" | "start" | "duration" | "focus">[];
  song?: Pick<Song, "file" | "start">;
  options: Options;
  cues: Cue[];
};

// Only persist media on explicit save. File objects are structured clones,
// never temporary blob URLs. Keep decoded buffers out of device storage.
function draftStore<T>(operation: (store: IDBObjectStore) => IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    const request = indexedDB.open("prestore-reel", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("projects");
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      try {
        const tx = db.transaction("projects", "readwrite");
        const result = operation(tx.objectStore("projects"));
        tx.oncomplete = () => resolve(result.result);
        tx.onabort = () => reject(tx.error);
      } catch (error) {
        reject(error);
      } finally {
        db.close();
      }
    };
  });
}

export const hasDraft = async () => !!(await draftStore((s) => s.count("recent")));
export const clearDraft = () => draftStore((s) => s.delete("recent"));
export function saveDraft({ clips, song, options, cues }: Project) {
  const copy: Draft = {
    clips: clips.map(({ file, start, duration, focus }) => ({ file, start, duration, focus })),
    song: song && { file: song.file, start: song.start },
    options,
    cues,
  };
  return draftStore((s) => s.put(copy, "recent"));
}

export async function readDraft(signal: AbortSignal): Promise<Project> {
  const saved: Draft | undefined = await draftStore((s) => s.get("recent"));
  if (!saved) throw Error("Missing draft");
  const { openClip, openSong } = await import("./media");
  const clips: Clip[] = [];
  for (const item of saved.clips) {
    signal.throwIfAborted();
    clips.push({
      ...(await openClip(item.file, signal, item.start, item.duration)),
      focus: item.focus,
    });
  }
  const song = saved.song && (await openSong(saved.song.file, signal, saved.song.start));
  return { ...saved, clips, song };
}
