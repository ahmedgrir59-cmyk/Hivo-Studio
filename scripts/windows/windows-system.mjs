import { execFile } from "node:child_process";
import { access } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { nodeVersionSupported, RUNTIME_PORT } from "./launcher-core.mjs";

const execFileAsync = promisify(execFile);

export async function findNpmCli(nodeExe = process.execPath, pathEntries = (process.env.PATH ?? "").split(path.delimiter)) {
  const directories = [path.dirname(nodeExe), ...pathEntries].filter(Boolean);
  for (const directory of new Set(directories)) {
    const candidate = path.join(directory.replace(/^"|"$/g, ""), "node_modules", "npm", "bin", "npm-cli.js");
    try { await access(candidate); return candidate; } catch { /* Try the next Node/npm installation. */ }
  }
  return undefined;
}

export function missingRequirements(facts) {
  const missing = [];
  if (!nodeVersionSupported(facts.nodeVersion)) missing.push("Node.js 22.13 or newer is required for built-in SQLite. Install Node.js 24 with npm: https://nodejs.org/en/download/");
  if (!facts.npm) missing.push("npm was not found next to Node.js or on PATH. Repair the Node.js installation with its npm component enabled.");
  if (!facts.cargo) missing.push("Cargo was not found on PATH. Install Rust with rustup, then reopen Setup-Hivo.cmd: https://rustup.rs/");
  if (!/^(x86_64|aarch64|i686)-pc-windows-msvc$/.test(facts.rustHost ?? "")) missing.push("The Windows MSVC Rust toolchain is required. Install/select the MSVC toolchain through rustup, then reopen Setup-Hivo.cmd.");
  if (!facts.visualStudio) missing.push("Microsoft C++ Build Tools were not detected. In Visual Studio Installer, add Desktop development with C++ and the MSVC tools for your processor: https://visualstudio.microsoft.com/visual-cpp-build-tools/");
  if (!facts.windowsSdk) missing.push("A Windows 10/11 SDK with headers and libraries was not detected. Add it through Visual Studio Installer's Desktop development with C++ workload.");
  if (!facts.webView2) missing.push("Microsoft Edge WebView2 Runtime was not detected. Install the Evergreen Runtime: https://developer.microsoft.com/microsoft-edge/webview2/");
  return missing;
}

async function command(file, args) {
  return execFileAsync(file, args, { windowsHide: true, shell: false, encoding: "utf8", timeout: 20_000, maxBuffer: 2 * 1024 * 1024 });
}

