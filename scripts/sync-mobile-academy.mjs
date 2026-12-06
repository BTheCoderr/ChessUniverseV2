#!/usr/bin/env node
/**
 * Keep the native iOS guided Academy identical to the website's: the same
 * lessons, the same move validation and feedback, the same progress rules.
 * Source of truth: src/lib/academyTutorial*.ts
 * Output: apps/mobile/lib/academyTutorial*.ts — do not edit by hand.
 *
 *   node scripts/sync-mobile-academy.mjs          # regenerate
 *   node scripts/sync-mobile-academy.mjs --check  # CI drift check
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const files = ["academyTutorial.ts", "academyTutorialEngine.ts", "academyTutorialProgress.ts"];

function banner(file) {
  return `/**
 * Generated from ../../src/lib/${file} (the website's guided Academy).
 * Do not edit directly. Regenerate: node scripts/sync-mobile-academy.mjs
 */
`;
}

let drift = false;
for (const file of files) {
  const source = readFileSync(path.join(root, "src/lib", file), "utf8");
  // The modules must stay portable: chess.js and each other, nothing else.
  for (const [, specifier] of source.matchAll(/from\s+"([^"]+)"/g)) {
    const allowed = specifier === "chess.js" || files.includes(specifier.replace(/^\.\//, ""));
    if (!allowed) throw new Error(`${file} imports "${specifier}", which the native app cannot share`);
  }

  const generated = banner(file) + source;
  const out = path.join(root, "apps/mobile/lib", file);
  if (process.argv.includes("--check")) {
    let actual = "";
    try {
      actual = readFileSync(out, "utf8");
    } catch {
      // Reported as drift below.
    }
    if (actual !== generated) {
      drift = true;
      console.error(`apps/mobile/lib/${file} has drifted from src/lib/${file}.`);
    }
  } else {
    writeFileSync(out, generated, "utf8");
    console.log(`Synced apps/mobile/lib/${file}`);
  }
}

if (process.argv.includes("--check")) {
  if (drift) {
    console.error("Run node scripts/sync-mobile-academy.mjs");
    process.exitCode = 1;
  } else console.log(`Native and web guided Academy match (${files.length} modules).`);
}
