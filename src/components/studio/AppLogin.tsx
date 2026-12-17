import { GoogleSignIn } from "./GoogleSignIn";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowRight, Eye, EyeOff, KeyRound, Mail, Smartphone } from "lucide-react";
import { usePreferences } from "@/lib/app-preferences";
import { tr } from "@/lib/prestore-i18n";
import type { Workspace } from "@/lib/studio";
import { announceAccountChange, requestStudio, StudioFailure } from "@/lib/studio-api";
import SellerOtp from "../SellerOtp";

type Methods = { googleEnabled?: boolean; otpChannels: ("sms" | "email")[]; smsTrial: boolean };
type Mode = "otp" | "login" | "register" | "activate";
type Props = { onSignedIn: (data: Workspace) => void; allowSignup?: boolean };

export function AppLogin({ onSignedIn, allowSignup = true }: Props) {
  const { language } = usePreferences();
  const hi = language === "hi";
  const [methods, setMethods] = useState<Methods>();
  const [methodsFailed, setMethodsFailed] = useState(false);
  const [reload, setReload] = useState(0);
  const [mode, setMode] = useState<Mode>("otp");
  const [busy, setBusy] = useState(false);
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  const [resume, setResume] = useState(false);
  const alive = useRef(false);
  useEffect(() => {
    alive.current = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    let active = true;
    async function load() {
      try {
        const response = await fetch("/api/marketplace?login=1", {
          credentials: "same-origin",
          cache: "no-store",
          signal: controller.signal,
        });
        if (!response.ok) throw Error();
        const data: Methods = await response.json();
        if (!Array.isArray(data.otpChannels)) throw Error();
        if (active) setMethods(data);
      } catch {
        if (active) {
          setMethodsFailed(true);
          setMethods({ otpChannels: [], smsTrial: false });
        }
      } finally {
        clearTimeout(timer);
      }
    }
    void load();
    return () => {
      active = false;
      alive.current = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [reload]);

  const otpAvailable = !!methods?.otpChannels.length;
  const screen = mode === "otp" && methods && !otpAvailable ? "login" : mode;
  const register = screen === "register",
    activate = screen === "activate";
  function change(next: Mode) {
    if (busy) return;
    setError("");
    setShow(false);
    setResume(false);
    setMode(next);
  }

  // Verify the cookie on a separate request. Never ask for a consumed code again
  // just because the dashboard was slow to load when returning from the SMS app.
  async function finish() {
    try {
      const { workspace } = await requestStudio();
      if (!workspace) throw new Error();
      announceAccountChange();
      if (alive.current) onSignedIn(workspace);
    } catch {
      setResume(true);
      setError(
        hi
          ? "अकाउंट नहीं खुला। कनेक्शन और कुकी सेटिंग जाँचकर फिर कोशिश करें।"
          : "Couldn’t open your account. Check your connection and cookie settings, then retry.",
      );
    }
  }
  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const password = String(form.get("password") ?? "");
    if (register && password !== form.get("confirm")) {
      setError(tr(language, "sellerMismatch"));
      return;
    }
    setBusy(true);
    setError("");
    try {
      await requestStudio({
        action: register ? "register" : "login",
        email: String(form.get("email") ?? "").trim(),
        password,
        ...(register ? { name: form.get("name"), programme: "app" } : {}),
        ...(activate ? { code: form.get("code") } : {}),
      });
      await finish();
    } catch (e) {
      const status = e instanceof StudioFailure ? e.status : 0;
      setError(
        status === 429
          ? hi
            ? "कुछ देर बाद दोबारा कोशिश करें।"
            : "Please wait before trying again."
          : status === 409
            ? hi
              ? "ईमेल पहले से दर्ज हो सकता है। लॉगिन या एक्टिवेशन चुनें।"
              : "This email may already be registered. Try sign in or activation."
            : status === 401
              ? hi
                ? "ईमेल, पासवर्ड या एक्टिवेशन कोड जाँचें।"
                : "Check your email, password or activation code."
              : status === 400
                ? tr(language, "sellerCheckAccount")
                : hi
                  ? "कनेक्शन जाँचकर फिर कोशिश करें।"
                  : "Check your connection and try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  if (resume)
    return (
      <section className="hub-card">
        <p role="alert">{error}</p>
        <button
          type="button"
          className="hub-primary"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await finish();
            } finally {
              setBusy(false);
            }
          }}
        >
          {tr(language, "tryAgain")}
        </button>
        <button type="button" className="hub-plain" disabled={busy} onClick={() => change("otp")}>
          {hi ? "लॉगिन पर वापस जाएं" : "Back to sign in"}
        </button>
      </section>
    );

  return (
    <div className="ps-app-login">
      {methods?.googleEnabled && (
        <GoogleSignIn onVerified={finish} onBusy={setBusy} disabled={busy} />
      )}
      {methodsFailed && (
        <button
          className="hub-secondary"
          type="button"
          disabled={busy}
          onClick={() => {
            setMethodsFailed(false);
            setMethods(undefined);
            change("otp");
            setReload((n) => n + 1);
          }}
        >
          {hi ? "OTP लोड नहीं हुआ। फिर कोशिश करें" : "Couldn’t load OTP. Try again"}
        </button>
      )}
      {(otpAvailable || !methods) && (
        <div
          className="hub-switch"
          role="group"
          aria-label={hi ? "लॉगिन का तरीका" : "Sign-in method"}
        >
          <button
            type="button"
            disabled={busy}
            aria-pressed={screen === "otp"}
            onClick={() => change("otp")}
          >
            <Smartphone aria-hidden /> OTP
          </button>
          <button
            type="button"
            disabled={busy}
            aria-pressed={screen !== "otp"}
            onClick={() => change("login")}
          >
            <Mail aria-hidden /> {hi ? "ईमेल और पासवर्ड" : "Email & password"}
          </button>
        </div>
      )}
      {screen === "otp" ? (
        methods ? (
          <SellerOtp
            account
            disabled={busy}
            channels={methods.otpChannels}
            smsTrial={methods.smsTrial}
            onBusy={setBusy}
            onVerified={finish}
          />
        ) : (
          <p className="hub-card" role="status">
            {hi ? "लॉगिन लोड हो रहा है…" : "Loading sign-in options…"}
          </p>
        )
      ) : (
        <form key={screen} className="hub-card hub-form" onSubmit={login}>
          <h2>
            <KeyRound aria-hidden />{" "}
            {activate
              ? hi
                ? "अकाउंट एक्टिवेट करें"
                : "Activate account"
              : tr(language, register ? "sellerCreateAccount" : "sellerSignIn")}
          </h2>
          {activate && (
            <p>
              {hi
                ? "अपने इनविटेशन का एक्टिवेशन कोड और नया पासवर्ड डालें।"
                : "Enter your private invitation code and choose a new password."}
            </p>
          )}
          {register && (
            <label>
              {tr(language, "sellerName")}
              <input required name="name" minLength={2} maxLength={90} autoComplete="name" />
            </label>
          )}
          <label>
            {tr(language, "sellerEmail")}
            <input
              required
              name="email"
              type="email"
              inputMode="email"
              autoComplete="username"
              autoCapitalize="none"
              maxLength={180}
              placeholder="you@example.com"
            />
          </label>
          {activate && (
            <label>
              {hi ? "एक्टिवेशन कोड" : "Activation code"}
              <input
                name="code"
                required
                maxLength={120}
                autoComplete="one-time-code"
                spellCheck={false}
              />
            </label>
          )}
          <label>
            {tr(language, "sellerPassword")}
            <span className="hub-field">
              <input
                name="password"
                type={show ? "text" : "password"}
                required
                minLength={12}
                maxLength={160}
                autoComplete={register || activate ? "new-password" : "current-password"}
              />
              <button
                type="button"
                aria-pressed={show}
                aria-label={tr(language, show ? "sellerHidePassword" : "sellerShowPassword")}
                onClick={() => setShow(!show)}
              >
                {show ? <EyeOff /> : <Eye />}
              </button>
            </span>
          </label>
          {register && (
            <label>
              {tr(language, "sellerConfirmPassword")}
              <input
                name="confirm"
                type={show ? "text" : "password"}
                required
                minLength={12}
                maxLength={160}
                autoComplete="new-password"
              />
            </label>
          )}
          <p>{tr(language, "sellerPassHint")}</p>
          {error && (
            <div className="hub-error" role="alert">
              {error}
            </div>
          )}
          <button type="submit" className="hub-primary" disabled={busy}>
            {busy
              ? tr(language, "sellerWorking")
              : activate
                ? hi
                  ? "एक्टिवेट करके लॉगिन करें"
                  : "Activate and sign in"
                : tr(language, register ? "sellerCreateAccount" : "sellerSignIn")}{" "}
            <ArrowRight />
          </button>
          {screen === "login" ? (
            <div className="ps-otp-links">
              {allowSignup && (
                <button disabled={busy} type="button" onClick={() => change("register")}>
                  {tr(language, "sellerCreateAccount")}
                </button>
              )}
              <button disabled={busy} type="button" onClick={() => change("activate")}>
                {hi ? "एक्टिवेशन कोड है?" : "Have an activation code?"}
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={busy}
              className="hub-plain"
              onClick={() => change("login")}
            >
              {hi ? "लॉगिन पर वापस जाएं" : "Back to sign in"}
            </button>
          )}
        </form>
      )}
    </div>
  );
}
