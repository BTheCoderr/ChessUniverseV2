import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtempSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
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

test("overrides keep Expo SDK 54 and do not pin tar 8 for prebuild", () => {
  assert.match(pkg.dependencies.expo, /~54\./);
  assert.match(pkg.dependencies["expo-router"], /~6\./);
  assert.equal(pkg.dependencies["react-native"], "0.81.5");
  assert.equal(pkg.overrides.tar, "7.5.24");
  assert.notEqual(pkg.overrides.tar, "8.1.1");
});

test("Expo CLI tar.extract still returns a Node stream (tar 7 API)", async () => {
  const expoDir = path.dirname(req.resolve("expo/package.json"));
  const cliDir = path.join(expoDir, "node_modules/@expo/cli");
  const tarPath = resolveFrom("tar", cliDir);
  const { name, version } = packageVersion(tarPath);
  assert.equal(name, "tar");
  assert.match(version, /^7\./, `Expo CLI must resolve tar 7.x, got ${version}`);

  const tar = req(tarPath);
  const cwd = mkdtempSync(path.join(os.tmpdir(), "cu-tar-"));
  const extract = tar.extract({ cwd }, []);
  assert.equal(
    typeof extract?.on,
    "function",
    "tar.extract({ cwd }) must be pipeable; tar 8 throws 'extract needs input or file'"
  );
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
