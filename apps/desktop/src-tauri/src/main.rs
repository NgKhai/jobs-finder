#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
use serde_json::{json, Value};
use std::{
    io::{BufRead, BufReader, Write},
    os::windows::process::CommandExt,
    process::{ChildStdin, Command, Stdio},
    sync::{
        atomic::{AtomicU64, Ordering},
        Arc, Mutex,
    },
};
use tauri::{
    menu::MenuBuilder,
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Manager, State,
};
use tauri_plugin_notification::NotificationExt;

struct Agent {
    root: std::path::PathBuf,
    input: Mutex<ChildStdin>,
    state: Arc<Mutex<Value>>,
    sequence: AtomicU64,
}
impl Agent {
    fn send(&self, action: &str) -> Result<(), String> {
        let request = json!({"version":1,"requestId":self.sequence.fetch_add(1,Ordering::Relaxed),"action":action});
        writeln!(self.input.lock().unwrap(), "{}", request)
            .map_err(|_| "Worker disconnected".to_string())
    }
}
fn open(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}
fn dashboard(run: Option<&str>) {
    let suffix = run
        .filter(|id| id.len() == 36 && id.bytes().all(|b| b.is_ascii_hexdigit() || b == b'-'))
        .map(|id| format!("?runId={id}"))
        .unwrap_or_default();
    let _ = Command::new("explorer.exe")
        .arg(format!(
            "https://jobs-finder-production.nguyenkhai147000.workers.dev/app/discover{suffix}"
        ))
        .spawn();
}
fn workspace() -> std::io::Result<std::path::PathBuf> {
    #[cfg(debug_assertions)]
    return Ok(std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
        .ancestors()
        .nth(3)
        .unwrap()
        .into());
    #[cfg(not(debug_assertions))]
    {
        use std::{fs, io, path::PathBuf};
        let home = PathBuf::from(std::env::var_os("LOCALAPPDATA").ok_or(io::ErrorKind::NotFound)?)
            .join("JobsFinder");
        let pointer = home.join("workspace.txt");
        if pointer.try_exists()? {
            let root = PathBuf::from(fs::read_to_string(pointer)?.trim());
            if !root.is_absolute() || !root.join("data/agent.sqlite").is_file() {
                return Err(io::Error::new(
                    io::ErrorKind::InvalidInput,
                    "Invalid JobsFinder workspace.txt",
                ));
            }
            return Ok(root);
        }
        let root = home.join("workspace");
        fs::create_dir_all(root.join("data"))?;
        for (path, sample) in [
            (
                "email.example.json",
                include_str!("../../../../email.example.json"),
            ),
            (
                "boards.example.json",
                include_str!("../../../../boards.example.json"),
            ),
            (
                "groups.example.json",
                include_str!("../../../../groups.example.json"),
            ),
            (
                "data/profile.example.json",
                include_str!("../../../../profile.example.json"),
            ),
        ] {
            if !root.join(path).try_exists()? {
                fs::write(root.join(path), sample)?;
            }
        }
        Ok(root)
    }
}
#[tauri::command]
fn agent(app: AppHandle, worker: State<'_, Agent>, action: &str) -> Result<Value, String> {
    match action {
        "status" => {}
        "background" => {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.hide();
            }
        }
        "dashboard" => dashboard(None),
        "run_dashboard" => dashboard(worker.state.lock().unwrap()["runId"].as_str()),
        "folder" => {
            Command::new("explorer.exe")
                .arg(&worker.root)
                .spawn()
                .map_err(|_| "Cannot open workspace")?;
        }
        "results" => {
            let path = worker.root.join("data").join("agent-report.json");
            if path.is_file() {
                Command::new("explorer.exe")
                    .arg("/select,")
                    .arg(path)
                    .spawn()
                    .map_err(|_| "Cannot open results")?;
            }
        }
        "pair" | "confirm" | "disconnect" | "sync" | "start" | "login" | "deep" | "stop"
        | "gmail-connect" | "gmail-disconnect" | "pause" | "resume" | "check" | "quit" => worker.send(action)?,
        _ => return Err("Invalid action".into()),
    }
    Ok(worker.state.lock().unwrap().clone())
}
fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| open(app)))
        .plugin(tauri_plugin_notification::init())
        .setup(|app| {
            let root = workspace()?;
            let runtime = std::env::current_exe()?.parent().unwrap().to_owned();
            let mut child = Command::new(runtime.join("jobs-node.exe"))
                .creation_flags(0x08000000)
                .current_dir(&root)
                .arg(runtime.join("runtime/apps/worker/sidecar.ts"))
                .stdin(Stdio::piped())
                .stdout(Stdio::piped())
                .spawn()?;
            let stdout = child.stdout.take().unwrap();
            let state = Arc::new(Mutex::new(json!({"phase":"Starting"})));
            app.manage(Agent {
                root,
                input: Mutex::new(child.stdin.take().unwrap()),
                state: state.clone(),
                sequence: AtomicU64::new(1),
            });
            let handle = app.handle().clone();
            std::thread::spawn(move || {
                for line in BufReader::new(stdout).lines().map_while(Result::ok) {
                    let Ok(event) = serde_json::from_str::<Value>(&line) else {
                        continue;
                    };
                    if event["version"] != 1 || !event["requestId"].is_u64() {
                        continue;
                    }
                    *state.lock().unwrap() = event.clone();
                    if event["finished"] == true && event["runId"] != "" {
                        let ok = event["phase"] == "Completed";
                        if !ok || event["fresh"] != 0 || event["analyzed"] != 0 {
                            let body = format!(
                                "{} new · {} roles · {} strong/review · {} pending",
                                event["fresh"], event["roles"], event["matches"], event["pending"]
                            );
                            let _ = handle
                                .notification()
                                .builder()
                                .title(format!(
                                    "Jobs Finder · {}",
                                    event["phase"].as_str().unwrap_or("Done")
                                ))
                                .body(body)
                                .show();
                        }
                        if ok {
                            if let Some(w) = handle.get_webview_window("main") {
                                let _ = w.hide();
                            }
                        }
                    }
                }
                let status = child.wait();
                if status.is_ok_and(|s| s.success()) {
                    handle.exit(0)
                } else {
                    *state.lock().unwrap() = json!({"phase":"Worker disconnected"});
                    open(&handle);
                }
            });
            let menu = MenuBuilder::new(app)
                .text("open", "Open")
                .text("start", "Find Jobs")
                .text("toggle", "Pause / Resume")
                .text("dashboard", "Open Dashboard")
                .text("settings", "Settings")
                .separator()
                .text("quit", "Quit")
                .build()?;
            TrayIconBuilder::new()
                .icon(app.default_window_icon().unwrap().clone())
                .tooltip("Jobs Finder")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        open(tray.app_handle())
                    }
                })
                .on_menu_event(|app, event| {
                    let worker = app.state::<Agent>();
                    match event.id().as_ref() {
                        "open" => open(app),
                        "settings" => {
                            open(app);
                            if let Some(w) = app.get_webview_window("main") {
                                let _ = w.eval("location.hash='settings'");
                            }
                        }
                        "dashboard" => dashboard(None),
                        "toggle" => {
                            let paused = worker.state.lock().unwrap()["phase"] == "Paused";
                            let _ = worker.send(if paused { "resume" } else { "pause" });
                        }
                        "start" => {
                            open(app);
                            let _ = worker.send("start");
                        }
                        "quit" => {
                            if worker.send("quit").is_err() {
                                app.exit(0)
                            }
                        }
                        _ => {}
                    }
                })
                .build(app)?;
            Ok(())
        })
        .on_window_event(|w, e| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = e {
                api.prevent_close();
                let _ = w.hide();
            }
        })
        .invoke_handler(tauri::generate_handler![agent])
        .run(tauri::generate_context!())
        .expect("Failed to start Jobs Finder")
}
