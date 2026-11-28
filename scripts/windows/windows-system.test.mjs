import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { findNpmCli, missingRequirements, parseListenerPids, webView2Installed } from "./windows-system.mjs";

test("npm is located as a JavaScript entry point without executing a .cmd shell shim", async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), "Hivo npm & Unicode 中文 "));
  t.after(() => rm(root, { recursive: true, force: true }));
  const npmCli = path.join(root, "node_modules", "npm", "bin", "npm-cli.js");
  await mkdir(path.dirname(npmCli), { recursive: true });
  await writeFile(npmCli, "// fixture");
  assert.equal(await findNpmCli(path.join(root, "node.exe"), []), npmCli);
  assert.equal(await findNpmCli(path.join(root, "other", "node.exe"), [root]), npmCli);
  assert.equal(await findNpmCli(path.join(root, "absent", "node.exe"), []), undefined);
});

test("preflight reports all missing prerequisites and rejects the non-MSVC Rust toolchain", () => {
  const good = { nodeVersion: "24.0.0", npm: true, cargo: true, rustHost: "x86_64-pc-windows-msvc", visualStudio: true, windowsSdk: true, webView2: true };
  assert.deepEqual(missingRequirements(good), []);
  const missing = missingRequirements({ ...good, nodeVersion: "20.0.0", npm: false, cargo: false, rustHost: "x86_64-pc-windows-gnu", visualStudio: false, windowsSdk: false, webView2: false });
  assert.equal(missing.length, 7);
  for (const keyword of ["Node.js", "npm", "Cargo", "MSVC", "C++", "SDK", "WebView2"]) {
    assert.ok(missing.some((message) => message.includes(keyword)), `Missing ${keyword} guidance`);
  }
});

test("malformed listener ownership data fails closed", () => {
  assert.deepEqual(parseListenerPids("[1234, 1234, 5678]"), [1234, 5678]);
  assert.deepEqual(parseListenerPids("[]"), []);
  for (const malformed of ["null", "1234", "[0]", "[-3]", '["1234"]', "[null]", "bad json"]) {
    assert.throws(() => parseListenerPids(malformed), /ownership/i);
  }
});

test("WebView2 detection requires a valid version greater than zero", () => {
  assert.equal(webView2Installed([null, "", "0.0.0.0", "unknown", "-1.0.0.0"]), false);
  assert.equal(webView2Installed(["0.0.0.0", "130.0.2849.80"]), true);
  assert.equal(webView2Installed([]), false);
});
