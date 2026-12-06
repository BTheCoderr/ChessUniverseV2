#!/usr/bin/env node
/**
 * Visual + cache audit of a DEPLOYED Chess Universe website (production or a
 * deploy preview). Captures iPhone and desktop screenshots of every main
 * screen and reports: legacy lime colors still rendered, service worker /
 * cache state, manifest and icons, built asset hashes.
 *
 *   SITES="production=https://chessuniverse.netlify.app" OUT_DIR=audit node scripts/qa/web-visual-audit.mjs
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const sites = (process.env.SITES ?? "production=https://chessuniverse.netlify.app")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean)
  .map((s) => {
    const [label, ...rest] = s.split("=");
    return { label, base: rest.join("=").replace(/\/$/, "") };
  });
const outRoot = path.resolve(process.env.OUT_DIR ?? "qa-captures/web-visual-audit");
const VIEWPORTS = [
  { tag: "iphone", viewport: { width: 440, height: 956 }, scale: 3, mobile: true },
  { tag: "desktop", viewport: { width: 1440, height: 900 }, scale: 1, mobile: false },
];
const URL_PAGES = [
  ["about", "/about"],
  ["support", "/support"],
  ["privacy", "/privacy"],
  ["auth-confirm-error", "/auth/confirm?token_hash=audit&type=bogus"],
  ["auth-confirm-ready", "/auth/confirm?token_hash=audit&type=email&flow=signup"],
  ["auth-confirm-recovery", "/auth/confirm?token_hash=audit&type=recovery"],
];
const HOME_BUTTONS = [
  ["practice", "Play now"],
  ["academy", "Learn chess"],
  ["puzzles", "Puzzles"],
  ["legends", "Legends"],
  ["online", "Find a game"],
];

// Runs in the page: every rendered element whose computed colors are lime-ish.
const LIME_SCAN = () => {
  const lime = (c) => {
    const m = c && c.match(/rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?/);
    if (!m) return false;
    const [r, g, b, a] = [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4]];
    return a > 0.05 && g > 185 && r > 120 && r < 235 && b < 120 && g - r > 15;
  };
  const hits = [];
  for (const el of document.querySelectorAll("*")) {
    const cs = getComputedStyle(el);
    for (const prop of ["color", "backgroundColor", "borderTopColor", "fill", "stroke", "outlineColor"]) {
      if (lime(cs[prop])) hits.push(`${el.tagName.toLowerCase()}.${String(el.className).slice(0, 40)} ${prop}=${cs[prop]}`);
    }
    if (/rgba?\(/.test(cs.backgroundImage) && cs.backgroundImage.split(/(?=rgba?\()/).some(lime)) hits.push(`${el.tagName.toLowerCase()}.${String(el.className).slice(0, 40)} background-image`);
  }
  const images = [...document.images].map((i) => i.currentSrc || i.src);
  return { hits: [...new Set(hits)].slice(0, 40), hitCount: hits.length, images: [...new Set(images)], bodyBg: getComputedStyle(document.body).backgroundColor, theme: document.querySelector('meta[name="theme-color"]')?.content ?? null };
};

const browser = await chromium.launch();
const report = { generated_at: new Date().toISOString(), sites: [] };

for (const { label, base } of sites) {
  const siteReport = { label, base, pages: {}, checks: {} };
  const out = path.join(outRoot, label);
  mkdirSync(out, { recursive: true });

  // Static checks
  const fetchText = async (p) => {
    try {
      const r = await fetch(base + p, { redirect: "follow" });
      return { status: r.status, type: r.headers.get("content-type"), cache: r.headers.get("cache-control"), body: await r.text() };
    } catch (e) {
      return { status: 0, error: String(e) };
    }
  };
  const index = await fetchText("/");
  siteReport.checks.index_assets = [...(index.body ?? "").matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1]);
  siteReport.checks.index_theme = (index.body ?? "").match(/name="theme-color" content="([^"]+)"/)?.[1] ?? null;
  const manifest = await fetchText("/manifest.webmanifest");
  try { siteReport.checks.manifest = JSON.parse(manifest.body); } catch { siteReport.checks.manifest = { status: manifest.status }; }
  const sw = await fetchText("/sw.js");
  siteReport.checks.sw = { status: sw.status, cache_control: sw.cache, precaches_index: /index\.html/.test(sw.body ?? ""), precache_assets: [...(sw.body ?? "").matchAll(/assets\/[\w.-]+\.(?:js|css)/g)].map((m) => m[0]) };
  for (const legacy of ["/pwa-icon.svg", "/brand/chess-universe-banner.jpg"]) {
    const r = await fetchText(legacy);
    // SPA fallback returns index.html (text/html) for missing files.
    siteReport.checks[`legacy ${legacy}`] = r.status === 200 && !/text\/html/.test(r.type ?? "") ? "STILL SERVED" : "gone";
  }

  for (const vp of VIEWPORTS) {
    const context = await browser.newContext({ viewport: vp.viewport, deviceScaleFactor: vp.scale, isMobile: vp.mobile, hasTouch: vp.mobile, serviceWorkers: "allow",
      userAgent: vp.mobile ? "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1" : undefined });
    await context.addInitScript(() => { try { localStorage.setItem("chess-universe-onboarding-v1", "done"); } catch {} });
    const page = await context.newPage();
    const shot = async (name) => {
      await page.waitForTimeout(900);
      const file = `${label}-${vp.tag}-${name}.png`;
      await page.screenshot({ path: path.join(out, file), fullPage: false });
      const scan = await page.evaluate(LIME_SCAN);
      siteReport.pages[`${vp.tag}/${name}`] = { file, ...scan };
    };
    const tryStep = async (name, fn) => { try { await fn(); } catch (e) { siteReport.pages[`${vp.tag}/${name}`] = { error: e.message.split("\n")[0] }; } };

    await tryStep("home", async () => { await page.goto(base + "/", { waitUntil: "networkidle" }); await shot("home"); });
    // Service worker state after first load + a reload
    await tryStep("sw", async () => {
      await page.reload({ waitUntil: "networkidle" });
      siteReport.checks[`sw_runtime_${vp.tag}`] = await page.evaluate(async () => ({
        controlled: Boolean(navigator.serviceWorker?.controller),
        registrations: (await navigator.serviceWorker?.getRegistrations?.())?.map((r) => r.active?.scriptURL) ?? [],
        caches: (await caches.keys?.()) ?? [],
      }));
    });
    for (const [name, label2] of HOME_BUTTONS) {
      await tryStep(name, async () => {
        await page.goto(base + "/", { waitUntil: "networkidle" });
        await page.getByRole("button", { name: label2, exact: true }).first().click({ timeout: 8000 });
        await shot(name);
      });
    }
    for (const [name, p] of URL_PAGES) {
      await tryStep(name, async () => {
        await page.goto(base + p, { waitUntil: "networkidle" });
        await shot(name);
        // Email links are opened after the service worker controls the site (home + reload above),
        // which is exactly the phone case: they must show the confirmation page, never onboarding,
        // and must keep the token in the URL until the person taps Continue.
        if (name.startsWith("auth-confirm")) {
          siteReport.checks[`${name}_${vp.tag}`] = await page.evaluate(() => ({
            onboarding: Boolean(document.querySelector(".onboarding-backdrop")),
            tokenKept: new URL(location.href).searchParams.get("token_hash") === "audit",
            path: location.pathname,
            heading: document.querySelector("h1")?.textContent?.trim() ?? null,
          }));
        }
      });
    }
    await context.close();
  }
  report.sites.push(siteReport);
}
await browser.close();

mkdirSync(outRoot, { recursive: true });
writeFileSync(path.join(outRoot, "report.json"), JSON.stringify(report, null, 2));
const lines = [];
for (const s of report.sites) {
  lines.push(`## ${s.label} — ${s.base}`, "");
  lines.push(`- index theme-color: ${s.checks.index_theme}; assets: ${s.checks.index_assets.join(", ")}`);
  lines.push(`- manifest theme/bg: ${s.checks.manifest?.theme_color} / ${s.checks.manifest?.background_color}; icons: ${(s.checks.manifest?.icons ?? []).map((i) => i.src).join(", ")}`);
  lines.push(`- sw.js: ${s.checks.sw.status}, cache-control: ${s.checks.sw.cache_control}, precache: ${s.checks.sw.precache_assets.join(", ")}`);
  for (const [k, v] of Object.entries(s.checks)) if (k.startsWith("legacy") || k.startsWith("sw_runtime")) lines.push(`- ${k}: ${JSON.stringify(v)}`);
  lines.push("", "| screen | lime elements | body bg | error |", "|---|---|---|---|");
  for (const [k, v] of Object.entries(s.pages)) lines.push(`| ${k} | ${v.hitCount ?? "-"} | ${v.bodyBg ?? "-"} | ${v.error ?? ""} |`);
  const limePages = Object.entries(s.pages).filter(([, v]) => v.hitCount);
  for (const [k, v] of limePages) lines.push("", `### lime on ${k}`, ...v.hits.map((h) => `- ${h}`));
  lines.push("");
}
writeFileSync(path.join(outRoot, "SUMMARY.md"), lines.join("\n"));
console.log(lines.join("\n"));
