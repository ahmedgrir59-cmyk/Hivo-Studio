/**
 * TEST ONLY: interaction QA of the actual desktop React app in Chromium.
 *
 * Run from the repository root:
 *   node apps/desktop/scripts/studio-browser-qa.mjs
 *   node apps/desktop/scripts/studio-browser-qa.mjs --recheck-failures
 *
 * Vite and Chromium deliberately live in this same Node process. Some CI
 * executors isolate network namespaces between separate shell invocations.
 *
 * Optional environment configuration:
 *   HIVO_QA_PLAYWRIGHT_MODULE  installed Playwright module path / module ID
 *   HIVO_QA_CHROMIUM_PATH     existing Chromium executable (no download)
 *   HIVO_QA_EVIDENCE_DIR      screenshot and JSON report output directory
 *
 * No runtime or Ollama server is started. The saved-session fixture helper
 * rejects writes and executions; fixture verification records are synthetic.
 */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { installStudioFixtures } from "./fixtures/studio-browser-fixtures.mjs";

const require = createRequire(import.meta.url);
const desktopRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const repositoryRoot = resolve(desktopRoot, "../..");
const evidenceRoot = process.env.HIVO_QA_EVIDENCE_DIR || resolve(repositoryRoot, "../hivo-ui-evidence");
const screenshotRoot = join(evidenceRoot, "screenshots");
const playwrightModule = process.env.HIVO_QA_PLAYWRIGHT_MODULE || "playwright";
const chromiumPath = process.env.HIVO_QA_CHROMIUM_PATH;
const { chromium } = require(playwrightModule);
const APP_URL = "http://127.0.0.1:1420";
const CHROMIUM_ARGS = ["--no-sandbox", "--disable-dev-shm-usage", "--no-zygote", "--use-gl=angle", "--use-angle=swiftshader"];
const recheckFailures = process.argv.includes("--recheck-failures");
const previousReport = recheckFailures ? JSON.parse(await readFile(join(evidenceRoot, "studio-browser-qa-report.json"), "utf8")) : null;
const previousCases = new Map((previousReport?.cases ?? []).map(item => [item.name, item]));
const report = {
  schemaVersion: 1,
  generatedAt: new Date().toISOString(),
  command: `node apps/desktop/scripts/studio-browser-qa.mjs${recheckFailures ? " --recheck-failures" : ""}`,
  appRoot: desktopRoot,
  evidenceRoot,
  browser: { module: playwrightModule, executable: chromiumPath, args: CHROMIUM_ARGS },
  scope: "Actual App.tsx UI and browser interactions. Fixture states are synthetic; no provider, command execution, patch application, or backend success is claimed.",
  runtimeStarted: false,
  ollamaStarted: false,
  cases: [],
  setupErrors: []
};

async function paint(page) {
  await page.evaluate(() => new Promise(resolvePaint => requestAnimationFrame(() => requestAnimationFrame(resolvePaint))));
}

async function check(result, name, action, { alwaysRun = false } = {}) {
  const previous = !alwaysRun && previousCases.get(result.name)?.checks.find(item => item.name === name && item.status === "passed");
  if (previous) {
    result.checks.push({ ...previous, reusedFromRun: previous.reusedFromRun ?? previousReport.generatedAt });
    return true;
  }
  const started = Date.now();
  try {
    const evidence = await action();
    result.checks.push({ name, status: "passed", durationMs: Date.now() - started, ...(evidence === undefined ? {} : { evidence }) });
    console.log(`PASS ${result.name}: ${name}`);
    return true;
  } catch (error) {
    result.checks.push({ name, status: "failed", durationMs: Date.now() - started, error: error instanceof Error ? error.message : String(error) });
    console.log(`FAIL ${result.name}: ${name}: ${error instanceof Error ? error.message.split("\n")[0] : String(error)}`);
    return false;
  }
}

async function newBrowser() {
  return chromium.launch({ ...(chromiumPath ? { executablePath: chromiumPath } : {}), headless: true, args: CHROMIUM_ARGS });
}

