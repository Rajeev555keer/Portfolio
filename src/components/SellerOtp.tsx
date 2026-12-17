import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowRight, KeyRound, Mail, Smartphone } from "lucide-react";
import { usePreferences } from "@/lib/app-preferences";

type Channel = "email" | "sms";
type Props = {
  channels: Channel[];
  smsTrial?: boolean;
  account?: boolean;
  disabled?: boolean;
  onBusy?: (busy: boolean) => void;
  current?: string;
  onVerified: () => Promise<void>;
};

export default function SellerOtp({
  channels,
  current,
  smsTrial,
  account = false,
  disabled = false,
  onBusy,
  onVerified,
}: Props) {
  const { language } = usePreferences();
  const hi = language === "hi";
  const [channel, setChannel] = useState<Channel>(
    current ? (current.includes("@") ? "email" : "sms") : (channels[0] ?? "email"),
  );
  const [contact, setContact] = useState(current ?? "");
  const [challenge, setChallenge] = useState("");
  const [code, setCode] = useState("");
  const [brand, setBrand] = useState("");
  const [pending, setBusy] = useState(false);
  const busy = pending || disabled;
  const [error, setError] = useState("");
  const [wait, setWait] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const mobile = channel === "sms";
  useEffect(() => {
    if (!challenge) return;
    input.current?.focus();
    const timer = setInterval(() => setWait((v) => Math.max(0, v - 1)), 1000);
    return () => clearInterval(timer);
  }, [challenge]);

  if (!channels.includes(channel)) {
    if (current) return null;
    return (
      <div className="ps-otp-off">
        <KeyRound aria-hidden />
        <p>
          {hi
            ? "ईमेल और मोबाइल OTP अभी चालू नहीं हैं। फिलहाल पासवर्ड से लॉगिन करें या अकाउंट बनाएं।"
            : "Email and mobile OTP are not active yet. For now, sign in or create an account with a password."}
        </p>
      </div>
    );
  }

  function change(next: Channel) {
    if (channel !== next) setContact("");
    setBrand("");
    setChannel(next);
    setChallenge("");
    setCode("");
    setError("");
    setWait(0);
  }

  async function submit(verify: boolean) {
    if (busy) return;
    const value = contact.trim();
    if (mobile && !/^(?:\+?91|0)?[6-9]\d{9}$/.test(value.replace(/[\s()-]/g, ""))) {
      setError(
        hi ? "सही 10 अंकों का मोबाइल नंबर डालें।" : "Enter a 10-digit Indian mobile number.",
      );
      return;
    }
    if (verify && brand.trim() && brand.trim().length < 3) {
      setError(
        hi
          ? "स्टोर का नाम कम से कम 3 अक्षरों का रखें।"
          : "Use at least 3 characters for the store name.",
      );
      return;
    }
    onBusy?.(true);
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/marketplace", {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        headers: {
          "Content-Type": "application/json",
          "X-PreStore-Marketplace": "1",
        },
        body: JSON.stringify(
          verify
            ? {
                action: "sellerOtpVerify",
                purpose: account ? "account" : "seller",
                contact: value,
                challenge,
                code,
                ...(account ? {} : { brand: brand.trim() }),
              }
            : { action: "sellerOtpStart", contact: value, purpose: account ? "account" : "seller" },
        ),
      });
      const result = await response.json();
      if (!response.ok) {
        if (response.status === 429)
          setError(
            hi
              ? "थोड़ी देर रुकें, फिर नया OTP मंगाएं।"
              : "Please wait before requesting another OTP.",
          );
        else if (response.status === 409)
          setError(
            hi
              ? "बदलाव सेव नहीं हुआ। एक मिनट बाद फिर कोशिश करें।"
              : "We couldn't save the change. Try again in a minute.",
          );
        else if (response.status === 422 && smsTrial && mobile)
          setError(
            hi
              ? "इस नंबर पर SMS नहीं भेज सके। ईमेल और पासवर्ड वाला विकल्प चुनें।"
              : "We couldn't send an SMS to this number. Use email and password.",
          );
        else if (response.status === 403)
          setError(
            hi
              ? "इस खाते के लिए पहले वाला लॉगिन तरीका चुनें।"
              : "Use the original sign-in method for this account.",
          );
        else if (response.status === 400)
          setError(
            verify
              ? hi
                ? "OTP गलत है या समय खत्म हो गया। फिर कोशिश करें।"
                : "Incorrect or expired OTP. Try again or request a new code."
              : hi
                ? "अपनी ईमेल ID या नंबर जांचें।"
                : "Check your email ID or number.",
          );
        else throw new Error();
        return;
      }
      if (verify && result.ok) {
        setCode("");
        await onVerified();
      } else if (!verify && result.challenge) {
        setCode("");
        setWait(result.resendAfter);
        setChallenge(result.challenge);
      } else throw new Error();
    } catch {
      setError(
        hi
          ? "OTP सेवा उपलब्ध नहीं है। थोड़ी देर बाद फिर कोशिश करें।"
          : "OTP service is unavailable. Please try again later.",
      );
    } finally {
      onBusy?.(false);
      setBusy(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submit(!!challenge);
  }
  return (
    <section className="ps-market-panel ps-otp">
      <h2>
        <KeyRound aria-hidden />
        {challenge
          ? hi
            ? "OTP डालें"
            : "Enter OTP"
          : hi
            ? "OTP से लॉगिन करें"
            : "Sign in with OTP"}
      </h2>
      {challenge ? (
        <p role="status">
          {hi ? "OTP भेजा गया है" : "Code sent to"} <bdi>{contact.trim()}</bdi>
          <br />
          {hi
            ? "इसी पेज पर 10 मिनट के अंदर OTP डालें।"
            : "Keep this page open and enter the code within 10 minutes."}
        </p>
      ) : mobile && smsTrial ? (
        <p>
          {hi
            ? "अपने अकाउंट वाला नंबर डालें। SMS अभी सिर्फ़ वेरिफ़ाइड टेस्ट नंबरों पर आता है। दूसरे यूज़र ईमेल और पासवर्ड से अकाउंट बना सकते हैं।"
            : "Use the number linked to your account. SMS works only for verified test numbers. Other users can sign up with email and password."}
        </p>
      ) : account ? (
        <p>
          {hi
            ? "अपने अकाउंट वाला नंबर या ईमेल चुनें। पहली बार लॉगिन करने पर अकाउंट बन जाएगा।"
            : "Use your original contact. A new contact creates a PreStore account."}
        </p>
      ) : (
        <p>
          {hi
            ? "OTP वेरिफ़ाई करते ही सेलर ID और अपलोड का एक्सेस मिलेगा। वापस आने पर वही ईमेल या नंबर डालें।"
            : "Verify once to open your seller dashboard and upload presets. Returning sellers, use the same email or mobile as before."}
        </p>
      )}
      {!challenge && !current && channels.length > 1 && (
        <div
          className="ps-market-buttons"
          role="group"
          aria-label={hi ? "OTP का तरीका" : "Send OTP by"}
        >
          <button
            type="button"
            aria-pressed={!mobile}
            disabled={busy}
            onClick={() => change("email")}
          >
            <Mail aria-hidden />
            {hi ? "ईमेल ID" : "Email ID"}
          </button>
          <button type="button" aria-pressed={mobile} disabled={busy} onClick={() => change("sms")}>
            <Smartphone aria-hidden />
            {hi ? "मोबाइल" : "Mobile"}
          </button>
        </div>
      )}
      <form className="ps-market-form" onSubmit={handleSubmit}>
        {!challenge ? (
          <label>
            {mobile
              ? hi
                ? "मोबाइल नंबर (+91)"
                : "Mobile number (+91)"
              : hi
                ? "ईमेल ID"
                : "Email ID"}
            <input
              key={channel}
              name="contact"
              type={mobile ? "tel" : "email"}
              inputMode={mobile ? "tel" : "email"}
              placeholder={mobile ? "98765 43210" : "you@example.com"}
              autoComplete={mobile ? "tel" : "email"}
              required
              maxLength={mobile ? 22 : 180}
              readOnly={!!current || busy}
              value={contact}
              onChange={(e) => {
                setContact(e.target.value);
                setError("");
              }}
            />
          </label>
        ) : (
          <>
            <label>
              {hi ? "वन टाइम पासवर्ड" : "One-time password"}
              <input
                ref={input}
                className="ps-otp-code"
                name="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{4,10}"
                minLength={4}
                maxLength={10}
                required
                readOnly={busy}
                value={code}
                onChange={(e) => {
                  setCode(e.target.value.replace(/\D/g, ""));
                  setError("");
                }}
              />
            </label>
            {!account && (
              <label>
                {hi ? "नए स्टोर का नाम (वैकल्पिक)" : "New store name (optional)"}
                <input
                  name="brand"
                  autoComplete="organization"
                  placeholder={hi ? "जैसे राज एडिट्स" : "e.g. Raj Edits"}
                  minLength={3}
                  maxLength={65}
                  readOnly={busy}
                  value={brand}
                  onChange={(e) => setBrand(e.target.value)}
                />
              </label>
            )}
          </>
        )}
        {error && (
          <p role="alert" className="ps-market-alert">
            {error}
          </p>
        )}
        <button className="ps-market-primary" disabled={busy}>
          {busy
            ? hi
              ? "कृपया रुकें…"
              : "Please wait…"
            : challenge
              ? account
                ? hi
                  ? "वेरिफ़ाई करके लॉगिन करें"
                  : "Verify and sign in"
                : hi
                  ? "वेरिफ़ाई करके डैशबोर्ड खोलें"
                  : "Verify & open dashboard"
              : hi
                ? "OTP भेजें"
                : "Send OTP"}{" "}
          <ArrowRight aria-hidden />
        </button>
        {challenge && (
          <div className="ps-otp-links">
            <button type="button" disabled={busy} onClick={() => change(channel)}>
              {current ? (hi ? "वापस" : "Back") : hi ? "ID या नंबर बदलें" : "Change contact"}
            </button>
            <button type="button" disabled={busy || wait > 0} onClick={() => void submit(false)}>
              {hi ? "फिर से भेजें" : "Resend OTP"}
              {wait > 0 && " (" + wait + "s)"}
            </button>
          </div>
        )}
      </form>
    </section>
  );
}
