use crate::models::{CommandResult, CommandRisk, RuntimeCommandExecutionResponse, SafetySettingsInput};
use crate::services::command_policy::CommandPolicyService;
use crate::AppState;
use serde_json::{json, Value};
use std::path::Path;
use std::time::Duration;
use std::sync::Arc;
use tauri::State;

#[tauri::command]
pub fn run_workspace_command(
    command: String,
    safety_settings: Option<SafetySettingsInput>,
    state: State<'_, Arc<AppState>>,
) -> Result<CommandResult, String> {
    let (workspace_path, cwd) = {
        let workspace = state
            .workspace
            .lock()
            .map_err(|_| "Workspace lock poisoned".to_string())?;
        let workspace_path = workspace.workspace_path()?;
        let cwd = workspace.ensure_command_cwd(None)?;
        (workspace_path, cwd)
    };
    let mut result = state
        .terminal
        .run_command(&command, &cwd, &workspace_path, safety_settings);
    if let Some(provenance) = result.provenance.as_mut() {
        provenance.source = "user".to_string();
        provenance.trigger = "manual".to_string();
        provenance.requested_by = Some("user".to_string());
    }
    Ok(result)
}

#[tauri::command]
pub async fn execute_approved_command(
    session_id: String,
    request_id: String,
    command: String,
    auto_run: Option<bool>,
    safety_settings: Option<SafetySettingsInput>,
    session_token: Option<String>,
    execution_mode: Option<String>,
    readiness_port: Option<u16>,
    state: State<'_, Arc<AppState>>,
) -> Result<RuntimeCommandExecutionResponse, String> {
    let auto_run = auto_run.unwrap_or(false);
    let (workspace_path, cwd) = {
        let workspace = state
            .workspace
            .lock()
            .map_err(|_| "Workspace lock poisoned".to_string())?;
        let workspace_path = workspace.workspace_path()?;
        let cwd = workspace.ensure_command_cwd(None)?;
        (workspace_path, cwd)
    };
    // A previous claim is irreversible even if the result POST failed. The
    // caller may only retry delivery of the saved result, NEVER the process.
    {
        let db = state.db.lock().map_err(|_| "Database lock poisoned".to_string())?;
        if db.command_execution_claim_exists(&session_id, &request_id)
            .map_err(|err| format!("Cannot inspect durable command claim: {err}"))?
        {
            return Err(format!("command_execution_already_claimed: {session_id}/{request_id}. Reconcile the saved Rust result; do not re-execute."));
        }
    }
    authorize_runtime_command_before_execution(
        &session_id, &request_id, &command, &workspace_path, &cwd,
        auto_run, execution_mode.as_deref(), readiness_port,
        safety_settings.as_ref(), session_token.as_deref(),
    ).await?;
    {
        let db = state.db.lock().map_err(|_| "Database lock poisoned".to_string())?;
        if !db.try_claim_command_execution(&session_id, &request_id, &command, &cwd.to_string_lossy())
            .map_err(|err| format!("Cannot persist command claim; refusing to execute: {err}"))?
        {
            return Err(format!("command_execution_already_claimed: {session_id}/{request_id}. Reconcile the saved Rust result; do not re-execute."));
        }
    }
    // Only after authenticated request validation AND a durable, exclusive
    // SQLite claim may Rust start a child process.
    let safety_settings = safety_settings.map(|mut settings| {
        settings.approval_granted = Some(true);
        settings
    });
    let mut result = state
        .terminal
        .run_command_with_execution_mode(&command, &cwd, &workspace_path, safety_settings, execution_mode.as_deref(), readiness_port);
    if let Some(provenance) = result.provenance.as_mut() {
        provenance.source = "agent".to_string();
        provenance.trigger = if auto_run {
            "auto_approved".to_string()
        } else {
            "manual".to_string()
        };
        provenance.requested_by = Some("agent".to_string());
        provenance.session_id = Some(session_id.clone());
        provenance.request_id = Some(request_id.clone());
        provenance.approval_source = Some(if auto_run {
            "auto".to_string()
        } else {
            "manual".to_string()
        });
        provenance.output_summary = result.message.clone();
    }
    if let Some(job) = result.background_job.as_mut() {
        job.request_id = Some(request_id.clone());
        job.session_id = session_id.clone();
    }
    let event_type = match result.status.as_str() {
        "running" | "executing" => "runtime.command.started",
        "failed" => "runtime.command.failed",
        "blocked" | "approval_required" => "runtime.command.blocked",
        _ => "runtime.command.completed",
    };
    let payload = json!({
        "requestId": request_id,
        "command": command,
        "result": result.clone(),
        "execution": {
            "id": format!("exec_{}", uuid::Uuid::new_v4()),
            "sessionId": session_id,
            "requestId": request_id,
            "autoRun": auto_run,
            "command": command,
            "cwd": result.cwd,
            "risk": result.risk,
            "status": result.status,
            "exitCode": result.exit_code,
            "stdout": result.stdout,
            "stderr": result.stderr,
            "message": result.message,
            "diagnosis": result.diagnosis,
            "provenance": result.provenance,
            "backgroundJob": result.background_job,
            "createdAt": chrono::Utc::now().to_rfc3339()
        }
    });
    {
        let db = state
            .db
            .lock()
            .map_err(|_| "Database lock poisoned".to_string())?;
        // Rust-authoritative event evidence must exist before a saved result
        // becomes eligible for result-only redelivery to the Runtime. If event
        // persistence fails, keep the exclusive claim but do not surface a
        // deliverable result or re-execute the process.
        db.append_authoritative_session_event(&session_id, event_type, &payload.to_string())
            .map_err(|err| format!("Failed to persist command result event: {err}"))?;
        db.store_claimed_command_result(
            &session_id, &request_id, &command, &cwd.to_string_lossy(),
            &json!({ "autoRun": auto_run, "result": result }).to_string(),
        ).map_err(|err| format!("Failed to persist recoverable command result: {err}"))?;
    }

    let updated_session = post_runtime_command_result(
        &session_id,
        &request_id,
        &command,
        auto_run,
        &result,
        session_token.as_deref(),
    )
    .await?;

    Ok(RuntimeCommandExecutionResponse {
        result,
        updated_session,
    })
}

