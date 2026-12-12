use chrono::{DateTime, Utc};
use serde::Serialize;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::LazyLock;
use walkdir::WalkDir;

static DESKTOP_STARTED_AT: LazyLock<DateTime<Utc>> = LazyLock::new(Utc::now);

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CodeFreshnessStatus {
    pub status: String,
    pub desktop_started_at: String,
    pub runtime_started_at: Option<String>,
    pub latest_source_modified_at: Option<String>,
    pub stale_files: Vec<String>,
    pub reason: Option<String>,
}

#[tauri::command]
pub fn open_external_target(target: String) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("cmd")
            .args(["/C", "start", "", &target])
            .spawn()
            .map_err(|err| err.to_string())?;
        return Ok(());
    }

    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(&target)
            .spawn()
            .map_err(|err| err.to_string())?;
        return Ok(());
    }

    #[cfg(all(unix, not(target_os = "macos")))]
    {
        std::process::Command::new("xdg-open")
            .arg(&target)
            .spawn()
            .map_err(|err| err.to_string())?;
        return Ok(());
    }
}

#[tauri::command]
pub fn restart_with_latest_code(app: tauri::AppHandle) -> Result<(), String> {
    #[cfg(debug_assertions)]
    {
        spawn_dev_launcher().map_err(|err| err.to_string())?;
        app.exit(0);
        return Ok(());
    }

    #[cfg(not(debug_assertions))]
    {
        app.restart();
        Ok(())
    }
}

#[tauri::command]
pub fn get_code_freshness_status(
    runtime_started_at: Option<String>,
) -> Result<CodeFreshnessStatus, String> {
    #[cfg(debug_assertions)]
    {
        let repo_root = dev_repo_root().map_err(|err| err.to_string())?;
        return Ok(code_freshness_status(
            &repo_root,
            *DESKTOP_STARTED_AT,
            runtime_started_at.as_deref(),
        ));
    }

    #[cfg(not(debug_assertions))]
    {
        Ok(CodeFreshnessStatus {
            status: "unknown".to_string(),
            desktop_started_at: DESKTOP_STARTED_AT.to_rfc3339(),
            runtime_started_at,
            latest_source_modified_at: None,
            stale_files: Vec::new(),
            reason: Some("Source freshness is only available in development mode.".to_string()),
        })
    }
}

#[cfg(debug_assertions)]
fn code_freshness_status(
    repo_root: &Path,
    desktop_started_at: DateTime<Utc>,
    runtime_started_at: Option<&str>,
) -> CodeFreshnessStatus {
    let runtime_started = runtime_started_at.and_then(|value| {
        DateTime::parse_from_rfc3339(value)
            .ok()
            .map(|timestamp| timestamp.with_timezone(&Utc))
    });
    let effective_started_at = runtime_started
        .map(|timestamp| timestamp.min(desktop_started_at))
        .unwrap_or(desktop_started_at);
    let mut modified_files = Vec::new();

    for entry in WalkDir::new(repo_root)
        .follow_links(false)
        .into_iter()
        .filter_entry(|entry| {
            entry
                .path()
                .strip_prefix(repo_root)
                .map(is_relevant_source_path_or_parent)
                .unwrap_or(false)
        })
    {
        let Ok(entry) = entry else { continue };
        if !entry.file_type().is_file() {
            continue;
        }
        let Ok(relative) = entry.path().strip_prefix(repo_root) else {
            continue;
        };
        if !is_relevant_source_file(relative) {
            continue;
        }
        let Ok(metadata) = entry.metadata() else {
            continue;
        };
        let Ok(modified) = metadata.modified() else {
            continue;
        };
        let modified_at: DateTime<Utc> = modified.into();
        modified_files.push((relative.to_string_lossy().replace('\\', "/"), modified_at));
    }

    modified_files.sort_by(|left, right| right.1.cmp(&left.1));
    let latest_source_modified_at = modified_files.first().map(|entry| entry.1.to_rfc3339());
    let stale_files = modified_files
        .iter()
        .filter(|entry| entry.1 > effective_started_at)
        .take(24)
        .map(|entry| entry.0.clone())
        .collect::<Vec<_>>();

    if runtime_started_at.is_some() && runtime_started.is_none() {
        return CodeFreshnessStatus {
            status: "unknown".to_string(),
            desktop_started_at: desktop_started_at.to_rfc3339(),
            runtime_started_at: runtime_started_at.map(str::to_string),
            latest_source_modified_at,
            stale_files,
            reason: Some("Agent runtime returned an invalid start timestamp.".to_string()),
        };
    }

    CodeFreshnessStatus {
        status: if runtime_started_at.is_none() {
            "unknown"
        } else if stale_files.is_empty() {
            "fresh"
        } else {
            "stale"
        }
        .to_string(),
        desktop_started_at: desktop_started_at.to_rfc3339(),
        runtime_started_at: runtime_started_at.map(str::to_string),
        latest_source_modified_at,
        stale_files,
        reason: if runtime_started_at.is_none() {
            Some(
                "Agent runtime start time is unavailable, so full code freshness cannot be proven."
                    .to_string(),
            )
        } else {
            None
        },
    }
}

