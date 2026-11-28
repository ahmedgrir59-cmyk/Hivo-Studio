import assert from "node:assert/strict";
import test from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { generatedCommandProblem, newSourceFileProblem } from "../tools/GeneratedOutputGuard.js";
import { classifyCommandRisk } from "../tools/CommandPolicy.js";
import { PatchTools } from "../tools/PatchTools.js";

const invalid = [
  "Install Streamlit using pip: pip install streamlit",
  'Create a new HTML file and add the Streamlit framework to it: <script src="x"></script>',
  "Learn about HTML and Streamlit documentation: https://docs.streamlit.io/en/stable/",
  "```sh\nnpm test\n```", "https://example.com", "<script>foo()</script>"
];
for (const command of invalid) test(`reject command: ${command}`, () => {
  assert.ok(generatedCommandProblem(command));
  assert.equal(classifyCommandRisk(command, process.cwd()), "dangerous");
});
for (const command of ["pip install streamlit", "python -m streamlit run app.py", "npm run build", 'node -e "console.log(1)"', "git status && npm test", "custom-tool --check"]) test(`keep command: ${command}`, () => {
  assert.equal(generatedCommandProblem(command), undefined);
});
test("allow source strings containing markup, actual HTML and JSX", () => {
  assert.equal(newSourceFileProblem("app.py", 'import streamlit as st\nst.write("<script>")'), undefined);
  assert.equal(newSourceFileProblem("app.py", '"""\n<script>\n"""'), undefined);
  assert.equal(newSourceFileProblem("index.html", "<script></script>"), undefined);
  assert.equal(newSourceFileProblem("app.tsx", "<div/>"), undefined);
});
test("reject foreign markup and fenced source at the start of new files", () => {
  assert.ok(newSourceFileProblem("app.py", '# comment\n<script src="x"></script>\nimport streamlit'));
  assert.ok(newSourceFileProblem("app.js", "```js\nconst a = 1;"));
});
test("PatchTools rejects the observed bad Python diff and accepts valid source", () => {
  const workspace = mkdtempSync(path.join(os.tmpdir(), "hivo-guard-"));
  try {
    const validate = (lines: string[]) => new PatchTools(workspace).validate({
      filesChanged: [{path: "app.py", changeType: "create", explanation: "test"}],
      unifiedDiff: ["diff --git a/app.py b/app.py", "new file mode 100644", "--- /dev/null", "+++ b/app.py", `@@ -0,0 +1,${lines.length} @@`, ...lines.map(line => `+${line}`)].join("\n")
    });
    const bad = validate(['<script src="x"></script>', 'import streamlit as st']);
    assert.equal(bad.valid, false);
    assert.ok(bad.codes.includes("patch_invalid_source_content"));
    assert.equal(validate(['import streamlit as st', 'st.title("Hello")']).valid, true);
  } finally { rmSync(workspace, {recursive: true, force: true}); }
});