/// Explicit result-only reconciliation. It NEVER calls the terminal service.
/// A claim without a stored result might still be executing, or could have
/// been interrupted by a crash; neither situation authorizes a replay.
#[tauri::command]
pub async fn reconcile_approved_command_result(
    session_id: String,
    request_id: String,
    session_token: Option<String>,
    state: State<'_, Arc<AppState>>,
) -> Result<RuntimeCommandExecutionResponse, String> {
    let persisted = {
        let db = state.db.lock().map_err(|_| "Database lock poisoned".to_string())?;
        db.claimed_command_result(&session_id, &request_id)
            .map_err(|err| format!("Failed to inspect authoritative result: {err}"))?
            .ok_or_else(|| "command_reconciliation_required: no saved result for this request; Rust will not execute it again.".to_string())?
    };
    let saved: Value = serde_json::from_str(&persisted)
        .map_err(|_| "Corrupt persisted command result. Manual reconciliation required.".to_string())?;
    let result: CommandResult = serde_json::from_value(saved.get("result").cloned().unwrap_or(Value::Null))
        .map_err(|_| "Invalid persisted command result. Manual reconciliation required.".to_string())?;
    let auto_run = saved.get("autoRun").and_then(Value::as_bool).unwrap_or(false);
    let updated_session = post_runtime_command_result(
        &session_id, &request_id, &result.command, auto_run, &result,
        session_token.as_deref(),
    ).await?;
    Ok(RuntimeCommandExecutionResponse { result, updated_session })
}

fn safe_runtime_path_segment(value: &str) -> bool {
    !value.is_empty() && value.len() <= 160
        && value.bytes().all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'_' | b'-'))
}

