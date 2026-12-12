use serde_json::Value;
use std::path::PathBuf;
use std::time::Duration;

fn registry_path() -> PathBuf {
    dirs_next::data_local_dir().unwrap_or_else(std::env::temp_dir)
        .join("HivoStudio").join("chat-lock-v1.json")
}
fn runtime_url() -> String {
    std::env::var("HIVO_AGENT_RUNTIME_URL")
        .or_else(|_| std::env::var("ORCHCODE_AGENT_RUNTIME_URL"))
        .or_else(|_| std::env::var("VITE_AGENT_RUNTIME_URL"))
        .unwrap_or_else(|_| "http://127.0.0.1:4317".to_string())
        .trim_end_matches('/').to_string()
}
fn protected(id: &str) -> Result<bool, String> {
    let text = match std::fs::read_to_string(registry_path()) {
        Ok(text) => text,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(false),
        Err(_) => return Err("Chat protection registry is unreadable.".into()),
    };
    let record: Value = serde_json::from_str(&text).map_err(|_| "Chat protection registry is invalid.".to_string())?;
    if record.get("version").and_then(Value::as_u64) != Some(1) {
        return Err("Chat protection registry version is invalid.".into());
    }
    let ids = record.get("protectedIds").and_then(Value::as_array)
        .ok_or_else(|| "Chat protection registry is invalid.".to_string())?;
    if ids.iter().any(|v| !v.is_string()) { return Err("Chat protection registry is invalid.".into()); }
    Ok(ids.iter().any(|v| v.as_str() == Some(id)))
}

/// The saved SQLite snapshot must not become an offline bypass for a protected chat.
pub async fn ensure_chat_access(id: &str) -> Result<(), String> {
    if !protected(id)? { return Ok(()); }
    if !desktop_is_unlocked() { return Err("Protected chat is locked.".into()); }
    if id.is_empty() || id.len() > 128 || !id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-') {
        return Err("Invalid chat ID.".into());
    }
    let client = reqwest::Client::builder().timeout(Duration::from_secs(2)).build()
        .map_err(|_| "Chat protection is unavailable.".to_string())?;
    let response = client.get(format!("{}/chat-lock/access/{}", runtime_url(), id)).send().await
        .map_err(|_| "Protected chat is locked; start Hivo's runtime to unlock it.".to_string())?;
    if !response.status().is_success() { return Err("Protected chat is locked.".into()); }
    let body: Value = response.json().await.map_err(|_| "Chat protection is unavailable.".to_string())?;
    if body.get("allowed").and_then(Value::as_bool) != Some(true) || body.get("protected").and_then(Value::as_bool) != Some(true) { return Err("Protected chat is locked.".into()); }
    Ok(())
}

#[cfg(windows)]
fn desktop_is_unlocked() -> bool {
    use std::ffi::c_void;
    #[link(name = "user32")]
    extern "system" {
        fn OpenInputDesktop(flags: u32, inherit: i32, access: u32) -> *mut c_void;
        fn GetUserObjectInformationW(handle: *mut c_void, index: i32, info: *mut c_void, len: u32, needed: *mut u32) -> i32;
        fn CloseDesktop(handle: *mut c_void) -> i32;
    }
    // DESKTOP_READOBJECTS, UOI_NAME. Do not switch desktops or request write access.
    unsafe {
        let handle = OpenInputDesktop(0, 0, 0x0001);
        if handle.is_null() { return false; }
        let mut name = [0u16; 128];
        let mut needed = 0u32;
        let ok = GetUserObjectInformationW(handle, 2, name.as_mut_ptr().cast(), 256, &mut needed) != 0;
        CloseDesktop(handle);
        let len = name.iter().position(|v| *v == 0).unwrap_or(name.len());
        ok && String::from_utf16_lossy(&name[..len]).eq_ignore_ascii_case("Default")
    }
}
#[cfg(not(windows))]
fn desktop_is_unlocked() -> bool { true }

/// Revoke the shared runtime grant when Windows leaves its interactive desktop or resumes after sleep.
#[cfg(windows)]
pub fn start_windows_monitor() {
    std::thread::spawn(|| {
        let mut last = std::time::SystemTime::now();
        let mut pending = false;
        
        loop {
            std::thread::sleep(Duration::from_millis(750));
            let now = std::time::SystemTime::now();
            let gap = now.duration_since(last).map(|v| v > Duration::from_secs(4)).unwrap_or(true);
            last = now;
            let unlocked = desktop_is_unlocked();
            if gap || !unlocked { pending = true; }
            if pending {
                pending = !tauri::async_runtime::block_on(async {
                    let Ok(client) = reqwest::Client::builder().timeout(Duration::from_secs(2)).build() else { return false; };
                    client.post(format!("{}/chat-lock/action", runtime_url()))
                        .json(&serde_json::json!({"action":"relock"})).send().await
                        .map(|r| r.status().is_success()).unwrap_or(false)
                });
            }
        }
    });
}
#[cfg(not(windows))]
pub fn start_windows_monitor() {}
