import { useEffect, useRef, useState } from "react";
import { usePreferences } from "@/lib/app-preferences";
import { requestStudio, StudioFailure } from "@/lib/studio-api";

type GoogleId = {
  initialize(config: {
    client_id: string;
    nonce: string;
    auto_select: false;
    ux_mode: "popup";
    use_fedcm_for_button: true;
    callback: (result: { credential?: string }) => void;
  }): void;
  renderButton(node: HTMLElement, options: Record<string, unknown>): void;
  prompt(): void;
  cancel(): void;
  disableAutoSelect(): void;
};

declare global {
  interface Window {
    google?: { accounts?: { id?: GoogleId } };
  }
}
type Purpose = "login" | "link";
type Attempt = {
  purpose: Purpose;
  nonce: string;
  clientId: string;
  challenge: string;
  expires: number;
};
let library: Promise<GoogleId> | undefined;
let current: Promise<Attempt> | undefined;
let initialized: Attempt | undefined;
let receiver: ((token: string) => void) | undefined;
let prompted = false;

function loadGoogle() {
  if (window.google?.accounts?.id) return Promise.resolve(window.google.accounts.id);
  if (!library) {
    library = new Promise<GoogleId>((resolve, reject) => {
      const script = document.createElement("script");
      const fail = () => {
        clearTimeout(timer);
        script.remove();
        library = undefined;
        reject(new Error("Google unavailable"));
      };
      const timer = window.setTimeout(fail, 12000);
      script.async = true;
      script.src = "https://accounts.google.com/gsi/client";
      script.referrerPolicy = "strict-origin-when-cross-origin";
      script.onerror = fail;
      script.onload = () => {
        clearTimeout(timer);
        const id = window.google?.accounts?.id;
        if (id) resolve(id);
        else fail();
      };
      document.head.appendChild(script);
    });
  }
  return library;
}

// Reuse one provider configuration when navigating between guest screens.
// Only the short-lived, public challenge is kept here. Never persist ID tokens.
async function prepare(purpose: Purpose): Promise<Attempt> {
  if (current) {
    const existing = await current;
    if (existing.purpose === purpose && existing.expires > Date.now()) return existing;
  }
  current = requestStudio({ action: "googleStart", purpose })
    .then(({ clientId, challenge, nonce }) => {
      if (!clientId || !challenge || !nonce) throw new Error("Google unavailable");
      return { clientId, challenge, nonce, purpose, expires: Date.now() + 9 * 60_000 };
    })
    .catch((err) => {
      current = undefined;
      throw err;
    });
  return current;
}

type Props = {
  link?: boolean;
  disabled?: boolean;
  onBusy: (busy: boolean) => void;
  onVerified: () => Promise<void>;
};

