import { rm } from "node:fs/promises";
import {
  acquireLauncherPort, assertRuntimePortFree, buildSteps, getLayout,
  nodeVersionSupported, OwnedChildren, projectRootFromUrl, SetupBuild, writeBuildReceipt
} from "./launcher-core.mjs";
import { openLog } from "./logging.mjs";
import { inspectPrerequisites } from "./windows-system.mjs";

const root = projectRootFromUrl(import.meta.url);
const children = new OwnedChildren();
let lock;
let log;
const say = (message) => { process.stdout.write(`${message}\n`); log?.write(`${message}\n`); };
const build = new SetupBuild(children, say, (chunk) => { log?.write(chunk); process.stdout.write(chunk); });
const cancel = () => build.cancel();

try {
  if (process.platform !== "win32") throw new Error("Setup-Hivo.cmd is for Windows. No installation or native build was attempted.");
  if (!nodeVersionSupported(process.version)) throw new Error("Install Node.js 24 with npm, then reopen Setup-Hivo.cmd. Hivo needs Node.js 22.13 or newer for SQLite.");
  try { await import("node:sqlite"); }
  catch { throw new Error("This Node.js installation does not provide built-in SQLite. Install Node.js 24 with npm, then retry."); }
  lock = await acquireLauncherPort();
  await assertRuntimePortFree();
  log = openLog(root, "setup");
  process.on("SIGINT", cancel);
  process.on("SIGTERM", cancel);
  say("Hivo Windows setup");
  say(`Project: ${root}`);
  say(`Setup log: ${log.filename}`);
  say("Checking installed build requirements. No administrator access or system setting changes are requested.");
  const requirements = await inspectPrerequisites();
  build.assertNotCancelled();
  if (requirements.missing.length) throw new Error(`Setup needs the following installed requirements:\n\n${requirements.missing.map((item) => `- ${item}`).join("\n\n")}\n\nInstall the missing items using their official installers, then double-click Setup-Hivo.cmd again.`);
  say("Requirements found. Installing dependencies from package-lock.json and building this project's Windows release.");
  say("The first build downloads npm/Cargo dependencies and can take several minutes. Keep this window open until it finishes.");
  say("To request cancellation, press Ctrl+C and keep this window open until the active build step returns.");
  // Once any build work begins, an older receipt cannot attest to a complete build.
  await rm(getLayout(root).receipt, { force: true });
  await build.run(buildSteps(root, process.execPath, requirements.npmCli, requirements.rustHost));
  build.assertNotCancelled();
  await writeBuildReceipt(root, requirements.rustHost);
  if (build.cancelled) {
    await rm(getLayout(root).receipt, { force: true });
    build.assertNotCancelled();
  }
  say("\nSetup completed. Double-click Start-Hivo.cmd to open Hivo.");
  say("Run Setup-Hivo.cmd again after source or dependency changes. Your sessions and provider settings are kept.");
} catch (error) {
  process.stderr.write(`\n${error.message}\n`);
  log?.write(`\nERROR: ${error.message}\n`);
  process.exitCode = build.cancelled ? 130 : 1;
} finally {
  await children.stop();
  if (lock) await new Promise((resolve) => lock.close(resolve));
  process.off("SIGINT", cancel);
  process.off("SIGTERM", cancel);
  log?.close();
}