async function powershell(source) {
  const executable = path.join(process.env.SystemRoot ?? "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
  const script = `$ErrorActionPreference = 'Stop'; [Console]::OutputEncoding = [System.Text.Encoding]::UTF8; ${source}`;
  const { stdout } = await command(executable, ["-NoLogo", "-NoProfile", "-NonInteractive", "-EncodedCommand", Buffer.from(script, "utf16le").toString("base64")]);
  return stdout.replace(/^\uFEFF/, "").trim();
}

async function inspectMicrosoftTools(target) {
  const architecture = target?.startsWith("aarch64") ? "arm64" : target?.startsWith("i686") ? "x86" : "x64";
  // Only the allow-listed architecture above enters this fixed, read-only query.
  const result = JSON.parse(await powershell(`
    $result = [ordered]@{ visualStudio = $false; windowsSdk = $false; webView2Versions = @() }
    $programFiles = [Environment]::GetEnvironmentVariable('ProgramFiles(x86)')
    if (-not $programFiles) { $programFiles = [Environment]::GetEnvironmentVariable('ProgramFiles') }
    $installer = Join-Path $programFiles 'Microsoft Visual Studio\\Installer\\vswhere.exe'
    if (Test-Path -LiteralPath $installer) {
      $components = @('Microsoft.VisualStudio.Component.VC.Tools.x86.x64')
      if ('${architecture}' -eq 'arm64') { $components += 'Microsoft.VisualStudio.Component.VC.Tools.ARM64' }
      $location = & $installer -latest -products '*' -requires $components -property installationPath
      $result.visualStudio = [bool]($location | Select-Object -First 1)
    }
    $sdkKeys = @('HKLM:\\SOFTWARE\\Microsoft\\Windows Kits\\Installed Roots', 'HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows Kits\\Installed Roots')
    foreach ($key in $sdkKeys) {
      $kit = (Get-ItemProperty -LiteralPath $key -ErrorAction SilentlyContinue).KitsRoot10
      if (-not $kit) { continue }
      $versions = Get-ChildItem -LiteralPath (Join-Path $kit 'Lib') -Directory -ErrorAction SilentlyContinue
      foreach ($version in $versions) {
        $kernel = Join-Path $version.FullName 'um\\${architecture}\\kernel32.lib'
        $ucrt = Join-Path $version.FullName 'ucrt\\${architecture}\\ucrt.lib'
        $header = Join-Path $kit ('Include\\' + $version.Name + '\\um\\Windows.h')
        if ((Test-Path -LiteralPath $kernel) -and (Test-Path -LiteralPath $ucrt) -and (Test-Path -LiteralPath $header)) { $result.windowsSdk = $true }
      }
    }
    $edgeKeys = @('HKCU:\\Software\\Microsoft\\EdgeUpdate\\Clients', 'HKLM:\\Software\\Microsoft\\EdgeUpdate\\Clients', 'HKLM:\\Software\\WOW6432Node\\Microsoft\\EdgeUpdate\\Clients')
    foreach ($key in $edgeKeys) {
      $runtimeKey = Join-Path $key '{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}'
      $client = Get-ItemProperty -LiteralPath $runtimeKey -ErrorAction SilentlyContinue
      if ($client.pv) { $result.webView2Versions += [string]$client.pv }
    }
    ConvertTo-Json -InputObject $result -Compress
  `));
  return { visualStudio: result.visualStudio, windowsSdk: result.windowsSdk, webView2: webView2Installed(result.webView2Versions) };
}

// Microsoft's documented Evergreen Runtime registry product/version check:
// https://learn.microsoft.com/microsoft-edge/webview2/concepts/distribution#detect-if-a-webview2-runtime-is-already-installed
export function webView2Installed(versions) {
  return Array.isArray(versions) && versions.some((version) => typeof version === "string"
    && /^\d+\.\d+\.\d+\.\d+$/.test(version) && version.split(".").some((part) => Number(part) > 0));
}

export async function inspectPrerequisites() {
  const npmCli = await findNpmCli();
  const [npm, cargo, rustc] = await Promise.allSettled([
    npmCli ? command(process.execPath, [npmCli, "--version"]) : Promise.reject(new Error("npm not found")),
    command("cargo.exe", ["--version"]),
    command("rustc.exe", ["-vV"])
  ]);
  const rustHost = rustc.status === "fulfilled" ? /^host: (.+)$/m.exec(rustc.value.stdout)?.[1].trim() : undefined;
  let microsoft;
  try { microsoft = await inspectMicrosoftTools(rustHost); }
  catch (error) { throw new Error(`Windows prerequisite checks could not finish. PowerShell must permit read-only tool and registry queries. No policy was changed. ${error.message}`); }
  const facts = { nodeVersion: process.version, npm: npm.status === "fulfilled", cargo: cargo.status === "fulfilled", rustHost, ...microsoft };
  return { npmCli, rustHost, missing: missingRequirements(facts) };
}

export function parseListenerPids(text) {
  let value;
  try { value = JSON.parse(text); } catch { throw new Error("Could not validate TCP listener ownership."); }
  if (!Array.isArray(value) || value.some((pid) => !Number.isInteger(pid) || pid <= 0)) throw new Error("Could not validate TCP listener ownership.");
  return [...new Set(value)];
}

export async function runtimeListenerPids() {
  try {
    const result = await powershell(`
      $listeners = @(Get-NetTCPConnection -State Listen | Where-Object { $_.LocalPort -eq ${RUNTIME_PORT} } | Select-Object -ExpandProperty OwningProcess -Unique)
      ConvertTo-Json -InputObject $listeners -Compress
    `);
    return parseListenerPids(result);
  } catch (error) {
    throw new Error(`Cannot verify the runtime's Windows TCP listener ownership. ${error.message}`);
  }
}
