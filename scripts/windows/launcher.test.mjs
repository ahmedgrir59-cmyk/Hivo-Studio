import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import test from "node:test";
import {
  acquireLauncherPort,
  assertRuntimePortFree,
  buildSteps,
  getLayout,
  nodeVersionSupported,
  OwnedChildren,
  SetupBuild,
  projectRootFromUrl,
  runtimeSpec,
  validateRuntimeHealth,
  writeBuildReceipt,
  verifyBuildReceipt
} from "./launcher-core.mjs";

async function fixture(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), "Hivo & العربية ! "));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
}

test("project paths decode spaces, ampersands, percent signs, and Unicode", async (t) => {
  const root = await fixture(t);
  const url = pathToFileURL(path.join(root, "scripts", "windows", "start.mjs"));
  assert.equal(projectRootFromUrl(url.href), root);
});

test("release planning pins outputs to this project and rejects arbitrary target paths", async (t) => {
  const root = await fixture(t);
  const layout = getLayout(root, "x86_64-pc-windows-msvc");
  assert.equal(layout.desktopExe, path.join(root, "apps", "desktop", "src-tauri", "target", "x86_64-pc-windows-msvc", "release", "hivo-desktop.exe"));
  assert.throws(() => getLayout(root, "../../other-app.exe"), /target/i);
  const steps = buildSteps(root, process.execPath, path.join(root, "npm space &", "npm-cli.js"), "x86_64-pc-windows-msvc", {});
  assert.equal(steps[0].command, process.execPath);
  assert.deepEqual(steps[0].args, [path.join(root, "npm space &", "npm-cli.js"), "ci"]);
  assert.equal(steps.length, 6);
  assert.deepEqual(steps.slice(1, 4).map((step) => step.args.at(-1)), [
    path.join(root, "packages", "protocol", "tsconfig.json"),
    path.join(root, "apps", "agent-runtime", "tsconfig.json"),
    path.join(root, "apps", "desktop", "tsconfig.json")
  ]);
  assert.equal(steps[4].env.VITE_AGENT_RUNTIME_URL, "http://127.0.0.1:4317");
  assert.equal(steps[5].cwd, path.join(root, "apps", "desktop"));
  assert.equal(steps[5].env.CARGO_TARGET_DIR, path.join(root, "apps", "desktop", "src-tauri", "target"));
  assert.ok(steps[5].args.includes("--no-bundle"));
  // no --locked: Cargo.lock must be able to update when dependencies change
  assert.ok(!steps[5].args.includes("--locked"));
  const override = JSON.parse(steps[5].args[steps[5].args.indexOf("--config") + 1]);
  assert.equal(override.build.beforeBuildCommand, null);
});

test("runtime launches from its existing workspace so stored sessions keep the same location", async (t) => {
  const root = await fixture(t);
  const plan = runtimeSpec(root, process.execPath, {
    HIVO_AGENT_STORAGE: "custom sessions & state",
    ORCHCODE_AGENT_STORAGE: "legacy sessions",
    HIVO_AGENT_PORT: "9999",
    ORCHCODE_AGENT_HOST: "0.0.0.0",
    OPENAI_API_KEY: "fixture-only"
  });
  assert.equal(plan.cwd, path.join(root, "apps", "agent-runtime"));
  assert.deepEqual(plan.args, [path.join(root, "apps", "agent-runtime", "dist", "index.js")]);
  assert.equal(plan.env.HIVO_AGENT_HOST, "127.0.0.1");
  assert.equal(plan.env.HIVO_AGENT_PORT, "4317");
  assert.equal(plan.env.HIVO_AGENT_STORAGE, "custom sessions & state");
  assert.equal(plan.env.ORCHCODE_AGENT_STORAGE, "legacy sessions");
  assert.equal(plan.env.OPENAI_API_KEY, "fixture-only");
});

test("Node preflight rejects versions without unflagged built-in SQLite", () => {
  for (const version of ["v20.19.0", "22.12.0", "23.3.0", "unknown"]) assert.equal(nodeVersionSupported(version), false);
  for (const version of ["22.13.0", "23.4.0", "v24.0.0", "24.22.3"]) assert.equal(nodeVersionSupported(version), true);
});

