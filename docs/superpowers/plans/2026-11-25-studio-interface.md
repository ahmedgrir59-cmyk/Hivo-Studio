# Hivo Studio interface implementation

## Goal and scope

Implement the approved ivory/graphite and ink/honey desktop designs in the existing React/Tauri application, preserving Hivo's recognizable bee and all existing runtime authority. Deliver a Windows double-click setup/start workflow. The uploaded snapshot is the baseline; this work does not alter Ahmed's Windows checkout.

## Architecture

- Keep App.tsx and its current Rust/runtime command, approval, provider, workspace and session handlers.
- Add a scoped Studio visual system, theme preference, branded icon/mascot assets, progressive task disclosure, and a Code/Preview/Test workbench.
- Use actual patch proposals, file reads and verification records. Presentation controls may not create execution results. A preview recommendation is not evidence of HTTP readiness.
- Use a new launcher that owns its processes and refuses unrelated occupied ports. Do not use the destructive default development launcher.
- Do not change agent routing, planning, acceptance gates, access policy or normal data locations.

## Tasks

- [x] Preserve uploaded baseline in an isolated local feature branch; inspect contracts and design references.
- [x] Install pinned frontend dependencies; baseline protocol build and desktop typecheck pass.
- [x] Write focused presentation behavior tests first: theme persistence, task state truth, workbench visibility and preview URL validation.
- [x] Implement native UI layout, both themes, sidebar identities, honest phase status and composer placement.
- [x] Implement Code/Preview/Test workbench, file following, recorded test evidence and safe URL embedding.
- [x] Implement Windows setup/start with dependency checks, safe process ownership and logs.
- [x] Build/typecheck and run focused tests. Exercise browser interactions and inspect both themes and working states.
- [x] Review actual diff for regressions, accessibility, false status claims and launcher safety.
- [x] Package source, patch, test evidence, usage and rollback notes.

## Delegation and review

Root owns integration and verification. One read-only scout audited runtime contracts. Independent implementers own visual components/CSS, workbench components/tests, and launcher scripts/tests. Shared core runtime/authority files are outside their scope. Final integration review examines the actual diff and observed test evidence.

## Limits to report

The available runtime has no OS resource sampler, live browser automation stream, deterministic file-trash restore API or skill catalog API. UI must not invent them. This UI change does not establish Windows binary execution, model reliability, runtime isolation or completion of Phase 0. Windows native verification must be reported separately from Linux frontend verification.

## Observed completion evidence

Full JavaScript source build passed, including protocol and runtime. The final desktop build passed after visual fixes. Focused suites passed 20 UI tests and 15 launcher tests. The browser report contains 80 passing assertions with run attribution (68 retained prior passes, 12 fresh final visual checks), no failures or setup errors, and six newly rendered light/dark screenshots. Independent reviews and browser checks led to fixes for advanced-tool access, conversation scrolling, explicit workspace view requests, modal focus, setup cancellation, sidebar painting and project-header alignment.