#[cfg(debug_assertions)]
fn is_relevant_source_path_or_parent(path: &Path) -> bool {
    if path.as_os_str().is_empty() {
        return true;
    }
    let normalized = path.to_string_lossy().replace('\\', "/");
    if is_ignored_path(&normalized) {
        return false;
    }
    [
        "apps",
        "apps/desktop",
        "apps/desktop/src",
        "apps/desktop/src-tauri",
        "apps/desktop/src-tauri/src",
        "apps/desktop/scripts",
        "apps/agent-runtime",
        "apps/agent-runtime/src",
        "packages",
        "packages/protocol",
        "packages/protocol/src",
        "scripts",
    ]
    .iter()
    .any(|prefix| {
        normalized == *prefix
            || prefix.starts_with(&format!("{normalized}/"))
            || normalized.starts_with(&format!("{prefix}/"))
    }) || is_relevant_root_file(&normalized)
}

#[cfg(debug_assertions)]
fn is_relevant_source_file(path: &Path) -> bool {
    let normalized = path.to_string_lossy().replace('\\', "/");
    if is_ignored_path(&normalized) {
        return false;
    }
    if is_relevant_root_file(&normalized) {
        return true;
    }
    normalized.starts_with("apps/desktop/src/")
        || normalized.starts_with("apps/desktop/src-tauri/src/")
        || normalized.starts_with("apps/agent-runtime/src/")
        || normalized.starts_with("packages/protocol/src/")
        || normalized == "apps/desktop/src-tauri/Cargo.toml"
        || normalized == "apps/desktop/src-tauri/Cargo.lock"
        || normalized == "apps/desktop/src-tauri/tauri.conf.json"
        || normalized == "apps/desktop/package.json"
        || normalized == "apps/desktop/tsconfig.json"
        || normalized == "apps/desktop/vite.config.ts"
        || normalized == "apps/desktop/scripts/dev-or-reuse.mjs"
        || normalized == "apps/agent-runtime/package.json"
        || normalized == "apps/agent-runtime/tsconfig.json"
        || normalized == "packages/protocol/package.json"
        || normalized == "packages/protocol/tsconfig.json"
        || normalized == "scripts/launch-desktop.mjs"
}

#[cfg(debug_assertions)]
fn is_relevant_root_file(path: &str) -> bool {
    matches!(path, "package.json" | "package-lock.json")
}

#[cfg(debug_assertions)]
fn is_ignored_path(path: &str) -> bool {
    path.split('/').any(|part| {
        matches!(
            part,
            ".git"
                | ".agent_memory"
                | ".orchcode-agent-runtime"
                | ".hivo-agent-runtime"
                | "node_modules"
                | "dist"
                | "target"
                | "coverage"
                | "docs"
                | "tmp"
                | "test-results"
                | "tests"
                | "__tests__"
                | "gen"
        )
    }) || path.ends_with(".test.ts")
        || path.ends_with(".test.tsx")
        || path.ends_with(".spec.ts")
        || path.ends_with(".spec.tsx")
}

