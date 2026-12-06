#!/usr/bin/env node
/**
 * End-to-end check of the email-link page on the DEPLOYED site, in mobile Safari's
 * engine (WebKit, iPhone profile) and in Chromium.
 *
 * Each run first opens the home page and reloads, so the service worker controls the
 * site, which is the state of a phone that has visited Chess Universe before. Then it
 * opens a password-reset link and a signup-confirmation link and goes through the whole
 * flow: no onboarding, token kept until Continue, verifyOtp, new password, updateUser,
 * success screen and the "Open Chess Universe" button on iPhone.
 *
 * Supabase's /auth/v1/verify and /auth/v1/user are answered by this script, so nothing
 * is sent to the real project and no email or account is touched. The request bodies are
 * asserted so the page is proven to call verifyOtp and updateUser correctly.
 *
 * Usage: BASE=https://chessuniverse.netlify.app node scripts/qa/auth-link-flow.mjs
 */
import { chromium, devices, webkit } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const base = (process.env.BASE ?? "https://chessuniverse.netlify.app").replace(/\/+$/, "");
const outDir = path.resolve(process.env.OUT_DIR ?? "auth-link-flow");
mkdirSync(outDir, { recursive: true });

const b64url = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
const now = Math.floor(Date.now() / 1000);
const user = { id: "00000000-0000-4000-8000-0000000000aa", aud: "authenticated", role: "authenticated", email: "qa@example.com", app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() };
const accessToken = `${b64url({ alg: "HS256", typ: "JWT" })}.${b64url({ sub: user.id, aud: "authenticated", role: "authenticated", exp: now + 3600, iat: now, session_id: "qa" })}.qa`;
const session = { access_token: accessToken, token_type: "bearer", expires_in: 3600, expires_at: now + 3600, refresh_token: "qa-refresh", user };

const runs = [
  { tag: "iphone-webkit", launcher: webkit, device: devices["iPhone 15 Pro"], ios: true },
  { tag: "desktop-chromium", launcher: chromium, device: { viewport: { width: 1280, height: 860 } }, ios: false },
];

const flows = [
  {
    name: "recovery",
    link: "/auth/confirm?token_hash=qa-recovery-token&type=recovery",
    verifyType: "recovery",
    title: "Reset your password",
    action: "Continue",
    success: "Password updated",
    setsPassword: true,
  },
  {
    name: "signup",
    link: "/auth/confirm?token_hash=qa-signup-token&type=email&flow=signup",
    verifyType: "email",
    title: "Confirm your email",
    action: "Confirm my email",
    success: "Email confirmed",
    setsPassword: false,
  },
];

const failures = [];
const report = { base, at: new Date().toISOString(), results: [] };
const check = (ok, message) => { if (!ok) failures.push(message); return ok; };

