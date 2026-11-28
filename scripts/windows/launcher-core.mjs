import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, rename, writeFile } from "node:fs/promises";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const RUNTIME_PORT = 4317;
export const LAUNCHER_PORT = 4318;
const WINDOWS_TARGETS = new Set(["x86_64-pc-windows-msvc", "aarch64-pc-windows-msvc", "i686-pc-windows-msvc"]);

export function projectRootFromUrl(url) {
  return path.resolve(path.dirname(fileURLToPath(url)), "../..");
}

export function nodeVersionSupported(version) {
  const match = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(version);
  return Boolean(match && (+match[1] >= 24 || (+match[1] === 23 && +match[2] >= 4) || (+match[1] === 22 && +match[2] >= 13)));
}

export function getLayout(root, target = "x86_64-pc-windows-msvc") {
  if (!WINDOWS_TARGETS.has(target)) throw new Error("Unsupported Windows MSVC target. Run Setup-Hivo.cmd with a Windows MSVC Rust toolchain.");
  const desktopDir = path.join(root, "apps", "desktop");
  const targetDir = path.join(desktopDir, "src-tauri", "target");
  const stateDir = path.join(targetDir, "hivo-launcher");
  return {
    desktopDir, targetDir, stateDir,
    logsDir: path.join(stateDir, "logs"),
    receipt: path.join(stateDir, "build.json"),
    desktopExe: path.join(targetDir, target, "release", "hivo-desktop.exe"),
    runtimeDir: path.join(root, "apps", "agent-runtime"),
    runtimeDist: path.join(root, "apps", "agent-runtime", "dist"),
    runtimeEntry: path.join(root, "apps", "agent-runtime", "dist", "index.js"),
    protocolDist: path.join(root, "packages", "protocol", "dist")
  };
}

export function buildSteps(root, nodeExe, npmCli, target, env = process.env) {
  const layout = getLayout(root, target);
  const buildEnv = { ...env, CARGO_TARGET_DIR: layout.targetDir, VITE_AGENT_RUNTIME_URL: `http://127.0.0.1:${RUNTIME_PORT}` };
  const tsc = path.join(root, "node_modules", "typescript", "bin", "tsc");
  const step = (label, args, cwd = root) => ({ label, command: nodeExe, args, cwd, env: buildEnv });
  return [
    step("Install locked JavaScript dependencies", [npmCli, "ci"]),
    step("Build shared protocol", [tsc, "-p", path.join(root, "packages", "protocol", "tsconfig.json")]),
    step("Build agent runtime", [tsc, "-p", path.join(layout.runtimeDir, "tsconfig.json")]),
    step("Typecheck desktop", [tsc, "-p", path.join(layout.desktopDir, "tsconfig.json")]),
    step("Build desktop frontend", [path.join(root, "node_modules", "vite", "bin", "vite.js"), "build"], layout.desktopDir),
    step("Build native Windows release", [
      path.join(root, "node_modules", "@tauri-apps", "cli", "tauri.js"),
      "build", "--no-bundle", "--ci", "--target", target,
      "--config", JSON.stringify({ build: { beforeBuildCommand: null } }), "--", "--locked"
    ], layout.desktopDir)
  ];
}

export function runtimeSpec(root, nodeExe, env = process.env) {
  const layout = getLayout(root);
  return {
    command: nodeExe, args: [layout.runtimeEntry], cwd: layout.runtimeDir,
    // Keep storage/provider settings and the old npm-workspace working directory.
    // Only the bind address is pinned to the URL embedded in this desktop build.
    env: { ...env, HIVO_AGENT_HOST: "127.0.0.1", HIVO_AGENT_PORT: String(RUNTIME_PORT) }
  };
}

export function validateRuntimeHealth(health, childPid, listenerPids, launchedAt) {
  const startedAt = Date.parse(health?.startedAt);
  return health?.status === "ok" && health.pid === childPid && Number.isInteger(childPid)
    && Number.isFinite(startedAt) && startedAt >= launchedAt - 1000
    && listenerPids.length > 0 && listenerPids.every((pid) => pid === childPid);
}

function reservePort(port, purpose) {
  return new Promise((resolve, reject) => {
    const server = net.createServer((socket) => socket.destroy());
    server.once("error", (error) => {
      reject(new Error(`Port ${port} is occupied or unavailable (${error.code}). ${purpose} Nothing was stopped.`));
    });
    server.listen({ port, host: "127.0.0.1", exclusive: true }, () => resolve(server));
  });
}

export function acquireLauncherPort(port = LAUNCHER_PORT) {
  return reservePort(port, "Hivo may already be running or another setup is active. Close that launcher normally, then retry.");
}

export async function assertRuntimePortFree(port = RUNTIME_PORT) {
  const server = await reservePort(port, "Close the existing runtime or the application using this port, then retry.");
  await new Promise((resolve) => server.close(resolve));
}

// No image-name, persisted-PID, process-tree, or port-owner termination is used.
// Only live ChildProcess objects created by this instance can be stopped.
export class OwnedChildren {
  #children = new Set();

