import { useRef, useState, type FormEvent } from "react";
import { Check, Copy, ShieldCheck } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { readProjects, stages } from "@/lib/project-tracker";
import { type Workspace, dayIST, money } from "@/lib/studio";
import { uploadAsset } from "@/lib/studio-api";
import { software } from "@/lib/store";
import { site } from "@/data/site";

const titles = {
  invite: "Add client",
  code: "Client invitation",
  client: "Manage client",
  project: "New project",
  revision: "Request revision",
  order: "New product order",
  product: "Upload product",
  release: "Product updates",
  assignLicence: "Assign licence key",
  coupon: "Create coupon",
  payment: "Log payment",
  void: "Reverse payment",
};
export type Sheet = {
  kind: keyof typeof titles;
  jobId?: string;
  clientId?: string;
  code?: string;
  email?: string;
  paymentId?: string;
  productId?: string;
  collection?: boolean;
  useDraft?: boolean;
};
type Props = {
  sheet: Sheet;
  data: Workspace;
  close: () => void;
  error: string;
  busy: boolean;
  run: (body: Record<string, unknown>, success: string) => Promise<void>;
  progress: string;
  setProgress: (p: string) => void;
};

export function StudioForm({ sheet, data, close, error, busy, run, progress, setProgress }: Props) {
  const { kind } = sheet;
  const product = data.products.find((p) => p.id === sheet.productId);
  const collection = sheet.collection;
  const [productKind, setProductKind] = useState<string>(
    product?.kind ?? (collection ? "LUTs" : "Plugin"),
  );
  const [licensing, setLicensing] = useState<string>(product?.licensing ?? "none");
  const [replaceFile, setReplaceFile] = useState(false);
  const current = data.jobs.find((j) => j.id === sheet.jobId);
  const client = data.clients.find((c) => c.id === sheet.clientId);
  const clients = data.clients.filter(
    (c) => (kind !== "project" || !c.shopper) && (c.enabled || c.id === current?.client),
  );
  const unpaid = data.jobs.filter((j) => j.fee > j.paid);
  const available = data.products.filter((p) => p.active);
  const needsClient = ["project", "order"].includes(kind) && !clients.length;
  const [selected, setSelected] = useState(sheet.jobId ?? unpaid[0]?.id);
  const job = unpaid.find((j) => j.id === selected);
  const [copied, setCopied] = useState(false);
  const [problem, setProblem] = useState("");
  const [uploading, setUploading] = useState(false);
  const [reset, setReset] = useState(false);
  const [requestId] = useState(() => crypto.randomUUID());
  const [local] = useState(() => {
    try {
      return kind === "project" && !current
        ? readProjects().filter((item) => !data.jobs.some((j) => j.imported === item.id))
        : [];
    } catch {
      return [];
    }
  });
  const [source, setSource] = useState("");
  const draft = local.find((p) => p.id === source);
  const [stage, setStage] = useState(current?.stage ?? 0);
  const sending = useRef(false);
  const locked = busy || uploading;
  const codeText =
    "Open " +
    site.url +
    "/projects and choose Activate account.\nEmail: " +
    sheet.email +
    "\nOne-time code: " +
    sheet.code +
    "\nValid for 48 hours.";
  const title = current && kind === "project" ? "Edit project" : titles[kind];
  const chooseClient = (
    <label>
      Client
      <select
        name="client"
        required
        defaultValue={sheet.clientId ?? current?.client ?? ""}
        disabled={!!current}
      >
        <option value="" disabled>
          Select a client
        </option>
        {clients.map((c) => (
          <option value={c.id} key={c.id}>
            {c.name} · {c.email}
          </option>
        ))}
      </select>
    </label>
  );
  const blocked = needsClient
    ? "Add an active client first."
    : kind === "payment" && !unpaid.length
      ? "There are no outstanding balances. Create a project or product order first."
      : kind === "order" && !available.length
        ? "Publish a product in Store before adding an order."
        : "";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked || sending.current) return;
    setProblem("");
    const fields = new FormData(event.currentTarget);
    const get = (key: string) => String(fields.get(key) ?? "").trim();
    const readFile = async (key: string, label: string) => {
      const part = fields.get(key);
      if (!(part instanceof File) || !part.name) return undefined;
      setUploading(true);
      setProgress("Uploading " + label + "…");
      return uploadAsset(part, (n) => setProgress(label + " · " + n + "%"), key === "demo");
    };
    sending.current = true;
    try {
      switch (kind) {
        case "invite":
          return await run(
            { action: kind, email: get("email"), name: get("name") },
            "Client added",
          );
        case "client":
          return await run(
            { action: kind, id: client?.id, name: get("name"), enabled: get("active") === "on" },
            "Customer saved",
          );
        case "project": {
          const preview = await readFile("preview", "Video preview");
          const delivery = await readFile("delivery", "Final delivery");
          setProgress("Saving project…");
          return await run(
            {
              action: kind,
              id: current?.id,
              version: current?.version,
              imported: draft?.id,
              client: current?.client ?? get("client"),
              title: get("title"),
              due: get("due"),
              stage,
              fee: Number(get("fee")),
              notes: get("notes"),
              preview,
              delivery,
            },
            "Project saved",
          );
        }
        case "order":
          return await run(
            { action: kind, client: get("client"), product: get("product"), coupon: get("coupon") },
            "Order saved",
          );
        case "assignLicence":
          return await run(
            { action: kind, job: sheet.jobId, key: get("licence") },
            "Licence key assigned",
          );
        case "release":
        case "product": {
          if (
            replaceFile &&
            product &&
            get("version").toLowerCase() === product.version.toLowerCase()
          ) {
            setProblem("Use a new version number for the updated file.");
            return;
          }
          const file = await readFile("file", "Product");
          const demo = await readFile("demo", "Public video");
          const library = {
            demo: demo ?? (get("removeDemo") ? "" : undefined),
            compatibility: get("compatibility"),
            contents: get("contents"),
            version: get("version") || product?.version,
            guide: get("guide"),
            notes: get("notes"),
            licensing: productKind === "Plugin" ? licensing : "none",
            file,
          };
          if (kind === "release") {
            return await run(
              { action: kind, product: product?.id, revision: product?.revision, ...library },
              file ? "Update published to buyers" : "Library details saved",
            );
          }
          setProgress("Publishing product…");
          return await run(
            {
              action: kind,
              name: get("name"),
              description: get("description"),
              price: Number(get("price")),
              useDraft: sheet.useDraft,
              tool: get("tool"),
              kind: get("kind"),
              ...library,
            },
            "Product published",
          );
        }
        case "payment":
          return await run(
            {
              action: kind,
              job: selected,
              id: requestId,
              amount: Number(get("amount")),
              day: get("day"),
              method: get("method"),
              reference: get("reference"),
            },
            "Payment recorded",
          );
        case "coupon":
          return await run(
            {
              action: kind,
              code: get("code"),
              percent: Number(get("percent")),
              expires: get("expires"),
            },
            "Coupon created",
          );
        case "void":
          return await run(
            { action: kind, id: sheet.paymentId, job: sheet.jobId },
            "Payment reversed",
          );
        case "revision":
          return await run(
            { action: kind, job: sheet.jobId, message: get("message") },
            "Revision requested",
          );
      }
    } catch (e) {
      setProblem(e instanceof Error ? e.message : "Check the file and try again.");
    } finally {
      setUploading(false);
      sending.current = false;
      setProgress("");
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(value) => {
        if (!value && !locked) close();
      }}
    >
      <DialogContent
        className="rk-hub studio-sheet"
        onInteractOutside={(e) => {
          if (kind === "code" || locked) e.preventDefault();
        }}
        onEscapeKeyDown={(e) => {
          if (locked) e.preventDefault();
        }}
      >
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription className={blocked ? "" : "sr-only"}>
          {blocked || "Studio dashboard · " + title}
        </DialogDescription>
        {blocked ? (
          <button className="hub-secondary" onClick={close}>
            Go back
          </button>
        ) : kind === "code" ? (
          <>
            <p>
              Copy this single-use code now and send it privately to the client. It won’t be shown
              again.
            </p>
            <textarea
              aria-label="Invitation"
              readOnly
              className="hub-secret"
              rows={7}
              value={codeText}
              onFocus={(e) => e.target.select()}
            />
            <button
              className="hub-primary"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(codeText);
                  setCopied(true);
                } catch {
                  setProblem("Select the invitation above and copy it manually.");
                }
              }}
            >
              {copied ? <Check /> : <Copy />}
              {copied ? "Copied" : "Copy invitation"}
            </button>
            {problem && <p>{problem}</p>}
            <button className="hub-plain" onClick={close}>
              Done
            </button>
          </>
        ) : (
          <form className="hub-form" onSubmit={submit}>
            {kind === "invite" && (
              <>
                <label>
                  Client name
                  <input required maxLength={100} name="name" placeholder="Full name" />
                </label>
                <label>
                  Email address
                  <input
                    required
                    maxLength={180}
                    type="email"
                    name="email"
                    placeholder="client@example.com"
                  />
                </label>
                <p className="hub-hint">
                  <ShieldCheck />
                  You’ll get a private activation code to share.
                </p>
              </>
            )}
            {kind === "client" && client && (
              <>
                <label>
                  Client name
                  <input name="name" defaultValue={client.name} required maxLength={100} />
                </label>
                <p>{client.email}</p>
                <label className="hub-check">
                  <input type="checkbox" name="active" defaultChecked={!!client.enabled} />
                  Allow account access
                </label>
                {!!client.enabled && (
                  <div className="hub-well">
                    {reset ? (
                      <>
                        <p>
                          Resetting signs this client out, disables the old password and replaces
                          any previous code.
                        </p>
                        <button
                          type="button"
                          disabled={locked}
                          className="hub-secondary"
                          onClick={() =>
                            run({ action: "invite", id: client.id, email: client.email }, "")
                          }
                        >
                          Confirm reset
                        </button>
                      </>
                    ) : (
                      <button type="button" className="hub-plain" onClick={() => setReset(true)}>
                        Reset access &amp; issue a new code
                      </button>
                    )}
                  </div>
                )}
              </>
            )}
            {kind === "project" && (
              <>
                {local.length > 0 && (
                  <label>
                    Start from
                    <select
                      value={source}
                      onChange={(e) => {
                        const value = e.target.value;
                        setSource(value);
                        setStage(local.find((p) => p.id === value)?.stage ?? 0);
                      }}
                    >
                      <option value="">Blank project</option>
                      {local.map((p) => (
                        <option key={p.id} value={p.id}>
                          This device · {p.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {draft && (
                  <p>
                    The original stays on this device. The current stage, deadline and private notes
                    will be copied.
                  </p>
                )}
                {chooseClient}
                <div key={source} className="hub-form">
                  <label>
                    Project name
                    <input
                      required
                      maxLength={100}
                      name="title"
                      defaultValue={current?.title ?? draft?.name}
                      placeholder="e.g. Brand film"
                    />
                  </label>
                  <label>
                    Project fee (₹)
                    <input
                      required
                      inputMode="numeric"
                      type="number"
                      min="0"
                      max="100000000"
                      name="fee"
                      defaultValue={current?.fee}
                      placeholder="0"
                    />
                  </label>
                  <label>
                    Deadline
                    <input type="date" name="due" defaultValue={current?.due ?? draft?.deadline} />
                  </label>
                  <label>
                    Stage
                    <select value={stage} onChange={(e) => setStage(Number(e.target.value))}>
                      {stages.map((s, i) => (
                        <option value={i} key={s}>
                          {s} · {i * 25}%
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Private notes
                    <textarea
                      name="notes"
                      rows={2}
                      maxLength={1000}
                      defaultValue={current?.notes ?? draft?.notes}
                      placeholder="Only visible to you"
                    />
                  </label>
                </div>
                <label>
                  {current?.preview ? "Replace video preview" : "Video preview"}
                  <input type="file" name="preview" accept=".mp4,.webm" />
                </label>
                <label>
                  {current?.attached ? "Replace final file" : "Final file"}
                  <input
                    type="file"
                    name="delivery"
                    accept=".mp4,.webm,.mov,.pdf,.zip,.rar,.7z"
                    required={stage === 4 && !current?.attached}
                  />
                </label>
                <p>
                  Preview in MP4 or WebM. Files up to 512 MB each. Delivered makes the final file
                  available to the client, even with a balance due.
                </p>
              </>
            )}
            {kind === "revision" && (
              <>
                <strong>{current?.title}</strong>
                <label>
                  Requested changes
                  <textarea
                    required
                    name="message"
                    maxLength={1000}
                    rows={5}
                    placeholder="00:25 — Please change the music here."
                  />
                </label>
              </>
            )}
            {kind === "product" && (
              <>
                <label>
                  Product name
                  <input
                    required
                    name="name"
                    maxLength={100}
                    defaultValue={collection ? "RK Color Studio" : ""}
                  />
                </label>
                <label>
                  Description
                  <textarea
                    name="description"
                    required
                    maxLength={1000}
                    rows={3}
                    defaultValue={
                      collection
                        ? "Six creative looks for recaps, reels and short films. Shift from sunlit gold and soft pastels to cool coastal tones and crisp monochrome."
                        : ""
                    }
                  />
                </label>
                <label>
                  Software
                  <select name="tool">
                    {Object.entries(software).map(([key, v]) => (
                      <option key={key} value={key}>
                        {v}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Type
                  <select
                    name="kind"
                    value={productKind}
                    onChange={(e) => setProductKind(e.target.value)}
                  >
                    <option>Plugin</option>
                    <option>Presets</option>
                    <option>LUTs</option>
                  </select>
                </label>
                <label>
                  Price (₹)
                  <input
                    required
                    name="price"
                    type="number"
                    inputMode="numeric"
                    min="1"
                    max="100000000"
                  />
                </label>
                {sheet.useDraft ? (
                  <p>
                    Private ZIP attached · RK Color Studio with six .cube files and a quick-start
                    guide.
                  </p>
                ) : (
                  <>
                    <label>
                      Product file
                      <input
                        name="file"
                        type="file"
                        required
                        accept=".zip,.rar,.7z,.mogrt,.ffx,.cube,.prfpset,.drfx"
                      />
                    </label>
                    <p>
                      {collection
                        ? "Select RK-Color-Studio.zip as the product and the matching MP4 as the public demo below."
                        : "Use a ZIP for multi-file products. Up to 512 MB. Buyers receive the product file after payment."}
                    </p>
                  </>
                )}
              </>
            )}
            {kind === "release" && product && (
              <>
                <h3>
                  {product.name} · v{product.version}
                </h3>
                <p>
                  Existing buyers can download every new release at no extra charge, even if the
                  listing is hidden.
                </p>
                <label className="hub-check">
                  <input
                    type="checkbox"
                    checked={replaceFile}
                    onChange={(e) => setReplaceFile(e.target.checked)}
                  />
                  Upload a new version
                </label>
                {replaceFile && (
                  <label>
                    Updated product file
                    <input
                      type="file"
                      name="file"
                      required
                      accept=".zip,.rar,.7z,.mogrt,.ffx,.cube,.prfpset,.drfx"
                    />
                  </label>
                )}
              </>
            )}
            {(kind === "product" || kind === "release") && (
              <>
                <h3>Public product page</h3>
                <label>
                  Software versions &amp; operating systems
                  <input
                    name="compatibility"
                    maxLength={180}
                    placeholder="Supported versions, Windows or macOS"
                    defaultValue={
                      product?.compatibility ??
                      (collection
                        ? "Desktop editors with 33-point .cube LUT support on Windows or macOS. Use standard SDR footage."
                        : "")
                    }
                  />
                </label>
                <label>
                  What’s included
                  <textarea
                    name="contents"
                    maxLength={600}
                    rows={3}
                    placeholder="One item per line"
                    defaultValue={
                      product?.contents ??
                      (collection
                        ? "6 original .cube LUTs · 33 × 33 × 33\nHoney Light, Blue Hour, Mist, Coast, Bordeaux and Ink\nQuick-start guide"
                        : "")
                    }
                  />
                </label>
                {sheet.useDraft ? (
                  <p>
                    Attached public demo · 18-second comparison of all six looks. It will appear
                    with your listing.
                  </p>
                ) : (
                  <>
                    <label>
                      {product?.demo ? "Replace public demo video" : "Public demo video"}
                      <input type="file" name="demo" accept="video/mp4,video/webm,.mp4,.webm" />
                    </label>
                    <p>
                      Anyone can watch this MP4 or WebM while the listing is active. Use a separate
                      demo with permission to share it.
                    </p>
                    {!!product?.demo && (
                      <label className="hub-check">
                        <input type="checkbox" name="removeDemo" />
                        Remove current demo
                      </label>
                    )}
                  </>
                )}
                <h3>Buyer downloads</h3>
                {(kind === "product" || replaceFile) && (
                  <label>
                    Version number
                    <input
                      name="version"
                      required
                      maxLength={30}
                      defaultValue={product ? "" : "1.0"}
                      placeholder="1.1"
                      pattern="[0-9][0-9a-zA-Z._\-]{0,29}"
                    />
                  </label>
                )}
                {replaceFile && (
                  <label>
                    Release notes
                    <textarea
                      name="notes"
                      maxLength={1200}
                      rows={3}
                      placeholder="What changed in this version?"
                    />
                  </label>
                )}
                <label>
                  Installation guide
                  <textarea
                    name="guide"
                    defaultValue={
                      product?.guide ??
                      (collection
                        ? "Extract the ZIP. Correct white balance and exposure first. Load one .cube file as a creative LUT in your editor, then adjust intensity to taste. See the enclosed quick-start guide."
                        : "")
                    }
                    maxLength={4000}
                    rows={4}
                    placeholder="Add compatibility, setup and activation steps. Leave blank for basic instructions."
                  />
                </label>
                {productKind === "Plugin" && (
                  <>
                    <label>
                      Plugin licence
                      <select
                        aria-label="Plugin licence"
                        name="licensing"
                        value={licensing}
                        onChange={(e) => setLicensing(e.target.value)}
                        disabled={
                          !!product &&
                          data.jobs.some((j) => j.product === product.id && j.keyAssigned)
                        }
                      >
                        <option value="none">No key needed</option>
                        <option value="automatic">Automatic RK key</option>
                        <option value="provided">I’ll supply a key per order</option>
                      </select>
                    </label>
                    {licensing !== "none" && (
                      <p>
                        {licensing === "provided"
                          ? "After payment, assign the plugin’s own key under Payments → Product orders."
                          : "Choose this only for plugins that call the RK verification API. You’ll find the endpoint and product ID on the product card."}{" "}
                        Once a key is issued, its verification method stays in place.
                      </p>
                    )}
                  </>
                )}
              </>
            )}
            {kind === "assignLicence" && current && (
              <>
                <h3>{current.title}</h3>
                <p>
                  Assign a unique key to {data.clients.find((c) => c.id === current.client)?.email}.
                  The buyer can see it in My Library as soon as you save.
                </p>
                <label>
                  Plugin licence key
                  <input
                    name="licence"
                    type="password"
                    autoComplete="new-password"
                    required
                    minLength={4}
                    maxLength={240}
                    spellCheck={false}
                  />
                </label>
                <p>
                  Check the key before saving. External keys must be deactivated in your plugin’s
                  licensing system if refunded.
                </p>
              </>
            )}
            {kind === "coupon" && (
              <>
                <label>
                  Coupon code
                  <input
                    required
                    name="code"
                    minLength={3}
                    maxLength={24}
                    pattern="[a-zA-Z0-9_\-]{3,24}"
                    placeholder="EDIT20"
                  />
                </label>
                <label>
                  Discount (%)
                  <input required name="percent" type="number" min={1} max={99} />
                </label>
                <label>
                  Valid through (IST)
                  <input required type="date" min={dayIST()} name="expires" />
                </label>
              </>
            )}
            {kind === "order" && (
              <>
                {chooseClient}
                <label>
                  Product
                  <select name="product">
                    {available.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} · {money(p.price)}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Coupon (optional)
                  <input name="coupon" maxLength={24} />
                </label>
                <p>Create the order first, then record payment when you receive it.</p>
              </>
            )}
            {kind === "payment" && job && (
              <>
                <label>
                  Project or order
                  <select value={selected} onChange={(e) => setSelected(e.target.value)}>
                    {unpaid.map((j) => (
                      <option key={j.id} value={j.id}>
                        {data.clients.find((c) => c.id === j.client)?.name} · {j.title} ·{" "}
                        {money(j.fee - j.paid)}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Amount received (₹)
                  <input
                    key={job.id}
                    required
                    type="number"
                    inputMode="numeric"
                    name="amount"
                    min={1}
                    max={job.fee - job.paid}
                    defaultValue={job.fee - job.paid}
                  />
                </label>
                <label>
                  Payment date (IST)
                  <input required type="date" name="day" max={dayIST()} defaultValue={dayIST()} />
                </label>
                <label>
                  Method
                  <select name="method">
                    {["UPI", "Bank", "Cash", "Card", "Other"].map((m) => (
                      <option key={m}>{m}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Reference (optional)
                  <input name="reference" maxLength={120} placeholder="Transaction reference" />
                </label>
                <p>This records a payment you already received. No money is transferred.</p>
              </>
            )}
            {kind === "void" && (
              <p>
                Reverse {money(data.payments.find((p) => p.id === sheet.paymentId)?.amount ?? 0)}{" "}
                for {current?.title}? The entry stays in history. This does not send a refund.
              </p>
            )}
            {(problem || error) && (
              <div role="alert" className="hub-error">
                {problem || error}
              </div>
            )}
            <button data-confirm disabled={locked} className="hub-primary">
              {locked
                ? progress || "Saving…"
                : {
                    invite: "Create invitation",
                    project: "Save project",
                    order: "Create order",
                    revision: "Send request",
                    payment: "Record payment",
                    client: "Save changes",
                    coupon: "Create coupon",
                    product: "Publish product",
                    release: replaceFile ? "Publish update" : "Save library details",
                    assignLicence: "Assign key",
                    void: "Confirm reversal",
                  }[kind]}
            </button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