async function visiblePanelNames(page) {
  return page.locator(".wb-view-toggle:not(.wb-view-all)[aria-pressed=true]").allTextContents();
}

async function selectPanels(page, names) {
  // Add wanted panels before removing others to honor the last-panel guard.
  for (const name of names) {
    const button = page.locator(".wb-view-controls").getByRole("button", { name, exact: true });
    if (await button.getAttribute("aria-pressed") !== "true") await button.click();
  }
  for (const name of ["Code", "Preview", "Test"].filter(value => !names.includes(value))) {
    const button = page.locator(".wb-view-controls").getByRole("button", { name, exact: true });
    if (await button.getAttribute("aria-pressed") === "true") await button.click();
  }
  await paint(page);
}

async function noHorizontalOverflow(page) {
  const dimensions = await page.evaluate(() => {
    const selectors = [".studio-shell", ".project-sidebar", ".workspace-canvas", ".studio-workbench", ".studio-resources-wrap", ".frame-bar"];
    const panels = selectors.flatMap(selector => [...document.querySelectorAll(selector)].filter(element => element.getClientRects().length).map(element => {
      const rect = element.getBoundingClientRect();
      return { selector, left: rect.left, right: rect.right, width: rect.width };
    }));
    return { viewport: innerWidth, document: document.documentElement.scrollWidth, body: document.body.scrollWidth, panels };
  });
  assert.ok(dimensions.document <= dimensions.viewport + 1, `Document width ${dimensions.document} exceeds viewport ${dimensions.viewport}`);
  assert.ok(dimensions.body <= dimensions.viewport + 1, `Body width ${dimensions.body} exceeds viewport ${dimensions.viewport}`);
  for (const panel of dimensions.panels) {
    assert.ok(panel.left >= -1 && panel.right <= dimensions.viewport + 1, `${panel.selector} extends outside viewport: ${panel.left}…${panel.right}`);
  }
  return dimensions;
}

async function opaqueSidebarPixels(page, screenshot) {
  const target = await page.locator(".project-sidebar").evaluate(element => {
    const rect = element.getBoundingClientRect();
    const color = getComputedStyle(element).backgroundColor.match(/\d+/g).slice(0, 3).map(Number);
    return { expected: color, points: [0.08, 0.2, 0.4, 0.6, 0.8, 0.92].map(fraction => ({ x: Math.round(rect.left + 9), y: Math.round(rect.top + rect.height * fraction) })) };
  });
  const samples = await page.evaluate(async ({ png, target }) => {
    const image = new Image();
    image.src = `data:image/png;base64,${png}`;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.width; canvas.height = image.height;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    context.drawImage(image, 0, 0);
    return target.points.map(point => ({ ...point, rgb: [...context.getImageData(point.x, point.y, 1, 1).data].slice(0, 3) }));
  }, { png: screenshot.toString("base64"), target });
  for (const sample of samples) {
    assert.ok(sample.rgb.every((value, index) => Math.abs(value - target.expected[index]) <= 2), `Sidebar paint at ${sample.x},${sample.y} is ${sample.rgb}; expected opaque ${target.expected}`);
  }
  return { expectedRgb: target.expected, samples, tolerance: 2 };
}

