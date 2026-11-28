import { closeSync, mkdirSync, openSync, writeSync } from "node:fs";
import path from "node:path";
import { getLayout } from "./launcher-core.mjs";

export function openLog(root, name) {
  const { logsDir } = getLayout(root);
  mkdirSync(logsDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const filename = path.join(logsDir, `${name}-${stamp}-${process.pid}.log`);
  const fd = openSync(filename, "a");
  let writeFailed = false;
  return {
    filename,
    write(data) {
      try { writeSync(fd, data); }
      catch (error) {
        if (!writeFailed) process.stderr.write(`Could not continue writing the log: ${error.message}\n`);
        writeFailed = true;
      }
    },
    close() { closeSync(fd); }
  };
}
