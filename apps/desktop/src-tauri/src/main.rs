use tauri_plugin_shell::ShellExt;

#[tauri::command]
async fn check_runtime(app: tauri::AppHandle) -> Result<String, String> {
    let command = app.shell().sidecar("jobs-node").map_err(|e| e.to_string())?;
    let result = command.arg("--version").output().await.map_err(|e| e.to_string())?;
    if !result.status.success() {
        return Err("Sidecar unavailable".into());
    }
    Ok(String::from_utf8_lossy(&result.stdout).trim().to_owned())
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .invoke_handler(tauri::generate_handler![check_runtime])
        .run(tauri::generate_context!())
        .expect("Failed to start Jobs Finder");
}