async function projectHeaderBounds(page) {
  const geometry = await page.locator(".project-sidebar").evaluate(sidebar => {
    const box = element => {
      const rect = element.getBoundingClientRect();
      return { x: rect.x, y: rect.y, width: rect.width, height: rect.height, right: rect.right, bottom: rect.bottom, centerY: rect.y + rect.height / 2 };
    };
    return {
      sidebar: box(sidebar),
      headers: [...sidebar.querySelectorAll(".project-group-header")].map(header => ({
        box: box(header),
        children: [...header.children].map(child => ({ className: child.getAttribute("class"), ...box(child) })),
        actions: [...header.querySelectorAll(".project-group-actions button")].map(button => ({ label: button.getAttribute("aria-label") || button.title, ...box(button) }))
      }))
    };
  });
  assert.equal(geometry.sidebar.width, 272);
  assert.ok(geometry.headers.length > 0, "Fixture project headers were absent");
  for (const header of geometry.headers) {
    for (const child of [...header.children, ...header.actions]) {
      assert.ok(child.width > 0 && child.height > 0, `Project header child ${child.className || child.label} has no visible bounds`);
      assert.ok(Math.abs(child.centerY - header.box.centerY) <= 1, `Project header child ${child.className || child.label} wrapped to another row`);
      assert.ok(child.x >= header.box.x - 1 && child.right <= header.box.right + 1, `Project header child ${child.className || child.label} exceeds header bounds`);
    }
  }
  return geometry;
}

async function verifyViewportSizes(page, result) {
  const previous = previousCases.get(result.name);
  if (previous && ["No global horizontal overflow at 1600×1000", "No global horizontal overflow at 1280×800"].every(name => previous.checks.some(item => item.name === name && item.status === "passed"))) {
    for (const name of ["No global horizontal overflow at 1600×1000", "No global horizontal overflow at 1280×800"]) await check(result, name, () => {});
    return;
  }
  for (const viewport of [{ width: 1600, height: 1000 }, { width: 1280, height: 800 }]) {
    await page.setViewportSize(viewport);
    await paint(page);
    await check(result, `No global horizontal overflow at ${viewport.width}×${viewport.height}`, () => noHorizontalOverflow(page));
  }
  await page.setViewportSize({ width: 1600, height: 1000 });
  await paint(page);
}

async function verifyHistory(page, result) {
  await check(result, "History dialog contains focus, ignores slash, closes with Escape", async () => {
    const opener = page.getByRole("button", { name: "History", exact: true });
    await opener.click();
    const dialog = page.getByRole("dialog", { name: "Chat history", exact: true });
    await dialog.waitFor({ state: "visible" });
    const count = await dialog.locator("button").count();
    assert.ok(count > 1, "Expected close and history action buttons");
    await dialog.locator("button").last().focus();
    await page.keyboard.press("Tab");
    assert.ok(await dialog.locator("button").first().evaluate(element => element === document.activeElement), "Forward Tab did not wrap within dialog");
    await page.keyboard.press("Shift+Tab");
    assert.ok(await dialog.locator("button").last().evaluate(element => element === document.activeElement), "Reverse Tab did not wrap within dialog");
    await page.keyboard.press("/");
    assert.ok(await dialog.evaluate(element => element.contains(document.activeElement)), "Slash shortcut moved focus outside modal");
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    assert.ok(await opener.evaluate(element => element === document.activeElement), "Focus was not restored to History opener");
    return { focusableButtons: count, forwardWrap: true, reverseWrap: true, slashContained: true, escapeClosed: true, restoredFocus: true };
  });
}

async function verifyHome(page, result) {
  await check(result, "Original bee loads on home", async () => {
    const bee = page.locator(".studio-bee--hero");
    await bee.waitFor({ state: "visible" });
    const image = await bee.evaluate(element => ({ source: element.getAttribute("src"), complete: element.complete, width: element.naturalWidth, height: element.naturalHeight }));
    assert.ok(image.complete && image.width > 0, "Hero bee image did not load");
    assert.equal(image.source, "/hivo-bee.png");
    return image;
  });
  await check(result, "Four suggestions follow the composer", async () => {
    const composer = await page.locator(".composer-shell").boundingBox();
    const suggestions = await page.locator(".studio-suggestions").boundingBox();
    assert.ok(composer && suggestions, "Composer or suggestions missing");
    assert.equal(await page.locator(".studio-suggestions button").count(), 4);
    assert.ok(suggestions.y >= composer.y + composer.height - 1, `Suggestions overlap composer: ${suggestions.y} < ${composer.y + composer.height}`);
    return { composerBottom: composer.y + composer.height, suggestionsTop: suggestions.y, gap: suggestions.y - composer.y - composer.height };
  });
  await check(result, "Suggestion fills the real composer without executing", async () => {
    await page.locator(".studio-suggestions button").first().click();
    const prompt = await page.locator("textarea[aria-label='Message Hivo']").inputValue();
    assert.ok(prompt.length > 8, "Suggestion did not populate the composer");
    assert.equal(await page.locator(".studio-workbench").count(), 0);
    await page.locator("textarea[aria-label='Message Hivo']").fill("");
    return { populatedCharacters: prompt.length, sessionStarted: false };
  });
  await verifyHistory(page, result);
}