test("health readiness requires the owned child's PID, current start time, and listener ownership", () => {
  const health = { status: "ok", pid: 1234, startedAt: "2026-01-02T12:00:01.000Z" };
  const startedAt = Date.parse("2026-01-02T12:00:00.000Z");
  assert.equal(validateRuntimeHealth(health, 1234, [1234], startedAt), true);
  assert.equal(validateRuntimeHealth({ ...health, pid: 9876 }, 1234, [1234], startedAt), false);
  assert.equal(validateRuntimeHealth(health, 1234, [9876], startedAt), false);
  assert.equal(validateRuntimeHealth(health, 1234, [1234, 9876], startedAt), false);
  assert.equal(validateRuntimeHealth({ ...health, startedAt: "2025-01-01" }, 1234, [1234], startedAt), false);
  assert.equal(validateRuntimeHealth({ ...health, status: "error" }, 1234, [1234], startedAt), false);
});

test("duplicate launcher and occupied runtime ports are refused without closing their owner", async (t) => {
  const lock = await acquireLauncherPort(0);
  t.after(() => new Promise((resolve) => lock.close(resolve)));
  const port = lock.address().port;
  await assert.rejects(acquireLauncherPort(port), /already|occupied/i);
  await assert.rejects(assertRuntimePortFree(port), /occupied/i);
  const connection = net.connect({ port, host: "127.0.0.1" });
  await once(connection, "connect");
  connection.destroy();
  assert.equal(lock.listening, true);
});

test("child execution preserves metacharacters as literal arguments without a command shell", async (t) => {
  const root = await fixture(t);
  const filename = path.join(root, "print & echo.mjs");
  await writeFile(filename, "process.stdout.write(JSON.stringify(process.argv.slice(2)))");
  const group = new OwnedChildren();
  const running = group.start({ command: process.execPath, args: [filename, "spaces & العربية ! %PATH%", "a;echo bad"], cwd: root, env: process.env });
  let output = "";
  running.child.stdout.on("data", (data) => { output += data; });
  assert.deepEqual(await running.done, { code: 0, signal: null });
  assert.deepEqual(JSON.parse(output), ["spaces & العربية ! %PATH%", "a;echo bad"]);
});

test("shutdown stops its own child while an unrelated process survives", async (t) => {
  const unrelated = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore" });
  await once(unrelated, "spawn");
  t.after(() => unrelated.kill());
  const group = new OwnedChildren();
  const owned = group.start({ command: process.execPath, args: ["-e", "setInterval(() => {}, 1000)"], cwd: process.cwd(), env: process.env });
  await once(owned.child, "spawn");
  await group.stop();
  assert.notEqual((await owned.done).signal, null);
  assert.doesNotThrow(() => process.kill(unrelated.pid, 0));
  await group.stop();
  assert.doesNotThrow(() => process.kill(unrelated.pid, 0));
});

test("cleanup finishes after direct exit even when a live descendant inherits its output pipes", { timeout: 5000 }, async (t) => {
  const root = await fixture(t);
  const descendantFile = path.join(root, "descendant.mjs");
  const wrapperFile = path.join(root, "wrapper.mjs");
  await writeFile(descendantFile, `
    import net from "node:net";
    const server = net.createServer(socket => {
      socket.once("data", data => {
        if (data.toString() === "stop-fixture") {
          socket.end("stopped");
          server.close(() => process.exit(0));
        } else socket.end("alive");
      });
    });
    server.listen(0, "127.0.0.1", () => process.stdout.write(JSON.stringify({ port: server.address().port }) + "\\n"));
    setTimeout(() => process.exit(1), 10000).unref();
  `);
  await writeFile(wrapperFile, `
    import { spawn } from "node:child_process";
    const descendant = spawn(process.execPath, [process.argv[2]], { stdio: ["ignore", "inherit", "inherit"] });
    descendant.unref();
    descendant.once("spawn", () => process.exit(0));
  `);
  const group = new OwnedChildren();
  const owned = group.start({ command: process.execPath, args: [wrapperFile, descendantFile], cwd: root, env: process.env });
  const exited = once(owned.child, "exit");
  let port;
  async function contactFixture(message) {
    const socket = net.connect({ host: "127.0.0.1", port });
    let reply = "";
    socket.on("data", data => { reply += data; });
    await once(socket, "connect");
    socket.end(message);
    await once(socket, "close");
    return reply;
  }
  t.after(async () => {
    // The private fixture endpoint terminates only the descendant created here.
    if (port) await contactFixture("stop-fixture");
    await group.stop();
  });
  const ready = new Promise((resolve) => {
    let output = "";
    owned.child.stdout.on("data", (chunk) => {
      output += chunk;
      if (output.includes("\n")) resolve(JSON.parse(output.slice(0, output.indexOf("\n"))));
    });
  });
  ({ port } = await ready);
  await exited;
  assert.equal(await contactFixture("ping"), "alive");
  let timer;
  const stoppedPromptly = await Promise.race([
    group.stop().then(() => true),
    new Promise(resolve => { timer = setTimeout(() => resolve(false), 750); })
  ]);
  clearTimeout(timer);
  assert.equal(stoppedPromptly, true, "Cleanup waited on a descendant-owned stdout/stderr handle after the direct child exited");
  assert.deepEqual(await owned.done, { code: 0, signal: null });
  assert.equal(await contactFixture("ping"), "alive", "Cleanup must not stop or take ownership of the descendant");
});