  start(spec, onOutput) {
    const child = spawn(spec.command, spec.args, {
      cwd: spec.cwd, env: spec.env, shell: false, windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"]
    });
    const record = { child, exited: false, done: undefined };
    record.done = new Promise((resolve, reject) => {
      child.once("error", (error) => { record.exited = true; this.#children.delete(record); reject(error); });
      // Process completion is the direct child's exit. Descendants may inherit
      // its output pipes, so waiting for close would give them control over our
      // lifecycle even though this launcher does not own those processes.
      child.once("exit", (code, signal) => { record.exited = true; resolve({ code, signal }); });
      child.once("close", () => { this.#children.delete(record); });
    });
    // A spawn failure can arrive while another readiness operation is pending.
    // Consumers still await the original promise and receive its error.
    record.done.catch(() => {});
    if (onOutput) {
      child.stdout.on("data", onOutput);
      child.stderr.on("data", onOutput);
    }
    this.#children.add(record);
    return record;
  }

  async stop() {
    const records = [...this.#children];
    const killLive = (signal) => {
      for (const record of records) {
        if (!record.exited) {
          try { record.child.kill(signal); } catch { /* It may have exited between events. */ }
        }
      }
    };
    killLive("SIGTERM");
    const forceTimer = setTimeout(() => killLive("SIGKILL"), 3000);
    try {
      await Promise.all(records.map(async (record) => {
        await record.done.catch(() => {});
        // Close only the pipe readers we created, after the direct child exits.
        // An inherited writer must not keep cleanup pending or be killed for it.
        record.child.stdout?.destroy();
        record.child.stderr?.destroy();
        this.#children.delete(record);
      }));
    }
    finally { clearTimeout(forceTimer); }
  }
}

export class SetupBuild {
  cancelled = false;
  #children;
  #say;
  #onOutput;

  constructor(children, say, onOutput) {
    this.#children = children;
    this.#say = say;
    this.#onOutput = onOutput;
  }

  cancel() {
    if (this.cancelled) return;
    this.cancelled = true;
    this.#say("Cancellation requested; finishing the current build step before stopping.");
  }

  assertNotCancelled() {
    if (this.cancelled) throw new Error("Setup cancelled.");
  }

  async run(steps) {
    for (const step of steps) {
      this.assertNotCancelled();
      this.#say(`\n${step.label}...`);
      const result = await this.#children.start(step, this.#onOutput).done;
      // Never kill an npm/Tauri wrapper while its Cargo/compiler descendants may
      // still be writing build output. Cancellation is honored between steps.
      this.assertNotCancelled();
      if (result.code !== 0) throw new Error(`${step.label} failed (${result.signal ?? `exit ${result.code}`}). Review the setup log above, fix the reported problem, and run Setup-Hivo.cmd again.`);
    }
  }
}

async function fileHash(filename) {
  return createHash("sha256").update(await readFile(filename)).digest("hex");
}

async function treeHash(directory) {
  const digest = createHash("sha256");
  async function walk(relative = "") {
    const entries = await readdir(path.join(directory, relative), { withFileTypes: true });
    entries.sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
    for (const entry of entries) {
      const name = path.join(relative, entry.name);
      if (entry.isDirectory()) await walk(name);
      else if (entry.isFile()) digest.update(JSON.stringify([name.split(path.sep).join("/"), await fileHash(path.join(directory, name))]));
      else throw new Error(`Unexpected link in built output: ${name}. Run Setup-Hivo.cmd again.`);
    }
  }
  await walk();
  return digest.digest("hex");
}

async function buildHashes(root, layout) {
  // Check the entry points as well as complete runtime/protocol trees. A partial
  // development rebuild must not silently be mixed with a previous release.
  await readFile(layout.runtimeEntry);
  await readFile(path.join(layout.protocolDist, "index.js"));
  return {
    desktop: await fileHash(layout.desktopExe),
    runtime: await treeHash(layout.runtimeDist),
    protocol: await treeHash(layout.protocolDist),
    dependencies: await fileHash(path.join(root, "package-lock.json"))
  };
}

export async function writeBuildReceipt(root, target) {
  const layout = getLayout(root, target);
  const receipt = { schema: 1, target, builtAt: new Date().toISOString(), hashes: await buildHashes(root, layout) };
  await mkdir(layout.stateDir, { recursive: true });
  const temporary = `${layout.receipt}.${process.pid}.tmp`;
  await writeFile(temporary, `${JSON.stringify(receipt, null, 2)}\n`);
  await rename(temporary, layout.receipt);
}

export async function verifyBuildReceipt(root) {
  try {
    const receipt = JSON.parse(await readFile(getLayout(root).receipt, "utf8"));
    if (receipt.schema !== 1 || !Number.isFinite(Date.parse(receipt.builtAt))) throw new Error("Invalid build receipt");
    const layout = getLayout(root, receipt.target);
    const current = await buildHashes(root, layout);
    if (Object.entries(current).some(([key, value]) => receipt.hashes?.[key] !== value)) throw new Error("Built files or dependency lock changed");
    return layout;
  } catch (error) {
    throw new Error(`No complete matching Windows release is ready. Double-click Setup-Hivo.cmd first. ${error.message}`);
  }
}
