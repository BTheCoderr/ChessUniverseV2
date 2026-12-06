import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  FLOW_COPY,
  IOS_APP_SIGN_IN_URL,
  friendlyAuthError,
  friendlyVerifyError,
  isIOSDevice,
  isValidNewPassword,
  parseAuthConfirmUrl,
  type AuthFlow,
} from "../lib/authConfirm";
import { supabase } from "../lib/supabase";

type Phase =
  | { name: "ready" }
  | { name: "working" }
  | { name: "set-password" }
  | { name: "success" }
  | { name: "error"; message: string };

function stripTokensFromUrl() {
  try {
    const url = new URL(window.location.href);
    for (const key of ["token_hash", "type", "flow", "error", "error_code", "error_description"]) url.searchParams.delete(key);
    window.history.replaceState({}, "", url.pathname + url.search);
  } catch {
    // Non-critical: the token is single-use either way.
  }
}

export function AuthConfirmPage() {
  const request = useMemo(() => parseAuthConfirmUrl(window.location.href), []);
  const flow: AuthFlow = request.kind === "verify" || request.kind === "session" ? request.flow : "signup";
  const copy = FLOW_COPY[flow];
  const onIOS = useMemo(() => isIOSDevice(navigator.userAgent, navigator.maxTouchPoints ?? 0), []);

  const [phase, setPhase] = useState<Phase>(() => {
    if (request.kind === "error") return { name: "error", message: request.message };
    if (request.kind === "missing") return { name: "error", message: friendlyAuthError("invalid_type") };
    if (request.kind === "session") return { name: "working" };
    return { name: "ready" };
  });
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [formError, setFormError] = useState("");

  useEffect(() => {
    document.title = `${copy.title} · Chess Universe`;
  }, [copy.title]);

  // Legacy links: the Supabase client reads the session from the URL hash.
  useEffect(() => {
    if (request.kind !== "session") return;
    const client = supabase;
    if (!client) {
      setPhase({ name: "error", message: friendlyAuthError("network") });
      return;
    }
    let cancelled = false;
    void client.auth.getSession().then(({ data }) => {
      if (cancelled) return;
      stripTokensFromUrl();
      if (!data.session) setPhase({ name: "error", message: friendlyAuthError("otp_expired") });
      else setPhase(flow === "recovery" ? { name: "set-password" } : { name: "success" });
    });
    return () => {
      cancelled = true;
    };
  }, [request, flow]);

  const verify = async () => {
    if (request.kind !== "verify") return;
    const client = supabase;
    if (!client) {
      setPhase({ name: "error", message: friendlyAuthError("network") });
      return;
    }
    setPhase({ name: "working" });
    try {
      const { error } = await client.auth.verifyOtp({ token_hash: request.tokenHash, type: request.type });
      stripTokensFromUrl();
      if (error) {
        setPhase({ name: "error", message: friendlyVerifyError(error) });
        return;
      }
      setPhase(flow === "recovery" ? { name: "set-password" } : { name: "success" });
    } catch (error) {
      setPhase({ name: "error", message: friendlyVerifyError(error as { message?: string }) });
    }
  };

  const savePassword = async (event: FormEvent) => {
    event.preventDefault();
    const problem = isValidNewPassword(password, confirm);
    if (problem) {
      setFormError(problem);
      return;
    }
    const client = supabase;
    if (!client) return;
    setFormError("");
    setPhase({ name: "working" });
    const { error } = await client.auth.updateUser({ password });
    if (error) {
      setFormError(friendlyVerifyError(error));
      setPhase({ name: "set-password" });
      return;
    }
    setPassword("");
    setConfirm("");
    setPhase({ name: "success" });
  };

  const title =
    phase.name === "success" ? copy.success : phase.name === "error" ? "This link didn't work" : phase.name === "set-password" ? "Choose a new password" : copy.title;

  return (
    <main className="auth-confirm">
      <section className="auth-confirm-card card" aria-labelledby="auth-confirm-title" aria-live="polite">
        <img className="auth-confirm-emblem" src="/brand/knight-icon-192.png?v=gold-knight-20261116" alt="Chess Universe gold knight" width={88} height={88} />
        <div className="eyebrow">CHESS UNIVERSE</div>
        <h1 id="auth-confirm-title">{title}</h1>

        {phase.name === "ready" && (
          <>
            <p className="auth-confirm-lede">Tap the button below to finish. This keeps your link safe from email scanners.</p>
            <button type="button" className="primary-action auth-confirm-primary" onClick={() => void verify()}>
              {copy.action}
            </button>
          </>
        )}

        {phase.name === "working" && (
          <p className="auth-confirm-lede" role="status">
            <span className="auth-confirm-spinner" aria-hidden="true" /> Working…
          </p>
        )}

        {phase.name === "set-password" && (
          <form className="auth-confirm-form" onSubmit={(event) => void savePassword(event)}>
            <label>
              New password
              <input type="password" autoComplete="new-password" minLength={6} required value={password} onChange={(event) => setPassword(event.target.value)} />
            </label>
            <label>
              Confirm new password
              <input type="password" autoComplete="new-password" minLength={6} required value={confirm} onChange={(event) => setConfirm(event.target.value)} />
            </label>
            {formError && <p className="auth-confirm-error" role="alert">{formError}</p>}
            <button type="submit" className="primary-action auth-confirm-primary">Save new password</button>
          </form>
        )}

        {phase.name === "success" && (
          <>
            <div className="auth-confirm-badge auth-confirm-badge-ok" aria-hidden="true">✓</div>
            <p className="auth-confirm-lede">{copy.detail}</p>
            {onIOS ? (
              <>
                <a className="primary-action auth-confirm-primary" href={IOS_APP_SIGN_IN_URL}>Open Chess Universe</a>
                <p className="auth-confirm-note">Then sign in with your email and password.</p>
                <a className="secondary-action auth-confirm-secondary" href="/">Continue on the website</a>
              </>
            ) : (
              <>
                <div className="auth-confirm-desktop">
                  <strong>Using the iPhone app?</strong>
                  <span>Go back to Chess Universe on your iPhone or iPad and sign in with the same email and password. You can close this tab.</span>
                </div>
                <a className="primary-action auth-confirm-primary" href="/">Continue to Chess Universe on the web</a>
              </>
            )}
          </>
        )}

        {phase.name === "error" && (
          <>
            <div className="auth-confirm-badge auth-confirm-badge-error" aria-hidden="true">!</div>
            <p className="auth-confirm-error" role="alert">{phase.message}</p>
            {onIOS ? (
              <a className="primary-action auth-confirm-primary" href={IOS_APP_SIGN_IN_URL}>Open Chess Universe</a>
            ) : (
              <a className="primary-action auth-confirm-primary" href="/">Go to Chess Universe</a>
            )}
            <a className="secondary-action auth-confirm-secondary" href="/support">Get help</a>
          </>
        )}
      </section>
      <p className="auth-confirm-footer">
        <a href="/privacy">Privacy</a> · <a href="/terms">Terms</a> · <a href="/support">Support</a>
      </p>
    </main>
  );
}