#[cfg(debug_assertions)]
fn spawn_dev_launcher() -> Result<(), std::io::Error> {
    let repo_root = dev_repo_root()?;

    #[cfg(target_os = "windows")]
    {
        let script = format!(
            "Start-Sleep -Seconds 3; Set-Location -LiteralPath '{}'; $env:HIVO_DEV_FRESH='1'; & npm.cmd run dev -- --fresh",
            escape_powershell_single_quotes(&repo_root.to_string_lossy())
        );
        Command::new("cmd")
            .args([
                "/C",
                "start",
                "",
                "powershell",
                "-NoProfile",
                "-WindowStyle",
                "Hidden",
                "-Command",
                &script,
            ])
            .spawn()?;
        return Ok(());
    }

    #[cfg(target_os = "macos")]
    {
        let script = format!(
            "sleep 2; cd '{}' && HIVO_DEV_FRESH=1 npm run dev -- --fresh",
            escape_shell_single_quotes(&repo_root.to_string_lossy())
        );
        Command::new("sh").args(["-lc", &script]).spawn()?;
        return Ok(());
    }

    #[cfg(all(unix, not(target_os = "macos")))]
    {
        let script = format!(
            "sleep 2; cd '{}' && HIVO_DEV_FRESH=1 npm run dev -- --fresh",
            escape_shell_single_quotes(&repo_root.to_string_lossy())
        );
        Command::new("sh").args(["-lc", &script]).spawn()?;
        return Ok(());
    }
}

#[cfg(debug_assertions)]
fn dev_repo_root() -> Result<PathBuf, std::io::Error> {
    let manifest_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    manifest_dir.join("..").join("..").join("..").canonicalize()
}

#[cfg(target_os = "windows")]
fn escape_powershell_single_quotes(value: &str) -> String {
    value.replace('\'', "''")
}

#[cfg(any(target_os = "macos", all(unix, not(target_os = "macos"))))]
fn escape_shell_single_quotes(value: &str) -> String {
    value.replace('\'', "'\"'\"'")
}

#[cfg(all(test, debug_assertions))]
mod tests {
    use super::{code_freshness_status, is_relevant_source_file};
    use chrono::{Duration, Utc};
    use std::fs;

    #[test]
    fn source_filter_includes_runtime_surfaces_and_excludes_non_runtime_files() {
        assert!(is_relevant_source_file(std::path::Path::new(
            "apps/desktop/src/app/App.tsx"
        )));
        assert!(is_relevant_source_file(std::path::Path::new(
            "apps/desktop/src-tauri/src/commands/system.rs"
        )));
        assert!(is_relevant_source_file(std::path::Path::new(
            "apps/agent-runtime/src/server.ts"
        )));
        assert!(is_relevant_source_file(std::path::Path::new(
            "packages/protocol/src/agent-runtime.ts"
        )));
        assert!(!is_relevant_source_file(std::path::Path::new(
            "apps/agent-runtime/src/tests/runtime.test.ts"
        )));
        assert!(!is_relevant_source_file(std::path::Path::new(
            "docs/README.md"
        )));
        assert!(!is_relevant_source_file(std::path::Path::new(
            "apps/desktop/dist/index.js"
        )));
    }

    #[test]
    fn freshness_reports_files_changed_after_desktop_or_runtime_started() {
        let root = std::env::temp_dir().join(format!("hivo-freshness-{}", uuid::Uuid::new_v4()));
        let source = root.join("apps/desktop/src/app/App.tsx");
        fs::create_dir_all(source.parent().expect("source parent")).expect("create source parent");
        fs::write(&source, "export const fresh = true;\n").expect("write source");

        let before_write = Utc::now() - Duration::seconds(2);
        let stale = code_freshness_status(&root, before_write, Some(&before_write.to_rfc3339()));
        assert_eq!(stale.status, "stale");
        assert_eq!(stale.stale_files, vec!["apps/desktop/src/app/App.tsx"]);

        let after_write = Utc::now() + Duration::seconds(2);
        let stale_runtime =
            code_freshness_status(&root, after_write, Some(&before_write.to_rfc3339()));
        assert_eq!(stale_runtime.status, "stale");
        let stale_desktop =
            code_freshness_status(&root, before_write, Some(&after_write.to_rfc3339()));
        assert_eq!(stale_desktop.status, "stale");
        let fresh = code_freshness_status(&root, after_write, Some(&after_write.to_rfc3339()));
        assert_eq!(fresh.status, "fresh");
        assert!(fresh.stale_files.is_empty());
        fs::remove_dir_all(root).expect("remove fixture");
    }
}


