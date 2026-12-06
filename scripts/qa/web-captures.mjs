#!/usr/bin/env node
/**
 * Playwright captures of the BUILT WEBSITE (vite preview), not the iOS app.
 * Every file is prefixed "website-" so it is never mistaken for native iOS.
 *   BASE_URL=http://127.0.0.1:4173 node scripts/qa/web-captures.mjs
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { chromium, devices } from "playwright";

const base = process.env.BASE_URL ?? "http://127.0.0.1:4173";
const out = path.resolve(process.env.OUT_DIR ?? "qa-captures/website");
mkdirSync(out, { recursive: true });
const log = [];
const note = (m) => { log.push(m); console.log(m); };

const browser = await chromium.launch();
// 440x956 CSS px at 3x = 1320x2868, Apple's 6.9" iPhone screenshot size.
const context = await browser.newContext({
  ...devices["iPhone 15 Pro Max"],
  viewport: { width: 440, height: 956 },
  deviceScaleFactor: 3,
  recordVideo: { dir: out, size: { width: 440, height: 956 } },
});
await context.addInitScript(() => { try { localStorage.setItem("chess-universe-onboarding-v1", "done"); } catch {} });
const page = await context.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });

async function shot(name) { await page.waitForTimeout(700); await page.screenshot({ path: path.join(out, `website-${name}.png`) }); note(`captured website-${name}.png`); }
async function home() { await page.goto(base, { waitUntil: "networkidle" }); }
async function clickText(text) {
  const el = page.getByRole("button", { name: text, exact: true }).first();
  await el.click({ timeout: 8000 });
}
async function tryStep(name, fn) { try { await fn(); } catch (e) { note(`STEP FAILED ${name}: ${e.message.split("\n")[0]}`); } }

await tryStep("home", async () => { await home(); await shot("01-home"); });
await tryStep("practice", async () => {
  await home(); await clickText("Play now");
  await page.locator("[data-square]").first().waitFor({ timeout: 10000 });
  await shot("02-practice-start");
  for (const [from, to] of [["e7", "e5"], ["g8", "f6"], ["b8", "c6"]]) {
    await page.locator(`[data-square="${from}"]`).click();
    await page.locator(`[data-square="${to}"]`).click();
    await page.waitForTimeout(2500);
  }
  await shot("02b-practice-midgame");
});
for (const [label, button] of [["03-academy", "Learn chess"], ["04-puzzles", "Puzzles"], ["05-legends", "Legends"], ["06-online", "Find a game"]]) {
  await tryStep(label, async () => { await home(); await clickText(button); await shot(label); });
}
/**
 * Academy › Guided lessons: play lesson 1 to completion on the board
 * (demonstration, a wrong move, hints, three exercises, lesson awarded).
 */
async function guidedLesson(target, label) {
  const capture = async (name) => {
    await target.evaluate(() => {
      const top = document.querySelector(".guided-stage-tabs")?.getBoundingClientRect().top ?? 0;
      window.scrollTo(0, top + window.scrollY - 76);
    });
    await target.waitForTimeout(700);
    await target.screenshot({ path: path.join(out, `website-03b-guided-${label}-${name}.png`) });
    note(`captured website-03b-guided-${label}-${name}.png`);
  };
  await target.goto(base, { waitUntil: "networkidle" });
  await target.getByRole("button", { name: "Learn chess", exact: true }).first().click({ timeout: 8000 });
  await target.getByRole("button", { name: "Guided lessons", exact: true }).click({ timeout: 8000 });
  const lessons = target.locator(".guided-lessons");
  const press = (name) => lessons.getByRole("button", { name, exact: true }).click({ timeout: 8000 });
  const move = async (from, to) => {
    await lessons.locator(`[data-square="${from}"]`).click({ timeout: 8000 });
    await lessons.locator(`[data-square="${to}"]`).click({ timeout: 8000 });
  };

  await press("Next move");
  await lessons.getByText("move 1 of 7").waitFor({ timeout: 8000 });
  await capture("1-demonstration");

  await press("Start practice");
  await move("a7", "a6");
  await lessons.getByText("Not quite").waitFor({ timeout: 8000 });
  await press("Show hint");
  await press("Next hint");
  await capture("2-wrong-move-and-hint");

  await move("e7", "e5");
  await press("Next exercise");
  await move("g8", "f6");
  await lessons.getByText("White replies").waitFor({ timeout: 8000 });
  await move("b8", "c6");
  await press("Next exercise");
  if (await lessons.getByText("LESSON COMPLETE").count()) throw new Error("lesson was awarded before its last exercise");
  await move("f8", "b4");
  await lessons.getByText("LESSON COMPLETE").waitFor({ timeout: 8000 });
  await capture("3-lesson-complete");

  // Completion survives a reload of the site.
  await target.reload({ waitUntil: "networkidle" });
  const stored = await target.evaluate(() => localStorage.getItem("chess-universe-academy-tutorial-v1:guest"));
  if (!stored?.includes('"lessons":["board-basics"]')) throw new Error(`lesson progress was not saved: ${stored}`);
  note(`guided lesson (${label}) completed on the board and persisted`);
}

await tryStep("guided-lessons-phone", () => guidedLesson(page, "phone"));
for (const [label, viewport] of [["tablet", { width: 1024, height: 1366 }], ["desktop", { width: 1440, height: 900 }]]) {
  await tryStep(`guided-lessons-${label}`, async () => {
    const wide = await browser.newContext({ viewport, deviceScaleFactor: 1 });
    await wide.addInitScript(() => { try { localStorage.setItem("chess-universe-onboarding-v1", "done"); } catch {} });
    const widePage = await wide.newPage();
    widePage.on("pageerror", (e) => errors.push(`${label}: ${e}`));
    try { await guidedLesson(widePage, label); } finally { await wide.close(); }
  });
}

await tryStep("privacy", async () => { await page.goto(`${base}/privacy`, { waitUntil: "networkidle" }); await shot("07-privacy"); });
await tryStep("support", async () => { await page.goto(`${base}/support`, { waitUntil: "networkidle" }); await shot("08-support"); });

const video = page.video();
await context.close();
if (video) note(`video ${await video.path()}`);
await browser.close();
writeFileSync(path.join(out, "capture-log.txt"), [`source=WEBSITE (vite preview of this commit), NOT native iOS`, `base=${base}`, ...log, "", "page errors:", ...errors].join("\n"));
