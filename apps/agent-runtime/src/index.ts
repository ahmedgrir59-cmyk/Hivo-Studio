import path from "node:path";
import os from "node:os";
import { loadConfig } from "./config.js";
import { memoryCache } from "./memory/MemoryCache.js";
import { buildServer } from "./server.js";

const config = loadConfig();
// The release runtime and native snapshot reader use the same Windows user-local registry.
config.chatLockFile = path.join(process.platform === "win32" ? (process.env.LOCALAPPDATA || os.tmpdir()) : (process.env.XDG_DATA_HOME || path.join(os.homedir(), ".local", "share")), "HivoStudio", "chat-lock-v1.json");
await memoryCache.deletePrefix("hivo:verified-answer:v1:");
const { app } = await buildServer(config);

await app.listen({ host: config.host, port: config.port });
console.log(`Hivo agent runtime listening on http://${config.host}:${config.port} (${config.defaultMode} mode)`);