fn validate_runtime_command_authorization(
    session: &Value, session_id: &str, request_id: &str, command: &str,
    workspace_path: &Path, cwd: &Path, auto_run: bool,
    execution_mode: Option<&str>, readiness_port: Option<u16>,
    safety_settings: Option<&SafetySettingsInput>,
) -> Result<(), String> {
    if session.get("id").and_then(Value::as_str) != Some(session_id) {
        return Err("command_authorization_session_mismatch".to_string());
    }
    if matches!(session.get("status").and_then(Value::as_str), Some("completed" | "blocked" | "failed" | "failed_provider" | "expired")) {
        return Err("command_authorization_session_terminal".to_string());
    }
    let session_workspace = session.get("workspacePath").and_then(Value::as_str)
        .ok_or("command_authorization_missing_workspace")?;
    if std::fs::canonicalize(session_workspace).ok().as_deref() != Some(workspace_path) {
        return Err("command_authorization_workspace_mismatch".to_string());
    }
    let request = session.get("commandRequests").and_then(Value::as_array)
        .and_then(|requests| requests.iter().find(|item| item.get("id").and_then(Value::as_str) == Some(request_id)))
        .ok_or("command_authorization_request_not_found")?;
    if request.get("sessionId").and_then(Value::as_str) != Some(session_id) {
        return Err("command_authorization_request_session_mismatch".to_string());
    }
    if request.get("command").and_then(Value::as_str) != Some(command) || command.trim().is_empty() {
        return Err("command_authorization_command_mismatch".to_string());
    }
    let approved_cwd = request.get("cwd").and_then(Value::as_str)
        .ok_or("command_authorization_missing_cwd")?;
    if std::fs::canonicalize(approved_cwd).ok().as_deref() != Some(cwd) {
        return Err("command_authorization_cwd_mismatch".to_string());
    }
    if request.get("executionMode").and_then(Value::as_str) != execution_mode {
        return Err("command_authorization_execution_mode_mismatch".to_string());
    }
    if request.get("readinessPort").and_then(Value::as_u64) != readiness_port.map(u64::from) {
        return Err("command_authorization_readiness_port_mismatch".to_string());
    }
    let status = request.get("status").and_then(Value::as_str);
    if !matches!(status, Some("requested" | "approved")) {
        return Err("command_authorization_request_not_runnable".to_string());
    }
    if !auto_run && status != Some("approved") {
        return Err("command_authorization_manual_approval_required".to_string());
    }
    if auto_run {
        let profile = session.get("accessProfile").and_then(Value::as_str);
        if !matches!(profile, Some("bounded_autonomy" | "auto_review" | "full_access")) {
            return Err("command_authorization_auto_run_not_permitted".to_string());
        }
        // The provider's request risk is NOT permission to bypass Rust policy.
        // Compute the effective risk again using the final Rust policy engine.
        let effective_risk = CommandPolicyService::analyze_with_service_intent(
            command, workspace_path, execution_mode == Some("service"),
        ).risk;
        let request_risk = request.get("risk").and_then(Value::as_str);
        match effective_risk {
            CommandRisk::Safe if request_risk == Some("safe") => (),
            CommandRisk::Medium if matches!(profile, Some("auto_review" | "full_access"))
                && safety_settings.and_then(|settings| settings.auto_run_medium_commands) == Some(true)
                && matches!(request_risk, Some("safe" | "medium")) => (),
            _ => return Err("command_authorization_auto_run_risk_not_permitted".to_string()),
        }
    }
    Ok(())
}

async fn authorize_runtime_command_before_execution(
    session_id: &str, request_id: &str, command: &str,
    workspace_path: &Path, cwd: &Path, auto_run: bool,
    execution_mode: Option<&str>, readiness_port: Option<u16>,
    safety_settings: Option<&SafetySettingsInput>, session_token: Option<&str>,
) -> Result<(), String> {
    if !safe_runtime_path_segment(session_id) || !safe_runtime_path_segment(request_id) {
        return Err("command_authorization_invalid_request_identifier".to_string());
    }
    let token = session_token.filter(|value| !value.trim().is_empty())
        .ok_or("command_authorization_missing_session_token")?;
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(8)).build()
        .map_err(|err| format!("command_authorization_http_client_error: {err}"))?;
    let url = format!("{}/sessions/{}", runtime_base_url(), session_id);
    let response = client.get(url).header("x-hivo-session-token", token).send().await
        .map_err(|err| format!("command_authorization_runtime_unavailable: {err}"))?;
    if !response.status().is_success() {
        return Err(format!("command_authorization_runtime_rejected: {}", response.status()));
    }
    let session: Value = response.json().await
        .map_err(|err| format!("command_authorization_invalid_runtime_session: {err}"))?;
    validate_runtime_command_authorization(
        &session, session_id, request_id, command,
        workspace_path, cwd, auto_run, execution_mode,
        readiness_port, safety_settings,
    )
}