#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemResourceSnapshot {
    pub cpu_usage: f32,
    pub memory_used: u64,
    pub memory_total: u64,
    pub disk_used: u64,
    pub disk_total: u64,
    pub disk_mount: String,
}

static RESOURCE_SYSTEM: std::sync::OnceLock<std::sync::Mutex<sysinfo::System>> =
    std::sync::OnceLock::new();

fn resource_system() -> &'static std::sync::Mutex<sysinfo::System> {
    RESOURCE_SYSTEM.get_or_init(|| std::sync::Mutex::new(sysinfo::System::new_all()))
}

/// Live machine readings for the device strip. CPU usage is a delta between
/// polls, so the first call after launch can read 0; later calls are real.
#[tauri::command]
pub fn get_system_resource_snapshot() -> Result<SystemResourceSnapshot, String> {
    let mut system = resource_system()
        .lock()
        .map_err(|_| "resource monitor lock poisoned".to_string())?;
    system.refresh_all();
    // Docs-example pattern for 0.30: global Cpu handle, then Cpu::cpu_usage().
    let cpu_usage = system.global_cpu_info().cpu_usage();
    let memory_used = system.used_memory();
    let memory_total = system.total_memory();

    let disks = sysinfo::Disks::new_with_refreshed_list();
    let mut disk_used = 0u64;
    let mut disk_total = 0u64;
    let mut disk_mount = String::new();
    let mut best_total = 0u64;
    for disk in disks.list() {
        if disk.is_removable() {
            continue;
        }
        let total = disk.total_space();
        if total > best_total {
            best_total = total;
            disk_total = total;
            disk_used = total.saturating_sub(disk.available_space());
            disk_mount = disk.mount_point().to_string_lossy().to_string();
        }
    }
    if disk_total == 0 {
        if let Some(first) = disks.list().first() {
            disk_total = first.total_space();
            disk_used = first.total_space().saturating_sub(first.available_space());
            disk_mount = first.mount_point().to_string_lossy().to_string();
        }
    }

    Ok(SystemResourceSnapshot {
        cpu_usage,
        memory_used,
        memory_total,
        disk_used,
        disk_total,
        disk_mount,
    })
}

/// GPU readings. Every field is optional: a missing value means the sensor is
/// not available on this computer, never "0". Nothing is estimated.
#[derive(serde::Serialize, Default, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct GpuSnapshot {
    pub available: bool,
    pub name: Option<String>,
    /// Busiest engine, 0-100.
    pub usage: Option<f32>,
    pub vram_used: Option<u64>,
    pub vram_total: Option<u64>,
    /// "nvidia-smi" or "windows-counters".
    pub source: Option<String>,
}

fn run_hidden(program: &str, args: &[&str]) -> Option<String> {
    let mut command = Command::new(program);
    command.args(args);
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        // CREATE_NO_WINDOW: no console flash on every poll.
        command.creation_flags(0x0800_0000);
    }
    let output = command.output().ok()?;
    if !output.status.success() {
        return None;
    }
    Some(String::from_utf8_lossy(&output.stdout).to_string())
}