test("setup cancellation lets the active step finish and prevents later steps and a completion receipt", { timeout: 5000 }, async (t) => {
  const root = await fixture(t);
  const stepFile = path.join(root, "build-step.mjs");
  const finishRequest = path.join(root, "finish-request");
  const finished = path.join(root, "finished");
  const nextStep = path.join(root, "next-step");
  const receipt = path.join(root, "build.json");
  await writeFile(stepFile, `
    import { existsSync, writeFileSync } from "node:fs";
    process.stdout.write("step-ready\\n");
    const timer = setInterval(() => {
      if (!existsSync(process.argv[2])) return;
      writeFileSync(process.argv[3], "completed naturally");
      clearInterval(timer);
    }, 20);
  `);
  const group = new OwnedChildren();
  t.after(() => group.stop());
  let markReady;
  const ready = new Promise(resolve => { markReady = resolve; });
  const messages = [];
  const build = new SetupBuild(group, message => messages.push(message), chunk => {
    if (chunk.toString().includes("step-ready")) markReady();
  });
  const execution = build.run([
    { label: "First step", command: process.execPath, args: [stepFile, finishRequest, finished], cwd: root, env: process.env },
    { label: "Second step", command: process.execPath, args: ["-e", 'require("node:fs").writeFileSync(process.argv[1], "ran")', nextStep], cwd: root, env: process.env }
  ]).then(() => writeFile(receipt, "completed"));
  const rejected = assert.rejects(execution, /cancelled/i);
  await ready;
  build.cancel();
  await writeFile(finishRequest, "finish");
  await rejected;
  assert.equal(await readFile(finished, "utf8"), "completed naturally");
  await assert.rejects(readFile(nextStep), { code: "ENOENT" });
  await assert.rejects(readFile(receipt), { code: "ENOENT" });
  assert.ok(messages.some(message => /finishing the current build step/i.test(message)));
});

test("an incomplete or changed build is not launched as a completed release", async (t) => {
  const root = await fixture(t);
  const layout = getLayout(root, "x86_64-pc-windows-msvc");
  await assert.rejects(verifyBuildReceipt(root), /Setup-Hivo/);
  for (const [filename, content] of [
    [layout.desktopExe, "fixture-native"],
    [layout.runtimeEntry, "fixture-runtime"],
    [path.join(layout.runtimeDist, "helper.js"), "fixture-helper"],
    [path.join(layout.protocolDist, "index.js"), "fixture-protocol"],
    [path.join(root, "package-lock.json"), "fixture-lock"]
  ]) {
    await mkdir(path.dirname(filename), { recursive: true });
    await writeFile(filename, content);
  }
  await writeBuildReceipt(root, "x86_64-pc-windows-msvc");
  assert.equal((await verifyBuildReceipt(root)).desktopExe, layout.desktopExe);
  await writeFile(path.join(layout.runtimeDist, "helper.js"), "mixed-build");
  await assert.rejects(verifyBuildReceipt(root), /changed|Setup-Hivo/i);
  const receipt = JSON.parse(await readFile(layout.receipt, "utf8"));
  receipt.target = "../../other-app.exe";
  await writeFile(layout.receipt, JSON.stringify(receipt));
  await assert.rejects(verifyBuildReceipt(root), /target|Setup-Hivo/i);
});