async function verifyCoding(page, result) {
  await check(result, "Session omits welcome hero while retaining steering composer", async () => {
    assert.equal(await page.locator(".studio-bee--hero").count(), 0);
    assert.equal(await page.locator(".studio-welcome").count(), 0);
    assert.equal(await page.locator("textarea[aria-label='Message Hivo']").getAttribute("placeholder"), "Add a note or steer this task…");
    return { heroCount: 0, steeringComposer: true };
  });
  await check(result, "Code, Preview and Test support multiselect and retain the last panel", async () => {
    assert.deepEqual(await visiblePanelNames(page), ["Code", "Preview"]);
    await page.locator(".wb-view-controls").getByRole("button", { name: "Test", exact: true }).click();
    assert.deepEqual(await visiblePanelNames(page), ["Code", "Preview", "Test"]);
    await selectPanels(page, ["Test"]);
    await page.locator(".wb-view-controls").getByRole("button", { name: "Test", exact: true }).click();
    assert.deepEqual(await visiblePanelNames(page), ["Test"]);
    await page.locator(".wb-view-controls").getByRole("button", { name: "All", exact: true }).click();
    assert.deepEqual(await visiblePanelNames(page), ["Code", "Preview", "Test"]);
    await page.locator(".wb-view-controls").getByRole("button", { name: "All", exact: true }).click();
    assert.deepEqual(await visiblePanelNames(page), ["Code"]);
    await selectPanels(page, ["Code", "Preview"]);
    return { allThree: true, lastPanelRetained: true, allToggle: true };
  });
  await check(result, "Manual file selection pauses Follow agent", async () => {
    const follow = page.getByRole("switch", { name: "Follow agent", exact: true });
    assert.equal(await follow.getAttribute("aria-checked"), "true");
    await page.getByRole("tab", { name: /Patients\.tsx/ }).click();
    assert.equal(await follow.getAttribute("aria-checked"), "false");
    await follow.click();
    assert.equal(await follow.getAttribute("aria-checked"), "true");
    return { pausedOnSelection: true, resumable: true, fileCount: await page.locator(".wb-file-tab").count() };
  });
  await check(result, "Proposed changes remain distinct from the on-disk file", async () => {
    assert.equal(await page.locator(".wb-code-line.is-added").count(), 2);
    const proposed = await page.locator(".wb-code-lines").textContent();
    assert.ok(proposed.includes('<PageHeader title="Patients" />'));
    await page.getByRole("group", { name: "Code source" }).getByRole("button", { name: "On disk", exact: true }).click();
    await page.locator(".wb-code-lines").waitFor({ state: "visible" });
    const disk = await page.locator(".wb-code-lines").textContent();
    assert.ok(disk.includes("<h1>Patients</h1>"), "On-disk fixture content missing");
    assert.ok(!disk.includes('<PageHeader title="Patients" />'), "Proposed replacement leaked into disk view");
    assert.equal(await page.locator(".wb-code-line.is-added").count(), 0);
    assert.match(await page.locator(".wb-source-status").textContent(), /Read only/);
    await page.getByRole("group", { name: "Code source" }).getByRole("button", { name: "Proposed changes", exact: true }).click();
    return { proposedAddedLines: 2, diskRetainsOriginalHeading: true, diskHasAddedLines: false };
  });
  await check(result, "Large disk files paginate without losing original line numbers", async () => {
    // Test-only input extension. Production readFile behavior is untouched.
    await page.evaluate(() => {
      window.__HIVO_QA_ORIGINAL_INVOKE__ = window.__TAURI_INTERNALS__.invoke;
      window.__TAURI_INTERNALS__.invoke = async (command, args = {}) => {
        if (command === "read_workspace_file" && String(args.path).endsWith("Patients.tsx")) {
          return Array.from({ length: 1205 }, (_, index) => `export const fixtureLine${index + 1} = ${index + 1};`).join("\n");
        }
        return window.__HIVO_QA_ORIGINAL_INVOKE__(command, args);
      };
    });
    try {
      await page.getByRole("group", { name: "Code source" }).getByRole("button", { name: "On disk", exact: true }).click();
      await page.locator(".wb-code-pagination").waitFor({ state: "visible" });
      assert.equal(await page.locator(".wb-code-line").count(), 500);
      assert.match(await page.locator(".wb-code-pagination").textContent(), /1[–-]500.*1,205/);
      await page.getByRole("button", { name: "Next code page", exact: true }).click();
      assert.equal((await page.locator(".wb-line-number").first().textContent()).trim(), "501");
      assert.equal(await page.locator(".wb-code-line").count(), 500);
      await page.getByRole("group", { name: "Code source" }).getByRole("button", { name: "Proposed changes", exact: true }).click();
      assert.equal(await page.locator(".wb-code-line.is-added").count(), 2);
      assert.ok((await page.locator(".wb-code-lines").textContent()).includes("@@ -1,12 +1,13 @@"));
      return { totalRows: 1205, renderedRowsPerPage: 500, secondPageFirstLine: 501, sourceSwitchResetsPage: true };
    } finally {
      await page.evaluate(() => {
        window.__TAURI_INTERNALS__.invoke = window.__HIVO_QA_ORIGINAL_INVOKE__;
        delete window.__HIVO_QA_ORIGINAL_INVOKE__;
      });
    }
  });
  await check(result, "Running preview is inert and shielded from interaction", async () => {
    const inner = page.locator(".wb-frame-inner");
    assert.ok(await inner.evaluate(element => element.hasAttribute("inert")));
    assert.equal(await page.locator(".wb-frame-inner iframe").getAttribute("tabindex"), "-1");
    assert.ok(await page.locator(".wb-frame-shield").isVisible());
    const input = page.frameLocator('iframe[title="Workspace application preview"]').getByLabel("Search fixture patients");
    await input.waitFor({ state: "visible" });
    let clickBlocked = false;
    try { await input.click({ timeout: 900 }); } catch (error) { clickBlocked = /timeout|intercept|not enabled/i.test(String(error)); }
    assert.ok(clickBlocked, "Running iframe accepted a pointer click");
    assert.equal(await input.inputValue(), "");
    return { inert: true, iframeTabIndex: -1, shield: true, pointerClickBlocked: true };
  });
  await check(result, "Hide and Workspace reopen work", async () => {
    await page.getByRole("button", { name: "Hide", exact: true }).click();
    await page.locator(".studio-workbench").waitFor({ state: "hidden" });
    await page.locator(".canvas-toolbar").getByRole("button", { name: "Workspace", exact: true }).click();
    await page.locator(".studio-workbench").waitFor({ state: "visible" });
    return { hidden: true, reopened: true };
  });
  await check(result, "Expand and Restore preserve the session", async () => {
    await page.getByRole("button", { name: "Expand workspace", exact: true }).click();
    assert.ok(await page.locator(".studio-session-layout").evaluate(element => element.classList.contains("workbench-expanded")));
    assert.equal(await page.locator(".hero-panel.session-active").isVisible(), false);
    await page.getByRole("button", { name: "Restore workspace size", exact: true }).click();
    assert.ok(await page.locator(".hero-panel.session-active").isVisible());
    return { expanded: true, conversationRestored: true };
  });
  await check(result, "Keyboard splitter resize changes chat share", async () => {
    const shell = page.locator(".studio-shell");
    const before = await shell.evaluate(element => Number.parseFloat(element.style.getPropertyValue("--studio-chat-share")));
    const splitter = page.getByRole("button", { name: "Resize conversation and workspace", exact: true });
    await splitter.focus();
    await page.keyboard.press("ArrowRight");
    const after = await shell.evaluate(element => Number.parseFloat(element.style.getPropertyValue("--studio-chat-share")));
    assert.equal(after, before + 2);
    await page.keyboard.press("ArrowLeft");
    return { before, after, restored: before };
  });
  await verifyHistory(page, result);
  await check(result, "Advanced command console and live Git diff remain accessible", async () => {
    await page.getByRole("button", { name: "Activity, approvals and details", exact: true }).click();
    const tools = page.locator(".studio-advanced-tools");
    await tools.getByRole("button", { name: "Command console", exact: true }).click();
    await page.locator(".terminal-drawer").waitFor({ state: "visible" });
    assert.ok(await page.locator(".terminal-controls input").isVisible());
    await page.getByRole("button", { name: "Close drawer", exact: true }).click();
    await page.getByRole("button", { name: "Activity, approvals and details", exact: true }).click();
    await tools.getByRole("button", { name: "Live Git diff", exact: true }).click();
    await page.locator(".diff-drawer").waitFor({ state: "visible" });
    assert.match(await page.locator(".diff-drawer").textContent(), /Proposed diff/);
    await page.getByRole("button", { name: "Close drawer", exact: true }).click();
    return { consoleVisible: true, diffVisible: true, noCommandRun: true };
  });
}

