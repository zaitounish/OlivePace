#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod oauth;
mod vault;

use serde::Deserialize;
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Mutex,
};
use tauri::{
    menu::MenuBuilder,
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    utils::config::BackgroundThrottlingPolicy,
    webview::NewWindowResponse,
    AppHandle, Emitter, LogicalSize, Manager, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder,
    WindowEvent,
};
use tauri_plugin_autostart::ManagerExt as _;
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};
use tauri_plugin_notification::{NotificationExt, PermissionState};

type HostResult<T> = Result<T, &'static str>;

#[derive(Clone, Default, Deserialize)]
#[serde(deny_unknown_fields)]
struct Options {
    tray: bool,
    startup: bool,
    toggle: String,
    focus: String,
    floating: String,
    #[serde(default)]
    add: String,
    #[serde(default, rename = "panelStyle")]
    _panel_style: Option<String>,
}

#[derive(Default)]
struct Host {
    options: Mutex<Options>,
    tray: AtomicBool,
    quitting: AtomicBool,
}

fn local_page(url: &Url, file: &str) -> bool {
    let local = matches!(
        (url.scheme(), url.host_str()),
        ("tauri", Some("localhost")) | ("http" | "https", Some("tauri.localhost"))
    );
    local
        && url.port().is_none()
        && url.query().is_none()
        && (url.path() == file || (file == "/index.html" && url.path() == "/"))
}

fn dashboard(window: &WebviewWindow) -> HostResult<()> {
    if window.label() != "main" {
        return Err("Dashboard only");
    }
    Ok(())
}

fn restore(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

fn request_exit(app: &AppHandle) {
    if app.state::<Host>().quitting.swap(true, Ordering::SeqCst) {
        return;
    }
    let _ = app.emit_to("main", "prepare-quit", ());
    let app = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_secs(3));
        app.exit(0);
    });
}

#[tauri::command]
fn confirm_quit(window: WebviewWindow) -> HostResult<()> {
    dashboard(&window)?;
    if window.state::<Host>().quitting.load(Ordering::SeqCst) {
        window.app_handle().exit(0);
    }
    Ok(())
}

fn apply_tray(app: &AppHandle, visible: bool, arabic: bool) -> tauri::Result<()> {
    if !visible {
        if let Some(tray) = app.tray_by_id("olivepace") {
            tray.set_visible(false)?;
        }
        return Ok(());
    }
    let menu = MenuBuilder::new(app)
        .text(
            "restore",
            if arabic {
                "افتح أوليف بيس"
            } else {
                "Open OlivePace"
            },
        )
        .text(
            "float",
            if arabic {
                "المؤقت العايم"
            } else {
                "Floating timer"
            },
        )
        .separator()
        .text("quit", if arabic { "خروج" } else { "Quit" })
        .build()?;
    if let Some(tray) = app.tray_by_id("olivepace") {
        tray.set_menu(Some(menu))?;
        return tray.set_visible(true);
    }
    let mut builder = TrayIconBuilder::with_id("olivepace")
        .menu(&menu)
        .tooltip("OlivePace")
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "restore" => restore(app),
            "float" => {
                let _ = app.emit_to("main", "shortcut", "floating");
            }
            "quit" => request_exit(app),
            _ => (),
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                restore(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }
    builder.build(app)?;
    Ok(())
}

fn valid_key(key: &str) -> bool {
    key.is_empty()
        || key.rsplit_once('+').is_some_and(|(modifiers, letter)| {
            matches!(
                modifiers,
                "Control+Alt" | "Control+Shift" | "Alt+Shift" | "Control+Alt+Shift"
            ) && letter.len() == 1
                && (letter.as_bytes()[0].is_ascii_uppercase()
                    || letter.as_bytes()[0].is_ascii_digit())
        })
}

fn bind(app: &AppHandle, options: &Options) -> HostResult<()> {
    let shortcuts = app.global_shortcut();
    shortcuts
        .unregister_all()
        .map_err(|_| "Cannot release shortcuts")?;
    for (name, key) in [
        ("toggle", &options.toggle),
        ("focus", &options.focus),
        ("floating", &options.floating),
        ("add", &options.add),
    ] {
        if key.is_empty() {
            continue;
        }
        if !valid_key(key) {
            return Err("Unsupported shortcut");
        }
        shortcuts
            .on_shortcut(key.as_str(), move |app, _, event| {
                if event.state != ShortcutState::Pressed {
                    return;
                }
                if name == "focus" || name == "add" {
                    restore(app);
                }
                let _ = app.emit_to("main", "shortcut", name);
            })
            .map_err(|_| "Shortcut unavailable")?;
    }
    Ok(())
}