fn runtime_base_url() -> String {
    std::env::var("HIVO_AGENT_RUNTIME_URL")
        .or_else(|_| std::env::var("ORCHCODE_AGENT_RUNTIME_URL"))
        .or_else(|_| std::env::var("VITE_AGENT_RUNTIME_URL"))
        .unwrap_or_else(|_| "http://127.0.0.1:4317".to_string())
        .trim_end_matches('/').to_string()
}

async fn post_runtime_command_result(
    session_id: &str,
    request_id: &str,
    command: &str,
    auto_run: bool,
    result: &CommandResult,
    session_token: Option<&str>,
) -> Result<serde_json::Value, String> {
    let client = reqwest::Client::new();
    let runtime_base = runtime_base_url();
    let url = format!(
        "{}/sessions/{}/commands/{}/result",
        runtime_base.trim_end_matches('/'),
        session_id,
        request_id
    );
    let mut request = client.post(url).json(&json!({
        "command": command,
        "cwd": result.cwd,
        "risk": result.risk,
        "status": result.status,
        "exitCode": result.exit_code,
        "stdout": result.stdout,
        "stderr": result.stderr,
        "message": result.message,
        "diagnosis": result.diagnosis,
        "autoRun": auto_run,
        "provenance": result.provenance,
        "backgroundJob": result.background_job
    }));
    if let Some(token) = session_token {
        request = request.header("x-hivo-session-token", token);
    }
    let response = request
        .send()
        .await
        .map_err(|err| format!("Failed to report command result to runtime: {err}"))?;
    if !response.status().is_success() {
        let body = response
            .text()
            .await
            .unwrap_or_else(|_| "Runtime rejected the command result.".to_string());
        return Err(format!("Runtime rejected command result: {body}"));
    }
    response
        .json::<serde_json::Value>()
        .await
        .map_err(|err| format!("Failed to decode runtime session payload: {err}"))
}


#[cfg(test)]
mod tests {
    use super::*;