async function verifyTesting(page, result) {
  await check(result, "Mixed passed, failed and not-run verification stays explicit", async () => {
    assert.deepEqual(await visiblePanelNames(page), ["Test"]);
    const counts = {
      passed: await page.locator(".wb-check-row.is-passed").count(),
      failed: await page.locator(".wb-check-row.is-failed").count(),
      notRun: await page.locator(".wb-check-row.is-not_run").count()
    };
    assert.deepEqual(counts, { passed: 3, failed: 1, notRun: 1 });
    assert.match(await page.locator(".wb-test-summary").textContent(), /Reported failed/);
    const headlines = await page.locator(".thread-status-head strong").allTextContents();
    assert.ok(headlines.some(headline => /checks failed|verification failed/i.test(headline)), `Session headlines did not retain verification failure: ${headlines.join("; ")}`);
    await page.locator(".wb-check-row.is-failed summary").click();
    assert.ok(await page.locator(".wb-check-row.is-failed").evaluate(element => element.open));
    assert.match(await page.locator(".wb-check-row.is-failed .wb-check-detail").textContent(), /TEST FIXTURE/);
    await page.locator(".wb-check-row.is-failed summary").click();
    return { counts, headlines, fixtureEvidenceVisible: true };
  });
  await check(result, "Completed session preview becomes interactive", async () => {
    await selectPanels(page, ["Preview"]);
    const inner = page.locator(".wb-frame-inner");
    assert.equal(await inner.evaluate(element => element.hasAttribute("inert")), false);
    assert.equal(await page.locator(".wb-frame-shield").count(), 0);
    assert.equal(await page.locator(".wb-frame-inner iframe").getAttribute("tabindex"), "0");
    const input = page.frameLocator('iframe[title="Workspace application preview"]').getByLabel("Search fixture patients");
    await input.fill("Karim");
    assert.equal(await input.inputValue(), "Karim");
    await selectPanels(page, ["Test"]);
    return { inert: false, shield: false, iframeTabIndex: 0, inputAccepted: "Karim" };
  });
  await check(result, "Completed session omits the welcome hero", async () => {
    assert.equal(await page.locator(".studio-bee--hero").count(), 0);
    return { heroCount: 0 };
  });
}

