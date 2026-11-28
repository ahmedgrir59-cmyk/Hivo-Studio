import { setTimeout as delay } from "node:timers/promises";
import {
  acquireLauncherPort, assertRuntimePortFree, nodeVersionSupported, OwnedChildren,
  projectRootFromUrl, RUNTIME_PORT, runtimeSpec, validateRuntimeHealth, verifyBuildReceipt
} from "./launcher-core.mjs";
import { openLog } from "./logging.mjs";
import { runtimeListenerPids } from "./windows-system.mjs";

const root = projectRootFromUrl(import.meta.url);
const children = new OwnedChildren();
let lock;
let log;
let cancelled = false;
const cancel = () => { cancelled = true; void children.stop(); };
const say = (message) => { process.stdout.write(`${message}\n`); log?.write(`${message}\n`); };

async function waitForRuntime(runtime, launchedAt) {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    if (cancelled) throw new Error("Launch cancelled.");
    if (runtime.exited) throw new Error("The Hivo runtime exited during startup. Review the launch log.");
    let health;
    try {
      const response = await fetch(`http://127.0.0.1:${RUNTIME_PORT}/health`, { signal: AbortSignal.timeout(1500), redirect: "error" });
      if (response.ok) health = await response.json();
    } catch { /* The child may still be loading its existing session data. */ }
    if (health?.pid === runtime.child.pid) {
      const owners = await runtimeListenerPids();
      if (owners.some((pid) => pid !== runtime.child.pid)) throw new Error("Port 4317 is owned by another process. Hivo will not reuse it or stop its owner.");
      if (!runtime.exited && validateRuntimeHealth(health, runtime.child.pid, owners, launchedAt)) return;
    }
    await delay(300);
  }
  throw new Error("The Hivo runtime did not become healthy within 60 seconds. Review the launch log; existing data was not reset.");
}

try {
  if (process.platform !== "win32") throw new Error("Start-Hivo.cmd is for Windows. No application was started.");
  if (!nodeVersionSupported(process.version)) throw new Error("Install Node.js 24, then reopen Start-Hivo.cmd. Hivo needs Node.js 22.13 or newer for SQLite.");
  try { await import("node:sqlite"); }
  catch { throw new Error("This Node.js installation does not provide built-in SQLite. Install Node.js 24, then retry."); }
  lock = await acquireLauncherPort();
  log = openLog(root, "launch");
  process.on("SIGINT", cancel);
  process.on("SIGTERM", cancel);
  say(`Hivo launch log: ${log.filename}`);
  const layout = await verifyBuildReceipt(root);
  await assertRuntimePortFree();
  if (cancelled) throw new Error("Launch cancelled.");
  say("Starting Hivo's built runtime...");
  const launchedAt = Date.now();
  const runtime = children.start(runtimeSpec(root, process.execPath), (chunk) => log.write(chunk));
  await Promise.race([
    waitForRuntime(runtime, launchedAt),
    runtime.done.then((result) => { throw new Error(`The runtime stopped during startup (${result.signal ?? `exit ${result.code}`}). Review the launch log.`); })
  ]);
  if (cancelled) throw new Error("Launch cancelled.");
  say("Opening Hivo Studio. Keep this launcher window open; close the Hivo app to stop this session.");
  const desktop = children.start({ command: layout.desktopExe, args: [], cwd: root, env: process.env }, (chunk) => log.write(chunk));
  const result = await Promise.race([
    desktop.done.then((value) => ({ name: "desktop", ...value })),
    runtime.done.then((value) => ({ name: "runtime", ...value }))
  ]);
  if (cancelled) say("Hivo launch cancelled.");
  else if (result.name === "runtime") throw new Error(`The Hivo runtime stopped unexpectedly (${result.signal ?? `exit ${result.code}`}). The desktop will close. Review the launch log.`);
  else if (result.code !== 0) throw new Error(`The Hivo desktop exited (${result.signal ?? `exit ${result.code}`}). Check the launch log and confirm WebView2 Runtime is installed.`);
  else say("Hivo closed. Stopping the runtime started by this launcher.");
} catch (error) {
  process.stderr.write(`\n${error.message}\n`);
  log?.write(`\nERROR: ${error.message}\n`);
  process.exitCode = cancelled ? 130 : 1;
} finally {
  await children.stop();
  if (lock) await new Promise((resolve) => lock.close(resolve));
  process.off("SIGINT", cancel);
  process.off("SIGTERM", cancel);
  log?.close();
}
