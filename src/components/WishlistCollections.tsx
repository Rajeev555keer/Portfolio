import { useEffect, useState, type ReactNode } from "react";
import { FolderPlus, Trash2 } from "lucide-react";
import type { Pack } from "@/lib/store";
type Collection = { id: string; name: string; ids: string[] };
const storageKey = "prestore.collections.v1";
function clean(value: unknown): Collection[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 20).flatMap((v): Collection[] => {
    if (!v || typeof v.id !== "string" || typeof v.name !== "string" || !Array.isArray(v.ids)) return [];
    const name = v.name.trim().slice(0, 36);
    if (!name) return [];
    return [{ id: v.id.slice(0, 45), name, ids: v.ids.filter((i: unknown): i is string => typeof i === "string").slice(0, 100) }];
  });
}
export function WishlistCollections({
  savedPacks, children,
}: {
  savedPacks: Pack[];
  children: (visible: Pack[]) => ReactNode;
}) {
  const [collections, setCollections] = useState<Collection[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [active, setActive] = useState("all");
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    try { setCollections(clean(JSON.parse(localStorage.getItem(storageKey) || "[]"))); }
    catch { setError("Collection data couldn't be loaded on this device."); }
    setLoaded(true);
  }, []);
  function save(next: Collection[]) {
    setCollections(next);
    try { localStorage.setItem(storageKey, JSON.stringify(next)); setError(""); }
    catch { setError("Device storage is unavailable. Changes may not remain after closing."); }
  }
  const current = collections.find((c) => c.id === active);
  const visible = current ? savedPacks.filter((pack) => current.ids.includes(pack.id)) : savedPacks;
  return (
    <section className="ps-collections" aria-label="Wishlist collections">
      <div className="ps-collections-head"><strong>My collections</strong><small>Private on this device</small></div>
      <div className="ps-collection-pills" role="group" aria-label="Choose collection">
        <button type="button" aria-pressed={active === "all"} onClick={() => setActive("all")}>All saved ({savedPacks.length})</button>
        {collections.map((c) => <button type="button" aria-pressed={active === c.id} key={c.id} onClick={() => setActive(c.id)}>{c.name} ({savedPacks.filter((p) => c.ids.includes(p.id)).length})</button>)}
      </div>
      <form className="ps-collection-create" onSubmit={(e) => {
        e.preventDefault();
        const name = draft.trim().slice(0,36);
        if(!name || collections.length >= 20) return;
        const id = Date.now().toString(36) + Math.random().toString(36).slice(2,7);
        save([...collections,{id,name,ids:[]}]);
        setDraft(""); setActive(id);
      }}>
        <input value={draft} maxLength={36} onChange={(e)=>setDraft(e.target.value)} placeholder="New collection (e.g. Wedding)" aria-label="New collection name" />
        <button disabled={!draft.trim()||collections.length >=20} type="submit"><FolderPlus aria-hidden="true" /> Create</button>
      </form>
      {current && (
        <div className="ps-collection-manage">
          <p>Choose saved products for <strong>{current.name}</strong>:</p>
          <div className="ps-collection-items">
            {savedPacks.map((p)=><label key={p.id}>
              <input type="checkbox" checked={current.ids.includes(p.id)} onChange={(e)=>{
                save(collections.map((c)=>c.id!==active?c:{...c,ids:e.target.checked?[...new Set([...c.ids,p.id])]:c.ids.filter(id=>id!==p.id)}));
              }}/>{p.name}
            </label>)}
          </div>
          <button className="ps-danger" type="button" onClick={()=>{
            save(collections.filter((c)=>c.id!==active));setActive("all");
          }}><Trash2 aria-hidden="true" /> Delete collection</button>
        </div>
      )}
      {error && <p role="status" className="ps-error">{error}</p>}
      {!loaded && <p role="status">Loading collections…</p>}
      {visible.length ? children(visible) : <div className="rk-hub hub-card"><p>No products in this collection yet. Tick saved products above to add them.</p></div>}
    </section>
  );
}