/// Parses one `nvidia-smi --query-gpu=name,utilization.gpu,memory.used,memory.total --format=csv,noheader,nounits` line.
fn parse_nvidia_smi(text: &str) -> Option<GpuSnapshot> {
    let line = text.lines().find(|l| !l.trim().is_empty())?;
    let parts: Vec<&str> = line.split(',').map(|p| p.trim()).collect();
    if parts.len() < 4 {
        return None;
    }
    let usage = parts[1].parse::<f32>().ok();
    let used_mib = parts[2].parse::<u64>().ok();
    let total_mib = parts[3].parse::<u64>().ok();
    if usage.is_none() && used_mib.is_none() {
        return None;
    }
    Some(GpuSnapshot {
        available: true,
        name: Some(parts[0].to_string()),
        usage: usage.map(|v| v.clamp(0.0, 100.0)),
        vram_used: used_mib.map(|v| v * 1024 * 1024),
        vram_total: total_mib.map(|v| v * 1024 * 1024),
        source: Some("nvidia-smi".to_string()),
    })
}

#[cfg_attr(not(target_os = "windows"), allow(dead_code))]
const GPU_COUNTER_SCRIPT: &str = r#"$ErrorActionPreference='Stop'
$r=@{name=$null;usage=$null;vramUsed=$null}
try{$r.name=(Get-CimInstance Win32_VideoController | Select-Object -First 1 -ExpandProperty Name)}catch{}
$s=(Get-Counter '\GPU Engine(*)\Utilization Percentage').CounterSamples
$g=@{}
foreach($x in $s){if($x.InstanceName -match 'engtype_(\w+)'){$k=$Matches[1];$g[$k]=[double]$g[$k]+$x.CookedValue}}
if($g.Count -gt 0){$r.usage=($g.Values|Measure-Object -Maximum).Maximum}
try{$r.vramUsed=(((Get-Counter '\GPU Adapter Memory(*)\Dedicated Usage').CounterSamples)|Measure-Object CookedValue -Sum).Sum}catch{}
$r|ConvertTo-Json -Compress"#;

#[cfg_attr(not(target_os = "windows"), allow(dead_code))]
fn parse_counter_json(text: &str) -> Option<GpuSnapshot> {
    let value: serde_json::Value = serde_json::from_str(text.trim()).ok()?;
    let usage = value.get("usage").and_then(|v| v.as_f64()).map(|v| (v as f32).clamp(0.0, 100.0));
    let vram_used = value.get("vramUsed").and_then(|v| v.as_f64()).filter(|v| *v >= 0.0).map(|v| v as u64);
    if usage.is_none() && vram_used.is_none() {
        return None;
    }
    Some(GpuSnapshot {
        available: true,
        name: value.get("name").and_then(|v| v.as_str()).map(|s| s.to_string()),
        usage,
        vram_used,
        vram_total: None,
        source: Some("windows-counters".to_string()),
    })
}

fn read_gpu_snapshot() -> GpuSnapshot {
    if let Some(text) = run_hidden(
        "nvidia-smi",
        &["--query-gpu=name,utilization.gpu,memory.used,memory.total", "--format=csv,noheader,nounits"],
    ) {
        if let Some(snapshot) = parse_nvidia_smi(&text) {
            return snapshot;
        }
    }
    #[cfg(target_os = "windows")]
    {
        if let Some(text) = run_hidden("powershell", &["-NoProfile", "-NonInteractive", "-Command", GPU_COUNTER_SCRIPT]) {
            if let Some(snapshot) = parse_counter_json(&text) {
                return snapshot;
            }
        }
    }
    GpuSnapshot::default()
}

/// Separate from the CPU/RAM snapshot because it starts a short-lived process
/// (about a second on Windows) and must never slow the fast poll.
#[tauri::command]
pub async fn get_gpu_snapshot() -> Result<GpuSnapshot, String> {
    tauri::async_runtime::spawn_blocking(read_gpu_snapshot)
        .await
        .map_err(|err| err.to_string())
}

#[cfg(test)]
mod gpu_tests {
    use super::*;

    #[test]
    fn parses_nvidia_smi_line() {
        let snap = parse_nvidia_smi("NVIDIA GeForce RTX 3060, 37, 2048, 12288\n").expect("parsed");
        assert_eq!(snap.usage, Some(37.0));
        assert_eq!(snap.vram_total, Some(12288 * 1024 * 1024));
        assert!(parse_nvidia_smi("No devices were found").is_none());
    }

