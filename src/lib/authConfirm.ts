/**
 * Email-link handling for https://chessuniverse.netlify.app/auth/confirm.
 *
 * Supabase email templates link here with `token_hash` + `type` (see
 * supabase/templates). The page verifies the one-time token only after the
 * person presses a button, so link scanners and Brevo's click-tracking
 * redirect (which fetch the URL) cannot consume the token first.
 *
 * Kept free of React and Supabase imports so it can be unit tested in Node.
 */
export const AUTH_CONFIRM_PATH = "/auth/confirm";

/** True for the email-link page, including a trailing slash. Nothing else. */
export function isAuthConfirmPath(pathname: string): boolean {
  const normalized = pathname.replace(/\/+$/, "") || "/";
  return normalized === AUTH_CONFIRM_PATH;
}

/**
 * Existing iOS URL scheme from apps/mobile/app.json ("scheme": "chessuniverse").
 * expo-router maps chessuniverse://account to app/account.tsx, which works in
 * TestFlight build 1.0 (4) without a new binary.
 */
export const IOS_APP_SIGN_IN_URL = "chessuniverse://account";

export type VerifyType = "email" | "signup" | "magiclink" | "recovery" | "email_change" | "invite";
export type AuthFlow = "signup" | "magiclink" | "recovery" | "email_change" | "invite";

const VERIFY_TYPES: readonly VerifyType[] = ["email", "signup", "magiclink", "recovery", "email_change", "invite"];
const FLOWS: readonly AuthFlow[] = ["signup", "magiclink", "recovery", "email_change", "invite"];

export type AuthConfirmRequest =
  | { kind: "verify"; tokenHash: string; type: VerifyType; flow: AuthFlow }
  | { kind: "error"; code: string; message: string }
  | { kind: "session"; flow: AuthFlow }
  | { kind: "missing" };

function flowFor(type: VerifyType, flowParam: string | null): AuthFlow {
  if (flowParam && (FLOWS as readonly string[]).includes(flowParam)) return flowParam as AuthFlow;
  if (type === "email" || type === "signup") return "signup";
  return type;
}

/** Reads query and hash parameters from a confirmation link. */
export function parseAuthConfirmUrl(href: string): AuthConfirmRequest {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return { kind: "missing" };
  }
  const hash = new URLSearchParams(url.hash.replace(/^#/, ""));
  const get = (key: string) => url.searchParams.get(key) ?? hash.get(key);

  const errorCode = get("error_code") ?? get("error");
  if (errorCode) {
    return { kind: "error", code: errorCode, message: friendlyAuthError(errorCode, get("error_description")) };
  }

  const tokenHash = get("token_hash")?.trim();
  const rawType = get("type")?.trim().toLowerCase() ?? "";
  if (tokenHash) {
    if (!(VERIFY_TYPES as readonly string[]).includes(rawType)) {
      return { kind: "error", code: "invalid_type", message: friendlyAuthError("invalid_type") };
    }
    const type = rawType as VerifyType;
    return { kind: "verify", tokenHash, type, flow: flowFor(type, get("flow")) };
  }

  // Legacy {{ .ConfirmationURL }} links arrive with tokens in the hash; the
  // Supabase client stores that session automatically (detectSessionInUrl).
  if (hash.get("access_token")) {
    const type = (VERIFY_TYPES as readonly string[]).includes(rawType) ? (rawType as VerifyType) : "signup";
    return { kind: "session", flow: flowFor(type, get("flow")) };
  }

  return { kind: "missing" };
}

export function friendlyAuthError(code: string, description?: string | null): string {
  const normalized = code.toLowerCase();
  if (normalized.includes("expired") || normalized === "otp_expired" || /expired|invalid/i.test(description ?? "")) {
    return "This link has expired or was already used. Request a new email from the Chess Universe app or website and use the newest link (check spam or junk if it doesn't arrive).";
  }
  if (normalized === "invalid_type") return "This link is incomplete. Open the newest Chess Universe email and tap its button again.";
  if (normalized === "access_denied") return "This link is no longer valid. Request a new email and try again.";
  if (normalized === "network") return "We couldn't reach Chess Universe. Check your connection and try again.";
  if (normalized === "weak_password") return "Choose a stronger password with at least 6 characters.";
  if (normalized === "same_password") return "Your new password must be different from your current password.";
  return "Something went wrong with this link. Request a new email and try again.";
}

/** Maps a Supabase AuthError (code/message/status) to the same friendly copy. */
export function friendlyVerifyError(error: { code?: string | null; message?: string | null; status?: number | null } | null | undefined): string {
  if (!error) return friendlyAuthError("unknown");
  const code = error.code ?? "";
  const message = error.message ?? "";
  if (/fetch|network|failed to fetch|load failed/i.test(message)) return friendlyAuthError("network");
  if (code) return friendlyAuthError(code, message);
  if (error.status === 401 || error.status === 403 || /expired|invalid/i.test(message)) return friendlyAuthError("otp_expired");
  return friendlyAuthError("unknown", message);
}

export const FLOW_COPY: Record<AuthFlow, { title: string; action: string; success: string; detail: string }> = {
  signup: {
    title: "Confirm your email",
    action: "Confirm my email",
    success: "Email confirmed",
    detail: "Your Chess Universe account is ready. Sign in to play online, keep your game history and sync your progress.",
  },
  magiclink: {
    title: "Sign in to Chess Universe",
    action: "Sign me in",
    success: "You're signed in",
    detail: "You're signed in to Chess Universe on this browser.",
  },
  recovery: {
    title: "Reset your password",
    action: "Continue",
    success: "Password updated",
    detail: "Your password was changed. Sign in with your new password.",
  },
  email_change: {
    title: "Confirm your new email",
    action: "Confirm email change",
    success: "Email change confirmed",
    detail: "If Chess Universe also sent a confirmation to your other address, open that link too to finish the change.",
  },
  invite: {
    title: "Accept your invitation",
    action: "Accept invitation",
    success: "Invitation accepted",
    detail: "Your Chess Universe account is ready.",
  },
};

/** True on iPhone / iPad (including iPadOS reporting as a Mac with touch). */
export function isIOSDevice(userAgent: string, maxTouchPoints = 0): boolean {
  if (/iPhone|iPad|iPod/i.test(userAgent)) return true;
  return /Macintosh/i.test(userAgent) && maxTouchPoints > 1;
}

export function isValidNewPassword(password: string, confirm: string): string | null {
  if (password.length < 6) return friendlyAuthError("weak_password");
  if (password !== confirm) return "The two passwords don't match.";
  return null;
}
