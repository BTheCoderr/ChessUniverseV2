import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import {
  AUTH_CONFIRM_PATH,
  FLOW_COPY,
  isAuthConfirmPath,
  IOS_APP_SIGN_IN_URL,
  friendlyVerifyError,
  isIOSDevice,
  isValidNewPassword,
  parseAuthConfirmUrl,
} from "../src/lib/authConfirm.ts";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const BASE = "https://chessuniverse.netlify.app/auth/confirm";

test("token_hash links are parsed for every auth email type", () => {
  assert.deepEqual(parseAuthConfirmUrl(`${BASE}?token_hash=abc&type=email&flow=signup`), { kind: "verify", tokenHash: "abc", type: "email", flow: "signup" });
  assert.deepEqual(parseAuthConfirmUrl(`${BASE}?token_hash=abc&type=email`), { kind: "verify", tokenHash: "abc", type: "email", flow: "signup" });
  assert.equal(parseAuthConfirmUrl(`${BASE}?token_hash=abc&type=email&flow=magiclink`).flow, "magiclink");
  assert.equal(parseAuthConfirmUrl(`${BASE}?token_hash=abc&type=recovery`).flow, "recovery");
  assert.equal(parseAuthConfirmUrl(`${BASE}?token_hash=abc&type=email_change`).flow, "email_change");
  assert.equal(parseAuthConfirmUrl(`${BASE}?token_hash=abc&type=signup`).flow, "signup");
});

test("bad, expired and empty links show an error instead of a blank or home page", () => {
  assert.equal(parseAuthConfirmUrl(`${BASE}?token_hash=abc&type=bogus`).kind, "error");
  const expired = parseAuthConfirmUrl(`${BASE}#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired`);
  assert.equal(expired.kind, "error");
  assert.match(expired.message, /expired or was already used/);
  assert.equal(parseAuthConfirmUrl(BASE).kind, "missing");
  assert.equal(parseAuthConfirmUrl("not a url").kind, "missing");
  assert.match(friendlyVerifyError({ message: "Failed to fetch" }), /connection/);
  assert.match(friendlyVerifyError({ code: "otp_expired", message: "Token has expired or is invalid", status: 403 }), /expired/);
});

test("legacy ConfirmationURL redirects with tokens in the hash are recognized", () => {
  assert.deepEqual(parseAuthConfirmUrl(`${BASE}#access_token=x&refresh_token=y&type=recovery`), { kind: "session", flow: "recovery" });
});

