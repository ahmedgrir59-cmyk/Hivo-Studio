# Hivo Studio implementation — verification record

Date: 25 November 2026. Scope: actual desktop frontend integration and portable tests of the new Windows launcher logic. Host: Linux, Node.js 24.22.3, npm 11.19.1, the dependency versions in the unchanged project lockfile.

## Results

| Check | Observed result | Meaning |
| --- | --- | --- |
| Full `npm run build` | Passed: protocol, agent runtime TypeScript and desktop frontend | The source builds with the installed pinned JavaScript dependencies. Does not compile Rust/MSVC. |
| Final `npm run build -w @hivo/desktop` | Passed after the last visual corrections | TypeScript and the packaged frontend were rebuilt from the final UI source. |
| `npm run test:studio` | 20 passed, 0 failed | Presentation truth, panel behavior, preview URL validation, file following, diff parsing and bounded code rendering. |
| Portable launcher suite | 15 passed, 0 failed | Real harmless child-process and socket tests, plus deterministic planning and prerequisite checks. |
| Browser interaction QA | 80 passing assertions across attributed runs; 0 failures / setup errors; 6 fresh screenshots | 68 retained passing checks plus 12 fresh final visual checks. Exercises real App.tsx with synthetic, read-only fixture data. |
| Native Windows `.cmd` and MSVC/Tauri build | Not run | Requires a Windows environment. |
| Real Hivo runtime session, local model and Ollama | Not run | No inference, agent task execution or live project patch was attempted. |
| Entire existing runtime regression suite | Not run | The focused results do not reclassify the older reported 100 failures or close Phase 0. |

The first optional runtime build attempt failed because the environment initially contained only frontend/protocol dependencies. `npm ls` confirmed Fastify and LangGraph were absent. A full `npm ci --ignore-scripts --no-audit --no-fund` installed the packages from the existing lockfile; the subsequent full source build passed without changes to runtime source or dependency versions.

The first npm test wrapper used the tsx CLI, which tried to create a Unix IPC pipe unavailable in this executor. The delivered runner uses Node's `--import tsx` with the desktop TSConfig passed through a child environment instead. Its actual `npm run test:studio` command passed. No permission escalation was used.

## Test-first and review evidence

- Task-state tests were introduced before the new projection module; they first failed because the module did not exist. Runtime task statuses now take precedence over prematurely completed display-plan steps.
- Two completed-status tests were observed failing: a failed verification was displayed as completed, and a missing verification fell back to “completed successfully.” They passed after the presentation correction.
- The large-file render test first observed 1,205 rendered rows instead of the intended 500. It passed after pagination. Page coverage and old/new diff line numbers are retained, and a very long escaped line remains intact without syntax tokenization.
- The inherited-pipe launcher regression first exceeded its 750 ms cleanup bound after the owned wrapper had exited. It passed after direct-child exit handling and closure of only the launcher's own readers. The descendant stayed responsive and was stopped through the test fixture's private endpoint.
- Setup cancellation tests confirm that the active build step completes naturally, later steps do not start, and no successful build receipt is retained after cancellation.
- Independent source review identified inaccessible advanced tools, a wrong scroll container, hidden requested workspace views and a modal search shortcut. These were corrected and the follow-up review found no remaining critical/important issue in that scope.
- Browser QA found that Activity could cover the close button of the newly opened console/diff. Those actions now close Activity while opening the requested drawer. The final browser report records the rerun.
- A fresh Chromium capture revealed sidebar paint bands even though its computed background was opaque. One-variable comparisons isolated the combination of the decorative SVGs and a layered translucent sidebar gradient. Replacing only that gradient with the existing solid theme color restored the sidebar while retaining the artwork. The final QA includes pixel checks at multiple sidebar heights in all six state/theme captures.
- Project headers with a running indicator have three children. The legacy two-column layout wrapped their actions onto another row; the Studio override now provides three columns, with geometry checks at the 272 px sidebar width.

## Browser QA and reproducibility

`apps/desktop/scripts/studio-browser-qa.mjs` starts only Vite and a test-owned Chromium process, in one process tree. `fixtures/studio-browser-fixtures.mjs` intercepts runtime HTTP and Tauri IPC for fixture data, rejects execution/write calls, and provides a synthetic local preview. Neither fixture file is imported by production source.

The environment used an already obtained Playwright module and a scratch Chromium binary through:

```text
HIVO_QA_PLAYWRIGHT_MODULE
HIVO_QA_CHROMIUM_PATH
HIVO_QA_EVIDENCE_DIR
```

On a QA machine with Playwright and its browser already available, run `npm run test:studio-browser`; set the optional variables to select an existing browser or evidence destination. The script itself does not download anything. Screenshots depict actual rendered Hivo UI, while project names, file contents and verification results in the working states are fixture inputs, not model output.

The default browser command runs fresh checks. The optional `--recheck-failures` mode used during targeted fixes preserves passing assertions with `reusedFromRun` attribution, reruns failed/new assertions, and captures every screenshot again. Its JSON explicitly separates fresh checks from reused evidence; the aggregate count must not be described as one entirely fresh run.

## Scope of the Windows helper

Setup checks installed prerequisites, installs locked npm dependencies and builds protocol/runtime/frontend/native release output. Start verifies the build receipt and launches the matching runtime and desktop. It checks the runtime PID, start timestamp, health and TCP owner before opening the app. Occupied ports are refused; unrelated processes are not terminated.

Windows-specific registry/tool discovery, `Get-NetTCPConnection`, native compilation, WebView2 startup, double-click behavior, and console shutdown must still be verified on Windows. Setup is a source-build helper; no prebuilt Windows installer is included.

## Product capability limits

The new interface does not create capabilities absent from the uploaded runtime. Hardware metrics are unavailable until connected to an actual sampler; no numbers are generated. Test view uses recorded checks; live browser mouse/typing streaming is not connected. Skills installation and deleted-file restore remain explicit availability states. The existing chat archive is not presented as a deleted-file recovery mechanism.

No benchmark of agent speed, machine RAM/VRAM use, or compatibility across team machines is claimed. Pagination limits DOM rows; it is not a measurement of model resource usage. This work neither repairs the underlying action-completion coverage gap nor proves runtime isolation.