    #[test]
    fn parses_counter_json_and_rejects_empty() {
        let snap = parse_counter_json("{\"name\":\"Intel UHD\",\"usage\":12.5,\"vramUsed\":104857600}").expect("parsed");
        assert_eq!(snap.usage, Some(12.5));
        assert_eq!(snap.vram_total, None);
        assert!(parse_counter_json("{\"name\":null,\"usage\":null,\"vramUsed\":null}").is_none());
    }
}

/// One row of a read-only folder listing. Only metadata: file contents are never read here.
#[derive(serde::Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct FsEntry {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    pub size: Option<u64>,
    pub modified_ms: Option<i64>,
}

#[derive(serde::Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct FsRoot {
    pub name: String,
    pub path: String,
    pub kind: String,
}

#[derive(serde::Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct FsListing {
    pub path: String,
    pub parent: Option<String>,
    pub entries: Vec<FsEntry>,
    pub truncated: bool,
}

const FS_LIST_LIMIT: usize = 2000;

/// Starting points for browsing: the user's own folders and, on Windows, the drive letters that exist.
#[tauri::command]
pub fn list_file_roots() -> Vec<FsRoot> {
    let mut roots: Vec<FsRoot> = Vec::new();
    let mut push = |name: &str, path: Option<PathBuf>, kind: &str| {
        if let Some(path) = path {
            if path.is_dir() {
                roots.push(FsRoot { name: name.to_string(), path: path.to_string_lossy().to_string(), kind: kind.to_string() });
            }
        }
    };
    push("Home", dirs_next::home_dir(), "home");
    push("Desktop", dirs_next::desktop_dir(), "folder");
    push("Documents", dirs_next::document_dir(), "folder");
    push("Downloads", dirs_next::download_dir(), "folder");
    push("Pictures", dirs_next::picture_dir(), "folder");
    #[cfg(target_os = "windows")]
    {
        for letter in b'A'..=b'Z' {
            let drive = format!("{}:\\", letter as char);
            let path = PathBuf::from(&drive);
            if path.is_dir() {
                roots.push(FsRoot { name: drive.clone(), path: drive, kind: "drive".to_string() });
            }
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        push("/", Some(PathBuf::from("/")), "drive");
    }
    roots
}

/// Read-only directory listing. Unreadable folders return an error string the UI shows inline.
#[tauri::command]
pub fn list_directory(path: String) -> Result<FsListing, String> {
    let dir = PathBuf::from(&path);
    if !dir.is_absolute() {
        return Err("Only absolute folder paths can be listed.".to_string());
    }
    let reader = std::fs::read_dir(&dir).map_err(|err| format!("{}: {}", dir.display(), err))?;
    let mut entries: Vec<FsEntry> = Vec::new();
    let mut truncated = false;
    for item in reader {
        let Ok(item) = item else { continue };
        if entries.len() >= FS_LIST_LIMIT {
            truncated = true;
            break;
        }
        // symlink_metadata: do not follow links out of the listed folder.
        let Ok(meta) = std::fs::symlink_metadata(item.path()) else { continue };
        let is_dir = meta.is_dir();
        let modified_ms = meta
            .modified()
            .ok()
            .and_then(|time| time.duration_since(std::time::UNIX_EPOCH).ok())
            .map(|d| d.as_millis() as i64);
        entries.push(FsEntry {
            name: item.file_name().to_string_lossy().to_string(),
            path: item.path().to_string_lossy().to_string(),
            is_dir,
            size: if is_dir { None } else { Some(meta.len()) },
            modified_ms,
        });
    }
    entries.sort_by(|a, b| b.is_dir.cmp(&a.is_dir).then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase())));
    Ok(FsListing {
        path: dir.to_string_lossy().to_string(),
        parent: dir.parent().map(|p| p.to_string_lossy().to_string()),
        entries,
        truncated,
    })
}