export function GoogleSignIn({ link = false, disabled = false, onBusy, onVerified }: Props) {
  const { language } = usePreferences();
  const hi = language === "hi";
  const mount = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(!link);
  const [status, setStatus] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [loading, setLoading] = useState(true);
  const callbacks = useRef({ disabled, onBusy, onVerified });
  useEffect(() => {
    callbacks.current = { disabled, onBusy, onVerified };
  }, [disabled, onBusy, onVerified]);
  useEffect(() => {
    if (disabled) window.google?.accounts?.id?.cancel();
  }, [disabled]);

  useEffect(() => {
    const node = mount.current;
    if (!open || !node || window.top !== window.self) return;
    const purpose = link ? "link" : "login";
    let active = true,
      submitting = false;
    let timer: number | undefined;
    let accept: typeof receiver;
    let id: GoogleId | undefined;
    async function init(node: HTMLDivElement) {
      try {
        const [sdk, config] = await Promise.all([loadGoogle(), prepare(purpose)]);
        if (!active) return;
        id = sdk;
        async function submit(credential: string) {
          if (!active || submitting || callbacks.current.disabled) return;
          submitting = true;
          callbacks.current.onBusy(true);
          try {
            const reply = await requestStudio({
              action: "googleLogin",
              purpose,
              challenge: config.challenge,
              credential,
            });
            if (!reply.ok) throw new Error();
            current = undefined;
            sdk.cancel();
            if (active) await callbacks.current.onVerified();
          } catch (error) {
            current = undefined;
            if (active) setStatus(error instanceof StudioFailure ? error.status : 503);
          } finally {
            submitting = false;
            if (active) callbacks.current.onBusy(false);
          }
        }
        accept = (token) => void submit(token);
        receiver = accept;
        if (initialized !== config) {
          sdk.initialize({
            client_id: config.clientId,
            nonce: config.nonce,
            auto_select: false,
            ux_mode: "popup",
            use_fedcm_for_button: true,
            callback: ({ credential }) => {
              if (credential && initialized === config) receiver?.(credential);
            },
          });
          initialized = config;
        }
        sdk.renderButton(node, {
          type: "standard",
          theme: "outline",
          size: "large",
          shape: "pill",
          text: "continue_with",
          width: Math.min(400, Math.floor(node.getBoundingClientRect().width)),
          locale: language,
        });
        setLoading(false);
        timer = window.setTimeout(
          () => {
            if (active && !submitting) setStatus(401);
          },
          Math.max(0, config.expires - Date.now()),
        );
        if (
          !link &&
          !prompted &&
          !callbacks.current.disabled &&
          !document.hidden &&
          !document.activeElement?.matches("input, textarea")
        ) {
          prompted = true;
          try {
            sdk.prompt();
          } catch {
            /* The official button remains available. */
          }
        }
      } catch {
        if (active) setStatus(503);
      }
    }
    void init(node);
    return () => {
      active = false;
      clearTimeout(timer);
      if (receiver === accept) {
        receiver = undefined;
        id?.cancel();
      }
      node.replaceChildren();
    };
  }, [open, link, language, attempt]);

  if (typeof window !== "undefined" && window.top !== window.self) return null;
  if (!open)
    return (
      <button
        type="button"
        className="hub-secondary"
        disabled={disabled}
        onClick={() => setOpen(true)}
      >
        {hi ? "Google अकाउंट जोड़ें" : "Connect Google"}
      </button>
    );
  const problem =
    status === 409
      ? hi
        ? "अपने पुराने तरीके से लॉगिन करें और प्रोफ़ाइल में Google अकाउंट जोड़ें।"
        : "Sign in with your original method, then connect Google in Profile."
      : status === 403
        ? hi
          ? "इस अकाउंट के लिए अपना पुराना लॉगिन तरीका इस्तेमाल करें।"
          : "Use your original sign-in method for this account."
        : status === 401
          ? hi
            ? "Google लॉगिन की समय सीमा खत्म हुई। फिर कोशिश करें।"
            : "Google sign-in expired. Try again."
          : status === 429
            ? hi
              ? "कुछ देर बाद दोबारा कोशिश करें।"
              : "Please wait and try again later."
            : hi
              ? "Google लॉगिन अभी उपलब्ध नहीं है।"
              : "Google sign-in is unavailable right now.";
  return (
    <div className="ps-google-login">
      {link && (
        <p>
          {hi
            ? "इस प्रोफ़ाइल को खोलने के लिए अपना Google अकाउंट जोड़ें।"
            : "Choose your own Google account to sign in to this profile in future."}
        </p>
      )}
      <div className="ps-google-button" ref={mount} hidden={!!status} inert={disabled} />
      {loading && !status && (
        <p role="status">{hi ? "Google लोड हो रहा है…" : "Loading Google…"}</p>
      )}
      {!!status && (
        <div className="ps-otp-links">
          <p role="alert">{problem}</p>
          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              setLoading(true);
              setStatus(0);
              setAttempt((n) => n + 1);
            }}
          >
            {hi ? "फिर कोशिश करें" : "Try again"}
          </button>
        </div>
      )}
      {!link && !status && !loading && (
        <p>
          {hi
            ? "पहले मोबाइल से लॉगिन किया था? OTP से लॉगिन करके प्रोफ़ाइल में Google जोड़ें।"
            : "Used your mobile before? Sign in with OTP first, then connect Google in Profile."}
        </p>
      )}
      {link && (
        <button
          className="hub-plain"
          type="button"
          disabled={disabled}
          onClick={() => {
            setOpen(false);
            setStatus(0);
            setLoading(true);
            current = undefined;
          }}
        >
          {hi ? "रद्द करें" : "Cancel"}
        </button>
      )}
    </div>
  );
}