test("the Open Chess Universe button uses the existing Expo scheme, not an invented one", () => {
  const app = JSON.parse(read("apps/mobile/app.json"));
  assert.equal(app.expo.scheme, "chessuniverse");
  assert.equal(IOS_APP_SIGN_IN_URL, `${app.expo.scheme}://account`);
  assert.ok(existsSync(new URL("../apps/mobile/app/account.tsx", import.meta.url)), "expo-router route for chessuniverse://account");
  assert.equal(isIOSDevice("Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X)"), true);
  assert.equal(isIOSDevice("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 5), true, "iPadOS desktop UA");
  assert.equal(isIOSDevice("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", 0), false);
  assert.equal(isIOSDevice("Mozilla/5.0 (Windows NT 10.0; Win64; x64)"), false);
});

test("password reset validation", () => {
  assert.match(isValidNewPassword("123", "123"), /at least 6/);
  assert.match(isValidNewPassword("secret1", "secret2"), /don't match/);
  assert.equal(isValidNewPassword("secret1", "secret1"), null);
  for (const flow of Object.values(FLOW_COPY)) assert.ok(flow.title && flow.action && flow.success && flow.detail);
});

test("an auth link is its own page and never the onboarding home screen", () => {
  assert.equal(isAuthConfirmPath("/auth/confirm"), true);
  assert.equal(isAuthConfirmPath("/auth/confirm/"), true);
  assert.equal(isAuthConfirmPath("/auth/confirm/extra"), false);
  assert.equal(isAuthConfirmPath("/"), false);
  assert.equal(isAuthConfirmPath("/support"), false);

  const main = read("src/main.tsx");
  assert.match(main, /isAuthConfirmPath\(window\.location\.pathname\) \? <AuthConfirmPage \/> : <App \/>/);
  assert.doesNotMatch(main, /<App \/> : <AuthConfirmPage/);
  assert.equal(AUTH_CONFIRM_PATH, "/auth/confirm");

  const onboarding = read("src/components/FirstRunOnboarding.tsx");
  const show = onboarding.slice(onboarding.indexOf("function shouldShow"));
  const gate = show.indexOf("if (isAuthConfirmPath(window.location.pathname)) return false;");
  const storage = show.indexOf("localStorage.getItem(ONBOARDING_KEY)");
  assert.ok(gate > 0 && storage > gate, "the auth path is rejected before onboarding can open");
  assert.doesNotMatch(read("src/components/AuthConfirmPage.tsx"), /FirstRunOnboarding|Where should we start/);

  const app = read("src/App.tsx");
  const guard = app.indexOf("if (isAuthConfirmPath(window.location.pathname)) return;");
  const rewrite = app.indexOf('window.history.pushState({}, "", path);');
  assert.ok(guard > 0 && rewrite > guard, "the app does not replace an auth URL with the home path");
});

test("/auth/confirm renders a standalone page that verifies only after a tap", () => {
  const main = read("src/main.tsx");
  assert.match(main, /isAuthConfirmPath\(window\.location\.pathname\) \? <AuthConfirmPage \/> : <App \/>/);
  assert.equal(AUTH_CONFIRM_PATH, "/auth/confirm");
  const page = read("src/components/AuthConfirmPage.tsx");
  assert.match(page, /onClick=\{\(\) => void verify\(\)\}/, "token is verified from a button, not on page load");
  assert.match(page, /verifyOtp\(\{ token_hash: request\.tokenHash, type: request\.type \}\)/);
  assert.match(page, /flow === "recovery" \? \{ name: "set-password" \} : \{ name: "success" \}/);
  assert.match(page, /updateUser\(\{ password \}\)/);
  assert.match(page, /Choose a new password/);
  assert.match(page, /Save new password/);
  assert.equal(FLOW_COPY.recovery.title, "Reset your password");
  assert.equal(FLOW_COPY.recovery.action, "Continue");
  assert.equal(FLOW_COPY.signup.title, "Confirm your email");
  assert.equal(FLOW_COPY.signup.action, "Confirm my email");
  assert.match(page, /Continue to Chess Universe on the web/);
  assert.match(page, /Open Chess Universe/);
  assert.match(page, /stripTokensFromUrl\(\)/);
  // A 200 rewrite keeps the path and the token query. A 301/302 can drop them.
  const netlify = read("netlify.toml");
  assert.match(netlify, /from = "\/\*"\s*\n\s*to = "\/index\.html"\s*\n\s*status = 200/);
  assert.doesNotMatch(netlify, /from = "\/\*"[\s\S]{0,80}status = 30[12]/);
  assert.match(netlify, /ignore = "bash scripts\/netlify-ignore\.sh \|\| exit 1"/);
  assert.match(read("vite.config.ts"), /navigateFallbackDenylist: \[\/\^\\\/auth\\\//);
  const ignore = read("scripts/netlify-ignore.sh");
  assert.match(ignore, /set \+e/);
  assert.match(ignore, /^\s*exit 0$/m);
  assert.match(ignore, /^\s*exit 1$/m);
  assert.match(read("vite.config.ts"), /importScripts: \["\/sw-auth-reload\.js"\]/);
  assert.match(read("public/sw-auth-reload.js"), /\/auth\/confirm/);
  assert.match(read("public/sw-auth-reload.js"), /auth-confirm-ping/);
  assert.match(read("public/sw-auth-reload.js"), /if \(!current\) await client\.navigate\(client\.url\)/);
  assert.match(read("index.html"), /auth-confirm-current/);
});

test("the Netlify ignore script can only skip or build", () => {
  const run = (cached) => spawnSync("bash", ["scripts/netlify-ignore.sh"], {
    cwd: new URL("..", import.meta.url),
    env: { ...process.env, CACHED_COMMIT_REF: cached, COMMIT_REF: "HEAD" },
    encoding: "utf8",
    timeout: 20000,
  });
  assert.equal(run("HEAD").status, 1, "the same commit is not proof that production already has this site");
  const missing = run("deadbeefdeadbeefdeadbeefdeadbeefdeadbeef");
  assert.equal(missing.status, 1, "a missing cached commit builds instead of failing the deploy");
  const parent = spawnSync("git", ["rev-parse", "HEAD^"], { cwd: new URL("..", import.meta.url), encoding: "utf8" });
  assert.equal(run(parent.stdout.trim()).status, 1, "a site change against the previous commit builds");
});

const TEMPLATES = {
  confirmation: "type=email&flow=signup",
  recovery: "type=recovery",
  magic_link: "type=email&flow=magiclink",
  email_change: "type=email_change",
};

test("Supabase email templates are branded and link to /auth/confirm with token_hash", () => {
  for (const [name, query] of Object.entries(TEMPLATES)) {
    const html = read(`supabase/templates/${name}.html`);
    const link = `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&${query}`;
    assert.ok(html.includes(`href="${link}"`), `${name}: button links to ${link}`);
    assert.doesNotMatch(html, /\{\{\s*\.ConfirmationURL\s*\}\}/, `${name}: no ConfirmationURL (tracking-safe)`);
    assert.match(html, /\{\{ \.Email \}\}/);
    assert.match(html, /#08152D/i);
    assert.match(html, /#F2C064/i);
    assert.match(html, /https:\/\/chessuniverse\.netlify\.app\/brand\/knight-icon-192\.png/);
    assert.doesNotMatch(html, /#(?:d7ff4a|0b0e0f|151a1b)/i, `${name}: no legacy lime branding`);
    assert.match(html, /name="viewport"/);
    // Only known Supabase variables
    for (const v of html.match(/\{\{[^}]*\}\}/g)) assert.match(v, /^\{\{ \.(SiteURL|TokenHash|Email|NewEmail) \}\}$/, `${name}: unexpected template variable ${v}`);
  }
  assert.match(read("supabase/templates/email_change.html"), /\{\{ \.NewEmail \}\}/);
});

test("website no longer ships the lime-green banner", () => {
  assert.ok(!existsSync(new URL("../public/brand/chess-universe-banner.jpg", import.meta.url)));
  assert.doesNotMatch(read("src/components/AboutPage.tsx"), /chess-universe-banner/);
  assert.match(read("src/components/AboutPage.tsx"), /\/brand\/og-image\.jpg/);
});

test("no legacy lime brand assets remain in the website or native asset sources", async () => {
  const { readdirSync, statSync } = await import("node:fs");
  assert.ok(!existsSync(new URL("../public/pwa-icon.svg", import.meta.url)), "lime PWA icon removed");
  assert.ok(!existsSync(new URL("../assets/logo.svg", import.meta.url)), "lime Capacitor logo removed");
  assert.ok(existsSync(new URL("../assets/logo.png", import.meta.url)), "gold knight Capacitor logo present");
  const walk = (dir) => readdirSync(new URL(`../${dir}`, import.meta.url)).flatMap((name) => {
    const rel = `${dir}/${name}`;
    return statSync(new URL(`../${rel}`, import.meta.url)).isDirectory() ? walk(rel) : [rel];
  });
  for (const file of [...walk("public"), ...walk("src"), "index.html", ...walk("supabase/templates")]) {
    if (!/\.(svg|css|html|tsx?|json|webmanifest)$/.test(file)) continue;
    assert.doesNotMatch(read(file), /#(?:d7ff4a|0b0e0f)\b/i, `${file} contains legacy lime/charcoal`);
  }
  assert.match(read("scripts/sync-brand-icons.py"), /"assets\/logo\.png": 1024/);
});

test("sign-up and reset messages tell people to check spam (shared Brevo sender)", () => {
  assert.match(read("src/components/AuthPanel.tsx"), /Account created\. Check your email[^"]*spam or junk/);
  assert.match(read("src/components/AuthPanel.tsx"), /reset link is on its way[^"]*spam or junk/);
  assert.match(read("src/components/SupportPage.tsx"), /confirmation or reset email didn’t arrive/);
  const app = read("apps/mobile/app/account.tsx");
  assert.match(app, /Account created\.[^"]*Check spam or junk/);
  assert.match(app, /we sent a reset link[^"]*Check spam or junk/);
});
