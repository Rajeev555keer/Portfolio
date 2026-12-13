import { useState } from "react";
import { FileText } from "lucide-react";
import type { Workspace, Job } from "@/lib/studio";

export function InvoiceButton({ data, job }: { data: Workspace; job: Job }) {
  const [pdfError, setPdfError] = useState(false);
  async function saveInvoice() {
    try {
      setPdfError(false);
      const { invoice } = await import("@/lib/studio-invoice");
      await invoice(data, job);
    } catch {
      setPdfError(true);
    }
  }
  return (
    <>
      <button className="hub-plain" onClick={saveInvoice}>
        <FileText />
        Download invoice
      </button>
      {pdfError && <div role="alert">Invoice unavailable. Try again.</div>}
    </>
  );
}