async function fixtureCase(state, theme) {
  const result = { name: `${state}-${theme}`, fixture: true, checks: [], pageErrors: [], screenshots: [] };
  report.cases.push(result);
  let browser;
  try {
    browser = await newBrowser();
    const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1, reducedMotion: "reduce" });
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    page.on("pageerror", error => result.pageErrors.push(error.message));
    const fixture = await installStudioFixtures(page, { state, theme });
    await page.goto(APP_URL, { waitUntil: "networkidle", timeout: 30000 });
    await fixture.ready();
    try { await paint(page); }
    catch (error) {
      if (!/Execution context was destroyed/.test(String(error))) throw error;
      // Vite may reload once when its initial dependency optimization finishes.
      result.initialNavigationRetry = true;
      await page.waitForLoadState("networkidle");
      await fixture.ready();
      await paint(page);
    }
    await check(result, "Actual app renders selected theme without an error boundary", async () => {
      assert.equal(await page.locator(".studio-shell").getAttribute("data-theme"), theme);
      assert.equal(await page.locator(".app-error-boundary").count(), 0);
      return page.locator(".studio-shell").evaluate(element => ({ theme: element.getAttribute("data-theme"), textColor: getComputedStyle(element).color, backgroundColor: getComputedStyle(element).backgroundColor }));
    });
    const screenshot = join(screenshotRoot, `${state}-${theme}.png`);
    const screenshotData = await page.screenshot({ path: screenshot, fullPage: false, animations: "disabled", caret: "hide" });
    result.screenshots.push({ path: screenshot, viewport: { width: 1600, height: 1000 } });
    await check(result, "Sidebar paint remains opaque at six heights with decorative wings present", () => opaqueSidebarPixels(page, screenshotData), { alwaysRun: true });
    await check(result, "Project header actions and status share one row at 272px", () => projectHeaderBounds(page), { alwaysRun: true });
    await verifyViewportSizes(page, result);
    if (state === "home") await verifyHome(page, result);
    if (state === "coding") await verifyCoding(page, result);
    if (state === "testing") await verifyTesting(page, result);
    await check(result, "No browser JavaScript errors", async () => { assert.deepEqual(result.pageErrors, []); return { pageErrors: [] }; });
    const fixtureState = await fixture.inspect();
    result.fixture = { state, theme, fixtureOnly: fixtureState.fixtureOnly, ipcCommands: fixtureState.ipcCalls.map(item => item.command) };
    await check(result, "QA performs no command or patch mutation IPC", async () => {
      const commands = fixtureState.ipcCalls.map(item => item.command);
      const forbidden = commands.filter(command => ["run_workspace_command", "execute_approved_command", "apply_runtime_patch", "reject_runtime_patch", "save_model_provider_config", "create_runtime_run"].includes(command));
      assert.deepEqual(forbidden, []);
      return { forbiddenCommands: forbidden, localMirrorRejections: commands.filter(command => command === "upsert_orchestration_run").length };
    });
  } catch (error) {
    result.checks.push({ name: "State setup and execution", status: "failed", error: error instanceof Error ? error.stack : String(error) });
    console.log(`FAIL ${result.name}: state setup: ${error instanceof Error ? error.message.split("\n")[0] : String(error)}`);
  } finally {
    if (browser) await browser.close().catch(() => {});
  }
}

