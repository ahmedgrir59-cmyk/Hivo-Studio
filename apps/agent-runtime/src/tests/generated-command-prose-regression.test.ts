import assert from "node:assert/strict";
import test from "node:test";
import { generatedCommandProblem } from "../tools/GeneratedOutputGuard.js";

const proseExamples = [
  "If Tkinter is not installed, run `pip install tk` to install it.",
  "If the package is missing, execute `python -m pip install package`.",
  "Before running the app, install the dependencies with `pip install -r requirements.txt`.",
  "To install dependencies, run `npm install`.",
  "Please run npm test to check the code.",
  "Make sure Python is installed, then run `python app.py`."
];
for (const text of proseExamples) {
  test(`rejects procedural prose command: ${text}`, () => {
    assert.ok(generatedCommandProblem(text));
  });
}

const shellExamples = [
  "pip install streamlit", "python -m tkinter", "python app.py", "npm run build",
  "if exist app.py python app.py", "if [ -f app.py ]; then python app.py; fi",
  "if ($true) { Write-Output ok }", "git status && npm test"
];
for (const text of shellExamples) {
  test(`preserves real shell invocation: ${text}`, () => {
    assert.equal(generatedCommandProblem(text), undefined);
  });
}
