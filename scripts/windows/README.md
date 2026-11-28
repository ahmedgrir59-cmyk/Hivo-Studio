# Double-click Hivo on Windows

1. Extract the complete project to a writable local folder. Keep its folders together.
2. Double-click **Setup-Hivo.cmd** once. It checks installed requirements, runs `npm ci`, builds the protocol, runtime and frontend, and compiles the actual native Windows release. The first build downloads project dependencies and can take several minutes.
3. After setup reports success, double-click **Start-Hivo.cmd** whenever you want to use Hivo. No terminal commands are needed for normal starts.
4. Close the **Hivo app** when finished. The launcher then stops the runtime it started and closes. Keep the launcher window open while using Hivo.

Setup is a source-build helper, not an installer executable. A prebuilt Windows installer is not included. Setup does not install system prerequisites for you. Run it again after updating the project or changing its dependencies. Start uses the last complete release built by this setup, verifies its output hashes, and refuses missing or mixed build output. Source changes take effect after the next successful setup.

## Installed requirements

- **Node.js 24 with npm** is recommended; the minimum is Node.js 22.13 with built-in SQLite available. [Node.js downloads](https://nodejs.org/en/download/)
- **Rust and Cargo using a Windows MSVC toolchain** on PATH. [rustup](https://rustup.rs/)
- **Visual Studio Build Tools**, with **Desktop development with C++**, MSVC tools for the Rust host architecture, and a **Windows 10/11 SDK**. ARM64 needs the ARM64 C++ tools as well. [C++ Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/)
- **Microsoft Edge WebView2 Evergreen Runtime**. [WebView2 downloads](https://developer.microsoft.com/microsoft-edge/webview2/)
- Internet access for the first `npm ci` and Cargo build, and write access to this project folder.

If a prerequisite is missing, setup lists the missing items and their installation guidance. After installing them, close the old setup window and double-click it again so it receives the updated PATH. Setup never requests administrator rights, changes execution policy, or modifies global environment settings. Official prerequisite installers may have their own requirements.

## What runs and where it is saved

The release executable is built under `apps/desktop/src-tauri/target/<rust-target>/release/hivo-desktop.exe`. The matching Node runtime is `apps/agent-runtime/dist/index.js`. Start launches both directly without a development server, rebuild, dependency download, or shell command string. Node must remain installed, and the complete project including `node_modules` must remain present.

Setup records a successful build under `apps/desktop/src-tauri/target/hivo-launcher/build.json`. Setup and launch logs are stored in that directory's `logs` folder; each window prints its log path. Logs are appended to separate files for each attempt. These are generated build artifacts, already covered by the repository's `target/` ignore rule.

The runtime keeps the same working directory as the existing npm workspace command: `apps/agent-runtime`. Existing `.hivo-agent-runtime` / `.orchcode-agent-runtime` storage selection and `HIVO_AGENT_STORAGE` / `ORCHCODE_AGENT_STORAGE` overrides are preserved. Provider settings and API-key environment variables are inherited. The launcher does not reset sessions, project memory, or provider configuration; it does not install models or start Ollama. Configure a real provider in Hivo as usual.

## Busy ports, duplicate starts, and shutdown

The desktop and runtime use `127.0.0.1:4317`. The launcher reserves `127.0.0.1:4318` while setup or a session is active to prevent overlapping setup/start attempts. If either port is already occupied, it stops with an explanation. It does not take over an existing service or kill anything listening on a port. Close an existing Hivo/development session normally and retry.

Before opening the desktop, Start checks runtime health, its start timestamp and PID, and the Windows TCP listener's owner PID. Runtime and native output go to the launch log. On a normal desktop exit, startup failure, or Ctrl+C during Start, cleanup targets only live child-process handles created by that launcher. It waits for the direct child to exit, then closes its own pipe readers; a descendant retaining an output pipe cannot hold cleanup open. There is no image-name `taskkill`, process-tree termination, or saved-PID cleanup.

During **Setup**, Ctrl+C or a termination signal requests cancellation. The launcher prints a cancellation message, lets the active build step return, and then stops before another step or a successful build receipt. It does not terminate active npm/Tauri/Cargo build wrappers. Keep the setup window open until it reports cancellation; force-closing it bypasses this handling.

Use the Hivo window's normal Close action to end a session. Force-closing the launcher console or ending it in Task Manager may prevent cleanup and leave a runtime running; a subsequent Start refuses the occupied port rather than stopping it. Close that session through its owning application or Task Manager after checking its command line. To restart after updates, close Hivo, run Setup, then Start. The native app's separate in-app restart operation is not supervised by this launcher.

## Verification status

Portable Node tests cover launch planning, real child-process argument handling for spaces / `&` / Unicode, port contention, PID and timestamp checks, completed-build verification, prerequisite reporting, cancellation between build steps, and cleanup that leaves unrelated processes and inherited-pipe descendants alive:

```text
node --test scripts/windows/*.test.mjs
```

**Windows end-to-end verification is pending.** The `.cmd` entry points, Windows registry/tool discovery, `Get-NetTCPConnection`, actual MSVC/Tauri build, WebView2 startup, and Windows console shutdown behavior need a Windows machine. No native build, Hivo session, model download, or Ollama process was run while preparing these files. On Windows, verify first setup and start, a second double-click, normal close, startup failure, and a project path containing spaces, `&`, and Unicode.