async function rawThemePersistenceCase() {
  const previous = previousCases.get("raw-home-theme-persistence");
  if (previous?.checks.length && previous.checks.every(item => item.status === "passed")) {
    report.cases.push({ ...previous, checks: previous.checks.map(item => ({ ...item, reusedFromRun: item.reusedFromRun ?? previousReport.generatedAt })) });
    return;
  }
  const result = { name: "raw-home-theme-persistence", fixture: false, checks: [], pageErrors: [], screenshots: [] };
  report.cases.push(result);
  let browser;
  try {
    browser = await newBrowser();
    const context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, reducedMotion: "reduce" });
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    page.on("pageerror", error => result.pageErrors.push(error.message));
    // Explicitly unavailable backend. No fixture init script resets storage.
    await page.route(/^http:\/\/(?:127\.0\.0\.1|localhost|\[::1\]):(?:4317|11434)\//, route => route.abort("blockedbyclient"));
    await page.goto(APP_URL, { waitUntil: "domcontentloaded", timeout: 30000 });
    await page.locator(".studio-shell").waitFor({ state: "visible" });
    await check(result, "Theme persists through real reloads without fixture storage reseeding", async () => {
      assert.equal(await page.locator(".studio-shell").getAttribute("data-theme"), "light");
      await page.getByRole("button", { name: "Switch to dark mode", exact: true }).click();
      await page.waitForFunction(() => localStorage.getItem("hivo.studio.theme") === "dark");
      await page.reload({ waitUntil: "domcontentloaded" });
      await page.locator('.studio-shell[data-theme="dark"]').waitFor({ state: "visible" });
      assert.equal(await page.evaluate(() => localStorage.getItem("hivo.studio.theme")), "dark");
      await page.getByRole("button", { name: "Switch to light mode", exact: true }).click();
      await page.waitForFunction(() => localStorage.getItem("hivo.studio.theme") === "light");
      await page.reload({ waitUntil: "domcontentloaded" });
      await page.locator('.studio-shell[data-theme="light"]').waitFor({ state: "visible" });
      return { initial: "light", firstReload: "dark", secondReload: "light", fixtureInitScript: false };
    });
    await check(result, "Unconnected raw app renders without JavaScript errors", async () => {
      assert.deepEqual(result.pageErrors, []);
      assert.equal(await page.locator(".app-error-boundary").count(), 0);
      return { pageErrors: [] };
    });
  } catch (error) {
    result.checks.push({ name: "Raw app setup", status: "failed", error: error instanceof Error ? error.stack : String(error) });
  } finally {
    if (browser) await browser.close().catch(() => {});
  }
}

