import { useState } from "react";
import { Check, Copy, MonitorDown, Share2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

export function DownloadOnPC() {
  const [url, setUrl] = useState("");
  const [feedback, setFeedback] = useState("");
  const [shareable, setShareable] = useState(false);
  async function send(share = false) {
    try {
      if (share) {
        await navigator.share({ title: "Rajeev Keer · My Library", url });
        setFeedback("");
      } else {
        await navigator.clipboard.writeText(url);
        setFeedback("Link copied");
      }
    } catch (e) {
      if (e instanceof Error && e.name === "AbortError") return;
      setFeedback("Select the link above to copy it manually.");
    }
  }
  return (
    <Dialog
      onOpenChange={(open) => {
        setFeedback("");
        if (open) {
          // Only share the public sign-in destination. Do not forward tokens, email or order IDs.
          setUrl(new URL("/library", window.location.origin).href);
          setShareable(typeof navigator.share === "function");
        }
      }}
    >
      <DialogTrigger className="library-pc">
        <MonitorDown aria-hidden="true" /> Download on PC
      </DialogTrigger>
      <DialogContent className="rk-hub studio-sheet pc-dialog">
        <span className="account-icon">
          <MonitorDown />
        </span>
        <DialogTitle>Download on PC</DialogTitle>
        <DialogDescription>
          Your purchases follow your account. Use the same email and password on your PC.
        </DialogDescription>
        <ol className="pc-steps">
          <li>Open the link below in your computer’s browser.</li>
          <li>Sign in with the account you used at checkout.</li>
          <li>Choose your product and download the latest version.</li>
        </ol>
        <input
          aria-label="PC library link"
          readOnly
          value={url}
          onFocus={(event) => event.target.select()}
        />
        <div className="hub-pair">
          <button className="hub-primary" onClick={() => send()}>
            {feedback === "Link copied" ? <Check /> : <Copy />} Copy link
          </button>
          {shareable && (
            <button className="hub-secondary" onClick={() => send(true)}>
              <Share2 /> Share link
            </button>
          )}
        </div>
        <p role="status">
          {feedback || "This link opens My Library. Your files and keys still require sign-in."}
        </p>
      </DialogContent>
    </Dialog>
  );
}