    fn create_fixture() -> (std::path::PathBuf, Value) {
        let cwd = std::env::temp_dir().join(format!("hivo-terminal-auth-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&cwd).expect("fixture directory");
        let cwd = std::fs::canonicalize(cwd).expect("canonical fixture");
        let session = json!({
            "id": "session_1",
            "workspacePath": cwd,
            "accessProfile": "full_access",
            "commandRequests": [{
                "id": "cmd_1", "sessionId": "session_1", "command": "git status",
                "cwd": cwd, "risk": "safe", "status": "requested"
            }]
        });
        (cwd, session)
    }

    fn validate(session: &Value, cwd: &Path, command: &str) -> Result<(), String> {
        validate_runtime_command_authorization(
            session, "session_1", "cmd_1", command, cwd, cwd, true,
            None, None, None,
        )
    }

    #[test]
    fn authenticated_request_must_match_actual_command_workspace_and_cwd() {
        let (cwd, mut session) = create_fixture();
        assert!(validate(&session, &cwd, "git status").is_ok());
        assert_eq!(validate(&session, &cwd, "git status --invented").unwrap_err(), "command_authorization_command_mismatch");
        session["workspacePath"] = json!("nonexistent_workspace");
        assert_eq!(validate(&session, &cwd, "git status").unwrap_err(), "command_authorization_workspace_mismatch");
        session["workspacePath"] = json!(cwd);
        session["commandRequests"][0]["cwd"] = json!("nonexistent_cwd");
        assert_eq!(validate(&session, &cwd, "git status").unwrap_err(), "command_authorization_cwd_mismatch");
        let _ = std::fs::remove_dir_all(cwd);
    }

    #[test]
    fn denies_unknown_blocked_or_changed_request_or_service_details() {
        let (cwd, mut session) = create_fixture();
        session["commandRequests"][0]["status"] = json!("blocked");
        assert_eq!(validate(&session, &cwd, "git status").unwrap_err(), "command_authorization_request_not_runnable");
        session["commandRequests"][0]["status"] = json!("requested");
        session["status"] = json!("completed");
        assert_eq!(validate(&session, &cwd, "git status").unwrap_err(), "command_authorization_session_terminal");
        session["status"] = json!("blocked");
        assert_eq!(validate(&session, &cwd, "git status").unwrap_err(), "command_authorization_session_terminal");
        session["status"] = json!("running");
        session["commandRequests"][0]["id"] = json!("other_id");
        assert_eq!(validate(&session, &cwd, "git status").unwrap_err(), "command_authorization_request_not_found");
        session["commandRequests"][0]["id"] = json!("cmd_1");
        assert_eq!(validate_runtime_command_authorization(
            &session, "session_1", "cmd_1", "git status", &cwd, &cwd, true,
            Some("service"), Some(8501), None,
        ).unwrap_err(), "command_authorization_execution_mode_mismatch");
        session["commandRequests"][0]["executionMode"] = json!("service");
        assert_eq!(validate_runtime_command_authorization(
            &session, "session_1", "cmd_1", "git status", &cwd, &cwd, true,
            Some("service"), Some(8501), None,
        ).unwrap_err(), "command_authorization_readiness_port_mismatch");
        let _ = std::fs::remove_dir_all(cwd);
    }

    #[test]
    fn automatic_risky_execution_requires_active_autonomy_and_medium_opt_in() {
        let (cwd, mut session) = create_fixture();
        session["accessProfile"] = json!("manual");
        assert_eq!(validate(&session, &cwd, "git status").unwrap_err(), "command_authorization_auto_run_not_permitted");
        session["accessProfile"] = json!("full_access");
        session["commandRequests"][0]["risk"] = json!("dangerous");
        assert_eq!(validate(&session, &cwd, "git status").unwrap_err(), "command_authorization_auto_run_risk_not_permitted");
        session["commandRequests"][0]["risk"] = json!("medium");
        assert_eq!(validate(&session, &cwd, "git status").unwrap_err(), "command_authorization_auto_run_risk_not_permitted");
        // Provider says safe but Rust classifies this command as dangerous.
        session["commandRequests"][0]["risk"] = json!("safe");
        session["commandRequests"][0]["command"] = json!("rm -rf .");
        assert_eq!(validate(&session, &cwd, "rm -rf .").unwrap_err(), "command_authorization_auto_run_risk_not_permitted");
        let _ = std::fs::remove_dir_all(cwd);
    }

    #[test]
    fn manual_command_must_be_explicitly_approved_by_runtime() {
        let (cwd, mut session) = create_fixture();
        assert_eq!(validate_runtime_command_authorization(
            &session, "session_1", "cmd_1", "git status", &cwd, &cwd,
            false, None, None, None,
        ).unwrap_err(), "command_authorization_manual_approval_required");
        session["commandRequests"][0]["status"] = json!("approved");
        assert!(validate_runtime_command_authorization(
            &session, "session_1", "cmd_1", "git status", &cwd, &cwd,
            false, None, None, None,
        ).is_ok());
        let _ = std::fs::remove_dir_all(cwd);
    }

    #[test]
    fn runtime_url_segments_reject_route_injection() {
        assert!(safe_runtime_path_segment("cmd_32d6c0f2-abc"));
        assert!(!safe_runtime_path_segment("../sessions/other"));
        assert!(!safe_runtime_path_segment("cmd?steal=true"));
        assert!(!safe_runtime_path_segment(""));
    }
}
