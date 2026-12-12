import { site } from "../data/site";
import { money, paymentStatus, when, type Workspace, type Job } from "./studio";

// Render with the device fonts so client names and the rupee sign work in the PDF.
export async function invoice(workspace: Workspace, job: Job) {
  await document.fonts.ready;
  const person = workspace.clients.find((c) => c.id === job.client) ?? workspace.user;
  const canvas = document.createElement("canvas");
  canvas.width = 1488;
  canvas.height = 2105;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("PDF unavailable on this device.");
  ctx.scale(2.5, 2.5);
  const ink = "#17172e",
    muted = "#555771",
    accent = "#5e40d4";
  function box(x: number, y: number, w: number, h: number, color: string) {
    ctx!.fillStyle = color;
    ctx!.fillRect(x, y, w, h);
  }
  function line(
    text: string,
    y: number,
    size = 12,
    color = ink,
    bold = false,
    x = 44,
    right = false,
    width = 500,
  ) {
    ctx!.font = (bold ? "700 " : "400 ") + size + 'px "DM Sans", Arial, sans-serif';
    ctx!.textAlign = right ? "right" : "left";
    ctx!.fillStyle = color;
    ctx!.fillText(text, x, y, width);
  }
  const inv = "RK-" + job.id.slice(0, 12).toUpperCase();
  box(0, 0, 596, 842, "white");
  box(0, 0, 596, 9, accent);
  line("INVOICE", 82, 34, ink, true);
  line(inv, 81, 15, accent, true, 551, true);
  line("Issued " + when(job.created), 109, 12, muted);
  line("FROM", 169, 10, accent, true);
  line(site.name, 192, 15, ink, true);
  line(site.email, 212, 11, muted);
  line("BILL TO", 169, 10, accent, true, 310);
  line(person.name, 192, 15, ink, true, 310, false, 240);
  line(person.email, 212, 11, muted, false, 310, false, 240);
  box(44, 257, 507, 39, "#f0edff");
  line(job.product ? "DIGITAL PRODUCT" : "PROJECT", 281, 10, accent, true, 55);
  line("AMOUNT  /  INR", 281, 10, accent, true, 540, true);
  line(job.title, 330, 14, ink, true, 55, false, 350);
  line(money(job.original), 330, 14, ink, true, 540, true);
  if (job.coupon) {
    line("Discount · " + job.coupon, 365, 12, muted, false, 55);
    line("− " + money(job.original - job.fee), 365, 12, muted, false, 540, true);
  }
  box(44, 393, 507, 1, "#dcdbea");
  for (const [label, value, y] of [
    ["Total", money(job.fee), 432],
    ["Received", money(job.paid), 466],
    ["Balance due", money(job.fee - job.paid), 514],
  ] as const) {
    line(label, y, 14, ink, true, 55);
    line(value, y, 16, y === 514 ? accent : ink, true, 540, true);
  }
  box(44, 548, 507, 1, "#dcdbea");
  line(paymentStatus(job), 589, 17, accent, true);
  const payments = workspace.payments.filter((p) => p.job === job.id && !p.voided);
  if (payments.length)
    line("Latest payment · " + when(payments[0].day) + " · " + payments[0].method, 616, 12, muted);
  line("Generated " + when(Date.now()), 742, 11, muted);
  line("Questions? " + site.email, 769, 12, ink, true);
  const data = atob(canvas.toDataURL("image/jpeg", 0.95).split(",")[1]);
  const image = Uint8Array.from(data, (c) => c.charCodeAt(0));
  const parts: BlobPart[] = [];
  const offsets: number[] = [];
  let bytes = 0;
  function append(s: string) {
    const value = new TextEncoder().encode(s);
    parts.push(value);
    bytes += value.length;
  }
  function obj(s: string) {
    offsets.push(bytes);
    append(offsets.length + " 0 obj\n" + s + "\nendobj\n");
  }
  append("%PDF-1.4\n");
  obj("<< /Type /Catalog /Pages 2 0 R >>");
  obj("<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
  obj(
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /I 5 0 R >> >> /Contents 4 0 R >>",
  );
  const draw = "q 595 0 0 842 0 0 cm /I Do Q\n";
  obj("<< /Length " + draw.length + " >>\nstream\n" + draw + "endstream");
  offsets.push(bytes);
  append(
    "5 0 obj\n<< /Type /XObject /Subtype /Image /Width 1488 /Height 2105 /BitsPerComponent 8 /ColorSpace /DeviceRGB /Filter /DCTDecode /Length " +
      image.length +
      " >>\nstream\n",
  );
  parts.push(image);
  bytes += image.length;
  append("\nendstream\nendobj\n");
  const xref = bytes;
  append(
    "xref\n0 6\n0000000000 65535 f \n" +
      offsets.map((o) => String(o).padStart(10, "0") + " 00000 n \n").join("") +
      "trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n" +
      xref +
      "\n%%EOF\n",
  );
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob(parts, { type: "application/pdf" }));
  link.download = inv + ".pdf";
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}
