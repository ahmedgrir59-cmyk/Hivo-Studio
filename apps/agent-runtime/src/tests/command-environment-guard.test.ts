import assert from "node:assert/strict";
import test from "node:test";
import { generatedCommandProblem } from "../tools/GeneratedOutputGuard.js";

const rejectedWindowsCommands = [
  ["cd streaming_interface", /fresh shell|does not persist|standalone/i],
  ["cd streaming_interface; npm test", /fresh shell|does not persist|standalone/i],
  ["mkdir -p streaming_interface", /windows|cmd|posix/i],
  ["touch index.html", /windows|cmd|posix/i],
  ["export PORT=8501", /windows|cmd|posix/i],
  ["if [ -f app.py ]; then python app.py; fi", /windows|cmd|posix/i],
] as const;

for (const [command, reason] of rejectedWindowsCommands) {
  test(`Windows CMD rejects incompatible command before Rust: ${command}`, () => {
    const problem = generatedCommandProblem(command, "win32");
    assert.match(problem ?? "", reason);
  });
}

test("standalone cd cannot change the working directory of the next Rust command", () => {
  assert.match(generatedCommandProblem("cd nested", "linux") ?? "", /fresh shell|does not persist|standalone/i);
});

test("a correctly chained shell command can use cd within one process", () => {
  assert.equal(generatedCommandProblem("cd nested && npm test", "win32"), undefined);
});

test("portable native commands and patch-friendly file operations remain available", () => {
  for (const command of ["dir", "mkdir streaming_interface", "python -m streamlit run app.py", "npm test", "git status"]) {
    assert.equal(generatedCommandProblem(command, "win32"), undefined, command);
  }
});

test("POSIX commands remain available under a POSIX shell", () => {
  for (const command of ["mkdir -p streaming_interface", "touch index.html", "cd nested; npm test", "if [ -f app.py ]; then python app.py; fi"]) {
    assert.equal(generatedCommandProblem(command, "linux"), undefined, command);
  }
});
