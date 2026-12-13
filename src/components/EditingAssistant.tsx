import { useState, useRef, useEffect, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import {
  Send,
  ArrowUpRight,
  RotateCcw,
  ChevronRight,
  Check,
  Cloud,
  LifeBuoy,
  ArrowLeft,
  BookOpen,
  MessageCircle,
  LoaderCircle,
} from "lucide-react";
import { software, type Pack, type Tool } from "@/lib/store";
import { money } from "@/lib/studio";
import {
  formats,
  formatName,
  installSteps,
  issues,
  troubleshoot,
  type Issue,
} from "@/lib/install-guide";
import { browserModel, browserReply } from "@/lib/browser-chat";
import { containsPrivateDetail } from "@/lib/chat-privacy";
import { replyTo, type ChatMemory } from "@/lib/editing-chat";
import type { Analysis } from "@/lib/footage";

type Turn = {
  question: string;
  answer: string;
  mode: "Local" | "Online" | "Local fallback" | "Browser AI";
  picks: Pack[];
  guide?: { editor?: Tool; format?: string };
};
async function onlineAnswer(
  question: string,
  history: Turn[],
  editor: Tool | "",
  picks: Pack[],
  signal: AbortSignal,
) {
  const res = await fetch("/api/assistant", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-RK-Assistant": "1" },
    credentials: "omit",
    signal,
    body: JSON.stringify({
      consent: true,
      question,
      editor,
      history: history
        .filter((t) => t.mode === "Online")
        .slice(-3)
        .map((t) => ({ question: t.question, answer: t.answer.slice(0, 900) })),
      products: picks.map((p) => ({
        name: p.name.slice(0, 100),
        price: p.price,
        tools: p.tools,
        description: p.description.slice(0, 220),
      })),
    }),
  });
  if (!res.ok) {
    const error = await res.json().catch(() => ({}));
    throw Error(error?.code === "gateway-403" ? "offline" : "unavailable");
  }
  const { text } = await res.json();
  if (typeof text !== "string" || !text.trim()) throw Error();
  return text;
}
export function EditorChat({
  packs,
  seed,
  analysis,
  openGuide,
  tryPack,
  visible,
}: {
  packs: Pack[];
  seed: ChatMemory;
  analysis?: Analysis;
  openGuide: (tool?: Tool, format?: string) => void;
  tryPack: (p: Pack) => void;
  visible: boolean;
}) {
  const [memory, setMemory] = useState<ChatMemory>(seed);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [prompt, setPrompt] = useState("");
  const [warning, setWarning] = useState(false);
  const [online, setOnline] = useState(false);
  const [pending, setPending] = useState("");
  const last = useRef<HTMLFormElement>(null);
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  useEffect(() => {
    if (visible && (pending || turns.length)) last.current?.scrollIntoView({ block: "nearest" });
  }, [turns, pending, visible]);
  const [lastSeed, setLastSeed] = useState("");
  const seedKey = JSON.stringify(seed);
  const base = turns.length && lastSeed === seedKey ? memory : seed;
  function clear() {
    active.current?.abort();
    active.current = null;
    setPending("");
    setMemory(seed);
    setPrompt("");
    setTurns([]);
    setWarning(false);
  }
  async function send(raw: string) {
    const question = raw.trim();
    if (!question || active.current) return;
    if (containsPrivateDetail(question)) {
      setWarning(true);
      return;
    }
    setWarning(false);
    setLastSeed(seedKey);
    const result = replyTo(question, base, packs, analysis);
    setPrompt("");
    let answer = result.text;
    let mode: Turn["mode"] = "Local";
    if (online && !result.localOnly) {
      const controller = new AbortController();
      active.current = controller;
      setPending(question);
      const timer = window.setTimeout(() => controller.abort(), 22000);
      try {
        answer = await onlineAnswer(
          question,
          turns,
          result.state.editor ?? "",
          result.picks,
          controller.signal,
        );
        mode = "Online";
      } catch (reason) {
        if (
          active.current === controller &&
          reason instanceof Error &&
          reason.message === "offline"
        )
          setOnline(false);
        mode = "Local fallback";
      } finally {
        window.clearTimeout(timer);
      }
      if (active.current !== controller) return;
      active.current = null;
      setPending("");
    }
    const model = browserModel();
    if (mode !== "Online" && result.broad && model) {
      const controller = new AbortController();
      active.current = controller;
      setPending(question);
      const timer = window.setTimeout(() => controller.abort(), 12000);
      try {
        const generated = await browserReply(
          model,
          question,
          result.state.editor ? software[result.state.editor] : "",
          turns.filter((t) => t.mode === "Browser AI"),
          controller.signal,
        );
        if (generated) {
          answer = generated;
          mode = "Browser AI";
        }
      } catch {
        // Keep the editing guide response on devices without a usable language model.
      } finally {
        window.clearTimeout(timer);
      }
      if (active.current !== controller) return;
      active.current = null;
      setPending("");
    }
    setMemory(result.state);
    setTurns((old) => [
      ...old.slice(-11),
      {
        question,
        answer,
        mode,
        picks: result.picks,
        guide: result.guide
          ? { editor: result.state.editor, format: result.state.format }
          : undefined,
      },
    ]);
  }
  function submit(e: FormEvent) {
    e.preventDefault();
    void send(prompt);
  }
  const starters = base.installing
    ? ["Next step", "Can’t find it", "File won’t open"]
    : base.lesson
      ? [base.followUp || "Fix voice noise", "Auto caption tips", "Find a cinematic look"]
      : turns.length && base.current
        ? ["Why this one?", "Another option", "How to install?"]
        : analysis
          ? ["Analyse my footage", "Suggest a look", "How to install?"]
          : ["Shaadi reel, warm nahi", "DaVinci LUT install", "Free cinematic look"];
  return (
    <section className="assistant-chat">
      <div className="hub-line">
        <h2>Editing assistant</h2>
        <button type="button" onClick={clear} aria-label="Clear chat">
          <RotateCcw /> Clear
        </button>
      </div>
      <div className="conversation" role="log" aria-live="polite">
        {!turns.length && !pending && (
          <div className="answer-bubble">
            <b>RK Assistant</b>
            <p>
              Tell me your editor and the look you want. I can compare presets, explain your shot
              and walk you through setup.
            </p>
            <small>English · हिन्दी · Hinglish</small>
          </div>
        )}
        {turns.map((t, i) => (
          <div key={i} className="dialogue">
            <p className="question-bubble">{t.question}</p>
            <div className="answer-bubble">
              <b>RK Assistant · {t.mode}</b>
              {t.mode === "Local fallback" && (
                <small>Online chat is unavailable. Here’s the on-device response.</small>
              )}
              {t.mode === "Browser AI" && (
                <small>Generated on this device. Check the steps in your editor.</small>
              )}
              <p>{t.answer}</p>
              {t.picks.map((p) => (
                <div className="chat-product" key={p.id}>
                  <Link to="/product/$productId" params={{ productId: p.id }}>
                    {p.name} · {p.price ? money(p.price) : "Free"} <ArrowUpRight />
                  </Link>
                  {p.grade && (
                    <button type="button" onClick={() => tryPack(p)}>
                      Try look
                    </button>
                  )}
                </div>
              ))}
              {t.guide && (
                <button
                  className="chat-guide"
                  type="button"
                  onClick={() => openGuide(t.guide?.editor, t.guide?.format)}
                >
                  <BookOpen /> Open step-by-step guide
                </button>
              )}
            </div>
          </div>
        ))}
        {pending && (
          <div className="dialogue">
            <p className="question-bubble">{pending}</p>
            <div className="answer-bubble">
              <LoaderCircle className="animate-spin" /> Thinking…
            </div>
          </div>
        )}
      </div>
      <div className="chat-compose hub-card">
        <div className="quick-asks">
          {starters.map((s) => (
            <button type="button" disabled={!!pending} key={s} onClick={() => void send(s)}>
              {s}
            </button>
          ))}
        </div>
        {warning && (
          <p role="alert">
            Remove email addresses, phone numbers or keys before sending. This message stayed on
            your device.
          </p>
        )}
        <form ref={last} onSubmit={submit}>
          <textarea
            rows={2}
            aria-label="Ask the editing assistant"
            placeholder="Ask about editing or installation…"
            value={prompt}
            onChange={(e) => {
              setWarning(false);
              setPrompt(e.target.value);
            }}
            maxLength={500}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void send(prompt);
              }
            }}
          />
          <button
            type="submit"
            className="hub-primary"
            aria-label="Send message"
            disabled={!prompt.trim() || !!pending}
          >
            <Send />
          </button>
        </form>
        <div className="hub-line">
          <span className="mode-label">
            <Cloud /> Online chat
          </span>
          <button
            type="button"
            className="cloud-switch"
            role="switch"
            aria-label="Online chat"
            aria-checked={online}
            onClick={() => {
              active.current?.abort();
              active.current = null;
              setPending("");
              setOnline(!online);
            }}
          >
            <i />
          </button>
        </div>
        <small>
          {online ? "Online mode sends" : "Optional. Turning this on sends"} new messages, recent
          online turns, editor and matching product details to Vercel AI Gateway and its provider
          for NVIDIA Nemotron. Prompts may be retained for model improvement. Keep client details
          and keys private. Media stays on your device.
        </small>
      </div>
    </section>
  );
}
export function InstallationCoach({
  editor,
  format,
  change,
  ask,
}: {
  editor: Tool;
  format: string;
  change: (editor: Tool, format?: string) => void;
  ask: (step: number) => void;
}) {
  const [step, setStep] = useState(0);
  const [issue, setIssue] = useState<Issue>();
  const steps = installSteps(editor, format);
  const done = step === steps.length;
  return (
    <div className="install-coach">
      <div className="hub-card hub-form">
        <h2>Installation assistant</h2>
        <label>
          Editing software
          <select value={editor} onChange={(e) => change(e.target.value as Tool)}>
            {Object.entries(software).map(([value, name]) => (
              <option value={value} key={value}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label>
          File type
          <select value={format} onChange={(e) => change(editor, e.target.value)}>
            {formats[editor].map((f) => (
              <option key={f} value={f}>
                {formatName[f]}
              </option>
            ))}
          </select>
        </label>
        <div className="step-meter" aria-hidden="true">
          {steps.map((s, i) => (
            <span key={i} data-on={i <= step} />
          ))}
        </div>
        <div className="install-step" aria-live="polite">
          <small>
            {done ? "All steps complete" : "Step " + (step + 1) + " of " + steps.length}
          </small>
          <p>
            {done
              ? "Check your result on a test project. You can reopen this guide any time."
              : steps[step]}
          </p>
        </div>
        <div className="hub-pair">
          <button
            type="button"
            className="hub-secondary"
            disabled={!step}
            onClick={() => setStep(step - 1)}
          >
            <ArrowLeft /> Back
          </button>
          <button
            type="button"
            className="hub-primary"
            onClick={() => setStep(done ? 0 : step + 1)}
          >
            {done ? (
              <>
                <RotateCcw /> Restart
              </>
            ) : step === steps.length - 1 ? (
              <>
                <Check /> Finish
              </>
            ) : (
              <>
                Next step <ChevronRight />
              </>
            )}
          </button>
        </div>
      </div>
      <div className="hub-card">
        <h3>Having trouble?</h3>
        <div className="quick-asks">
          {issues.map((i) => (
            <button
              type="button"
              key={i}
              aria-pressed={issue === i}
              onClick={() => setIssue(issue === i ? undefined : i)}
            >
              {i}
            </button>
          ))}
        </div>
        {issue && <p role="status">{troubleshoot(editor, format, issue)}</p>}
        <div className="hub-line">
          <button type="button" onClick={() => ask(step)}>
            <MessageCircle /> Ask assistant
          </button>
          <Link to="/support" search={{ topic: issue === "Licence help" ? "key" : "download" }}>
            <LifeBuoy /> Support
          </Link>
        </div>
      </div>
      <Link to="/library" className="hub-secondary">
        Open My Library <ChevronRight />
      </Link>
    </div>
  );
}