await mkdir(screenshotRoot, { recursive: true });
if (previousReport) {
  const initialPath = join(evidenceRoot, "studio-browser-qa-initial-report.json");
  await writeFile(initialPath, `${JSON.stringify(previousReport, null, 2)}\n`, { flag: "wx" }).catch(error => { if (error.code !== "EEXIST") throw error; });
  report.previousRun = { generatedAt: previousReport.generatedAt, summary: previousReport.summary, initialReport: initialPath, policy: "Previously passing assertions are retained with their original-run attribution. Failed assertions and all six screenshots are rerun." };
}
let vite;
try {
  vite = await createServer({ root: desktopRoot, configFile: join(desktopRoot, "vite.config.ts"), logLevel: "warn", server: { host: "127.0.0.1", port: 1420, strictPort: true } });
  await vite.listen();
  console.log(`Vite and Chromium share this process at ${APP_URL}`);
  for (const state of ["home", "coding", "testing"]) for (const theme of ["light", "dark"]) await fixtureCase(state, theme);
  await rawThemePersistenceCase();
} catch (error) {
  report.setupErrors.push(error instanceof Error ? error.stack : String(error));
} finally {
  if (vite) await vite.close();
  const checks = report.cases.flatMap(item => item.checks);
  report.summary = {
    passed: checks.filter(item => item.status === "passed").length,
    failed: checks.filter(item => item.status === "failed").length,
    screenshots: report.cases.reduce((total, item) => total + item.screenshots.length, 0),
    reusedPassingChecks: checks.filter(item => item.reusedFromRun).length,
    freshChecks: checks.filter(item => !item.reusedFromRun).length,
    setupErrors: report.setupErrors.length
  };
  const reportPath = join(evidenceRoot, "studio-browser-qa-report.json");
  await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  console.log(JSON.stringify({ report: reportPath, ...report.summary }));
  if (report.summary.failed || report.summary.setupErrors) process.exitCode = 1;
}
