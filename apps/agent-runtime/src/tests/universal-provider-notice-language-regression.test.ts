import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import type { ProjectMap } from "@hivo/protocol";
import type { LlmProvider } from "../llm/LlmProvider.js";
import { buildLargeProjectExplainReport } from "../runtime/LargeProjectContextBuilder.js";
import { answerUniversalProjectQuestion } from "../runtime/UniversalProjectQuestionEngine.js";
import { ToolRegistry } from "../tools/ToolRegistry.js";

class UnavailableProvider implements LlmProvider {
  async generateStructured(): Promise<never> { throw new Error("provider unavailable"); }
  async generateText(): Promise<never> { throw new Error("provider unavailable"); }
}

for (const { prompt, language, expected } of [
  { prompt: "اشرح المشروع ده من الكود", language: "arabic", expected: /تعذر|فشل/ },
  { prompt: "Explain this project", language: "english", expected: /provider failed/i }
] as const) {
  test(`${language} question gets localized provider-failure notice, not fabricated project facts`, async () => {
    const workspace = await mkdtemp(path.join(os.tmpdir(), "hivo-provider-language-"));
    try {
      await mkdir(path.join(workspace, "src"), { recursive: true });
      await writeFile(path.join(workspace, "src", "app.ts"), "export function start() { return 'ok'; }\n", "utf8");
      const projectMap: ProjectMap = {
        stack: ["TypeScript"], packageManagers: ["npm"], testCommands: [],
        entryPoints: ["src/app.ts"], importantFiles: ["src/app.ts"]
      };
      const result = await answerUniversalProjectQuestion({
        provider: new UnavailableProvider(),
        tools: new ToolRegistry(workspace),
        userPrompt: prompt,
        explainReport: buildLargeProjectExplainReport({ workspacePath: workspace, message: prompt, projectMap })
      });
      assert.equal(result.answerStrategy.strategy, "provider_failed_notice");
      assert.equal(result.answerStrategy.finalAnswerSource, "local_notice");
      assert.match(result.answerMarkdown, expected);
      assert.doesNotMatch(result.answerMarkdown, /The code implements|المشروع يطبق خوارزمية/);
    } finally {
      await rm(workspace, { recursive: true, force: true });
    }
  });
}