#[tauri::command]
async fn configure(
    window: WebviewWindow,
    options: Options,
    save: bool,
    locale: String,
) -> HostResult<bool> {
    dashboard(&window)?;
    let app = window.app_handle();
    let state = app.state::<Host>();
    let mut old = state.options.lock().map_err(|_| "Settings busy")?;
    let launcher = app.autolaunch();
    let current = launcher.is_enabled().unwrap_or(false);
    let arabic = locale == "ar-EG";
    let change = || -> HostResult<()> {
        bind(app, &options)?;
        apply_tray(app, options.tray, arabic).map_err(|_| "Tray unavailable")?;
        if save && options.startup != current {
            let result = if options.startup {
                launcher.enable()
            } else {
                launcher.disable()
            };
            result.map_err(|_| "Startup unavailable")?;
        }
        Ok(())
    };
    if let Err(reason) = change() {
        let _ = bind(app, &old);
        let _ = apply_tray(app, old.tray, arabic);
        return Err(reason);
    }
    state.tray.store(options.tray, Ordering::SeqCst);
    *old = options;
    Ok(launcher.is_enabled().unwrap_or(current))
}

#[tauri::command]
async fn open_timer(window: WebviewWindow, display: String, resize_only: bool) -> HostResult<()> {
    dashboard(&window)?;
    let (width, height) = match display.as_str() {
        "minimal" => (190., 60.),
        "compact" => (284., 92.),
        "expanded" => (330., 192.),
        _ => return Err("Invalid display"),
    };
    let app = window.app_handle();
    if let Some(timer) = app.get_webview_window("timer") {
        timer
            .set_size(LogicalSize::new(width, height))
            .map_err(|_| "Cannot resize")?;
        if resize_only {
            return Ok(());
        }
        let _ = timer.unminimize();
        let _ = timer.show();
        let _ = timer.set_focus();
    } else if !resize_only {
        WebviewWindowBuilder::new(app, "timer", WebviewUrl::App("floating.html".into()))
            .title("OlivePace")
            .inner_size(width, height)
            .min_inner_size(190., 60.)
            .always_on_top(true)
            .resizable(true)
            .devtools(false)
            .on_navigation(|url| local_page(url, "/floating.html"))
            .on_new_window(|_, _| NewWindowResponse::Deny)
            .build()
            .map_err(|_| "Timer window unavailable")?;
    }
    Ok(())
}

#[tauri::command]
fn close_timer(window: WebviewWindow) -> HostResult<()> {
    dashboard(&window)?;
    if let Some(timer) = window.get_webview_window("timer") {
        let _ = timer.destroy();
    }
    Ok(())
}

#[tauri::command]
fn timer_status(window: WebviewWindow, text: String) -> HostResult<()> {
    dashboard(&window)?;
    if text.len() > 120 {
        return Err("Invalid timer status");
    }
    if let Some(tray) = window.app_handle().tray_by_id("olivepace") {
        let _ = tray.set_tooltip(Some(text));
    }
    Ok(())
}

#[tauri::command]
fn request_alerts(window: WebviewWindow) -> HostResult<bool> {
    dashboard(&window)?;
    Ok(matches!(
        window.notification().request_permission(),
        Ok(PermissionState::Granted)
    ))
}

#[tauri::command]
fn notify(window: WebviewWindow, message: String) -> HostResult<()> {
    dashboard(&window)?;
    if message.len() > 120 {
        return Err("Invalid alert");
    }
    window
        .notification()
        .builder()
        .title("OlivePace")
        .body(message)
        .show()
        .map_err(|_| "Notification unavailable")
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| restore(app)))
        .plugin(tauri_plugin_autostart::Builder::new().build())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_notification::init())
        .manage(Host::default())
        .invoke_handler(tauri::generate_handler![
            configure,
            open_timer,
            close_timer,
            timer_status,
            confirm_quit,
            request_alerts,
            notify,
            vault::read_session,
            vault::write_session,
            oauth::prepare_oauth,
            oauth::authorize
        ])
        .setup(|app| {
            WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                .title("OlivePace")
                .inner_size(1180., 760.)
                .min_inner_size(360., 520.)
                .devtools(false)
                .disable_drag_drop_handler()
                .background_throttling(BackgroundThrottlingPolicy::Disabled)
                .on_navigation(|url| local_page(url, "/index.html"))
                .on_new_window(|_, _| NewWindowResponse::Deny)
                .build()?;
            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() != "main" {
                return;
            }
            let state = window.state::<Host>();
            match event {
                WindowEvent::CloseRequested { api, .. } => {
                    api.prevent_close();
                    request_exit(window.app_handle());
                }
                WindowEvent::Resized(_) | WindowEvent::Focused(false)
                    if state.tray.load(Ordering::SeqCst)
                        && window.is_minimized().unwrap_or(false) =>
                {
                    let _ = window.hide();
                }
                _ => (),
            }
        })
        .run(tauri::generate_context!())
        .expect("OlivePace desktop startup failed");
}
