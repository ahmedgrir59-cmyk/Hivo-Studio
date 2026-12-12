import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const tsconfig = fileURLToPath(new URL("../tsconfig.json", import.meta.url));
const child = spawn(process.execPath, [
  "--import", "tsx", "--test",
  "apps/desktop/scripts/studio-state.test.ts",
  "apps/desktop/scripts/studio-activity.test.mjs",
  "apps/desktop/scripts/chat-layout-contract.test.mjs",
  "apps/desktop/scripts/chat-appearance.test.mjs",
  "apps/desktop/scripts/chat-privacy.test.mjs",
  "apps/desktop/scripts/chat-attachments.test.mjs",
  "apps/desktop/scripts/session-titles.test.mjs",
  "apps/desktop/scripts/sidebar-management.test.mjs",
  "apps/desktop/scripts/submission-recovery.test.mjs",
  "apps/desktop/scripts/terminalOrchestrator.test.ts",
  "apps/desktop/src/app/studio/scripts/workbench-model.test.ts"
], {
  cwd: root,
  env: { ...process.env, TSX_TSCONFIG_PATH: tsconfig },
  stdio: "inherit",
  shell: false
});
child.once("error", error => { console.error(error.message); process.exitCode = 1; });
child.once("exit", (code, signal) => { process.exitCode = code ?? (signal === "SIGINT" ? 130 : 1); });