for (const run of runs) {
  const browser = await run.launcher.launch();
  for (const flow of flows) {
    const label = `${run.tag}/${flow.name}`;
    // Step 1: a returning visitor whose service worker controls the site must land on the
    // confirmation page, never onboarding. (Real network; the button is not pressed.)
    {
      const swContext = await browser.newContext({ ...run.device, serviceWorkers: "allow" });
      const swPage = await swContext.newPage();
      try {
        await swPage.goto(base + "/", { waitUntil: "networkidle" });
        await swPage.evaluate(() => Promise.race([navigator.serviceWorker.ready, new Promise((r) => setTimeout(r, 15000))]));
        await swPage.reload({ waitUntil: "networkidle" });
        const controlled = await swPage.evaluate(() => Boolean(navigator.serviceWorker?.controller));
        await swPage.goto(base + flow.link, { waitUntil: "networkidle" });
        await swPage.screenshot({ path: path.join(outDir, `${run.tag}-${flow.name}-0-with-service-worker.png`) });
        const onboarding = await swPage.locator(".onboarding-backdrop").count() > 0;
        check(controlled, `${label}: service worker did not take control (returning-visitor case not exercised)`);
        check(!onboarding, `${label}: onboarding covered the email link with the service worker active`);
        check(await swPage.getByRole("heading", { name: flow.title }).isVisible(), `${label}: "${flow.title}" not shown with the service worker active`);
        report.results.push({ label: `${label} (service worker)`, controlled, onboarding });
      } catch (error) {
        check(false, `${label} (service worker): ${error.message.split("\n")[0]}`);
      }
      await swContext.close();
    }

    // Step 2: the whole flow with Supabase answered by this script. Playwright cannot intercept
    // requests that pass through a service worker in WebKit, so this context blocks it.
    const context = await browser.newContext({ ...run.device, serviceWorkers: "block" });
    const page = await context.newPage();
    const calls = { verify: [], updateUser: [] };
    await context.route(/\/auth\/v1\/verify/, async (route) => {
      calls.verify.push(route.request().postDataJSON());
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(session) });
    });
    await context.route(/\/auth\/v1\/user/, async (route) => {
      if (route.request().method() === "PUT") calls.updateUser.push(route.request().postDataJSON());
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(user) });
    });
    const result = { label };
    try {
      await page.goto(base + flow.link, { waitUntil: "networkidle" });
      await page.screenshot({ path: path.join(outDir, `${run.tag}-${flow.name}-1-link.png`) });
      result.onboardingVisible = await page.locator(".onboarding-backdrop").count() > 0;
      check(!result.onboardingVisible, `${label}: onboarding covered the email link`);
      check(await page.getByRole("heading", { name: flow.title }).isVisible(), `${label}: "${flow.title}" not shown`);
      check(new URL(page.url()).searchParams.get("token_hash") !== null, `${label}: token dropped before Continue`);

      await page.getByRole("button", { name: flow.action }).click();
      if (flow.setsPassword) {
        await page.getByLabel("New password", { exact: true }).waitFor({ timeout: 10000 });
        await page.screenshot({ path: path.join(outDir, `${run.tag}-${flow.name}-2-form.png`) });
        await page.getByLabel("New password", { exact: true }).fill("qa-New-pass-123");
        await page.getByLabel("Confirm new password").fill("qa-New-pass-123");
        await page.getByRole("button", { name: "Save new password" }).click();
      }
      await page.getByRole("heading", { name: flow.success }).waitFor({ timeout: 10000 });
      await page.screenshot({ path: path.join(outDir, `${run.tag}-${flow.name}-3-done.png`) });

      check(calls.verify.length === 1, `${label}: verifyOtp called ${calls.verify.length} times`);
      check(calls.verify[0]?.token_hash?.startsWith("qa-") && calls.verify[0]?.type === flow.verifyType, `${label}: verifyOtp body ${JSON.stringify(calls.verify[0])}`);
      if (flow.setsPassword) check(calls.updateUser[0]?.password === "qa-New-pass-123", `${label}: updateUser did not send the new password`);
      check(new URL(page.url()).searchParams.get("token_hash") === null, `${label}: token left in the URL after use`);
      check(new URL(page.url()).pathname.replace(/\/+$/, "") === "/auth/confirm", `${label}: left the confirmation page (${page.url()})`);
      if (run.ios) {
        const open = page.getByRole("link", { name: "Open Chess Universe" });
        check(await open.isVisible() && (await open.getAttribute("href")) === "chessuniverse://account", `${label}: no "Open Chess Universe" button`);
      }
      result.calls = calls;
    } catch (error) {
      check(false, `${label}: ${error.message.split("\n")[0]}`);
      await page.screenshot({ path: path.join(outDir, `${run.tag}-${flow.name}-error.png`) }).catch(() => {});
    }
    report.results.push(result);
    await context.close();
  }
  await browser.close();
}

report.failures = failures;
writeFileSync(path.join(outDir, "report.json"), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
if (failures.length) {
  console.error(`\n${failures.length} failure(s):\n- ${failures.join("\n- ")}`);
  process.exit(1);
}
console.log("\nEmail-link flow passed in WebKit (iPhone) and Chromium.");
