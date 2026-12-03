import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const req = createRequire(path.join(root, "package.json"));
const pkg = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));

function resolveFrom(name, fromDir) {
  return req.resolve(name, { paths: [fromDir, root] });
}

function packageVersion(modulePath) {
  let dir = path.dirname(modulePath);
  while (dir !== path.dirname(dir)) {
    const candidate = path.join(dir, "package.json");
    try {
      const json = JSON.parse(readFileSync(candidate, "utf8"));
      if (json.name) return { name: json.name, version: json.version, dir };
    } catch {
      // keep walking
    }
    dir = path.dirname(dir);
  }
  throw new Error(`No package.json above ${modulePath}`);
}

test("overrides keep Expo SDK 54 and route tar through the patched extract shim", () => {
  assert.match(pkg.dependencies.expo, /~54\./);
  assert.match(pkg.dependencies["expo-router"], /~6\./);
  assert.equal(pkg.dependencies["react-native"], "0.81.5");
  assert.equal(pkg.dependencies.tar, "file:vendor/tar-extract-stream");
  assert.equal(pkg.overrides.tar, "$tar");
});

test("Expo CLI tar.extract stays pipeable and extracts with patched tar 8.1.1", async () => {
  const expoDir = path.dirname(req.resolve("expo/package.json"));
  const cliDir = path.join(expoDir, "node_modules/@expo/cli");
  const tarPath = resolveFrom("tar", cliDir);
  const resolved = packageVersion(tarPath);
  assert.equal(resolved.name, "tar");
  assert.equal(resolved.version, "8.1.1");

  const tar = req(tarPath);
  const patched = packageVersion(req.resolve("node-tar/package.json", { paths: [resolved.dir] }));
  assert.equal(patched.name, "tar");
  assert.equal(patched.version, "8.1.1");
  assert.notEqual(patched.dir, resolved.dir);

  const source = mkdtempSync(path.join(os.tmpdir(), "cu-tar-src-"));
  const packageDir = path.join(source, "package", "HelloWorld");
  mkdirSync(packageDir, { recursive: true });
  writeFileSync(path.join(packageDir, "gitignore"), "keep\n");
  const archive = path.join(source, "template.tgz");
  await tar.create({ file: archive, cwd: source, gzip: true }, ["package"]);

  const cwd = mkdtempSync(path.join(os.tmpdir(), "cu-tar-out-"));
  await pipeline(
    Readable.from(readFileSync(archive)),
    tar.extract({
      cwd,
      strip: 1,
      onentry(entry) {
        entry.path = entry.path.replace(/HelloWorld/g, "ChessUniverse");
        if (entry.type && /^file$/i.test(entry.type) && path.basename(entry.path) === "gitignore") {
          entry.path = entry.path.replace(/gitignore$/, ".gitignore");
        }
      },
    }, [])
  );

  assert.equal(readFileSync(path.join(cwd, "ChessUniverse", ".gitignore"), "utf8"), "keep\n");
});

test("xcode and Expo glob APIs used during prebuild still resolve", () => {
  const xcodeDir = path.dirname(req.resolve("xcode/package.json"));
  const uuid = req(resolveFrom("uuid", xcodeDir));
  assert.equal(typeof uuid.v4, "function");
  assert.match(uuid.v4().replace(/-/g, ""), /^[0-9a-f]{32}$/i);

  const expoDir = path.dirname(req.resolve("expo/package.json"));
  const cliDir = path.join(expoDir, "node_modules/@expo/cli");
  const glob = req(resolveFrom("glob", cliDir));
  assert.equal(typeof glob.glob, "function");
  assert.equal(typeof glob.globStream, "function");
});
