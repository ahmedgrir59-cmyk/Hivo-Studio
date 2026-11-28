# Integration and rollback

## Baseline and boundaries

This implementation starts from the `Hivo-main(1).zip` uploaded in the conversation. A private local Git baseline was created before edits: `397a4ca`. The working branch is `feat/studio-interface`. That local commit is an audit reference; it is not claimed to exist in Ahmed's GitHub repository.

The package includes the updated source tree and forward/reverse patches in `handoff/`. It does not overwrite the Windows checkout. The engine's routing, planning, persistence, approval authority and Rust command execution were not changed. `activityStream.ts` contains a presentation correction so a completed runtime status cannot hide a failed verification check.

No existing installed app data is included or reset. The Windows launchers intentionally preserve the existing runtime storage selection; they are normal application launchers, **not an Isolated Runtime Profile**.

## Use the complete source copy

Extract the archive into a new folder and open `Setup-Hivo.cmd`. This is the simplest route when the uploaded snapshot is still the intended source baseline. The helper builds a native executable in that copy. `Start-Hivo.cmd` then opens the built application with its matching runtime.

If the Windows source contains newer Phase 0 or other changes, use a reviewed merge instead of replacing that source folder.

## Merge into a newer Git checkout

Before applying, inspect `handoff/changed-files.txt` and the forward patch. Use the repository's existing branch/worktree process to preserve any local work.

From the intended checkout, point Git at the extracted patch using its actual path:

```text
git apply --check <path-to-hivo-studio-forward.patch>
git apply <path-to-hivo-studio-forward.patch>
```

`--check` makes no changes. If it reports conflicts, stop the automatic application and merge the affected files against the current checkout. Do not force replacement of newer changes. This patch is not a claim that every future Hivo revision has identical contracts.

Then run the project's pinned install/build and the focused test scripts:

```text
npm ci
npm run build
npm run test:studio
npm run test:windows-launcher
```

The new npm scripts do not require Bash environment-variable syntax. Browser QA is separate and uses an already available Playwright/Chromium installation; it does not install or download a browser for the user.

## Roll back

Close Hivo and its launcher first. The source-only reverse patch can undo this exact change set when there have been no conflicting subsequent edits:

```text
git apply --check <path-to-hivo-studio-reverse.patch>
git apply <path-to-hivo-studio-reverse.patch>
```

If the check fails, retain later edits and perform a reviewed revert. After a source revert, rebuild the intended older release before starting it. The launcher deliberately refuses a mixed or modified built output tree.

If you tested the complete source copy separately, return to the prior source/build normally; do not delete application data to undo a visual change. Source rollback does not revert, migrate or delete sessions, provider settings, project memory or operating-system settings.

## Files and evidence

- `handoff/changed-files.txt`: paths affected relative to the preserved baseline.
- `handoff/diff-stat.txt`: change summary.
- `handoff/hivo-studio-forward.patch`: complete binary-capable source patch, including the bee asset.
- `handoff/hivo-studio-reverse.patch`: inverse of the same patch.
- `handoff/source-manifest.json`: SHA-256 for packaged source files.
- `VERIFICATION.md`: observed tests, environment and remaining Windows verification.

The patches and manifests are generated as packaging outputs after the implementation is verified. They are not self-referential entries inside the source patch.
