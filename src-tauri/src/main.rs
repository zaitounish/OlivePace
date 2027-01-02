#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

#[cfg(target_os = "macos")]
compile_error!("Build the Mac app from desktop/mac/src-tauri");

mod bounds;
#[cfg(target_os = "windows")]
mod feed;
mod oauth;
mod panel;
mod popup;
mod timer;
mod updates;
mod vault;

use serde::Deserialize;
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Mutex, MutexGuard,
};
use tauri::{
    image::Image,
    include_image,
    menu::MenuBuilder,
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    utils::config::BackgroundThrottlingPolicy,
    webview::{NewWindowResponse, PageLoadEvent},
    window::{ProgressBarState, ProgressBarStatus},
    AppHandle, Emitter, Manager, Theme, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder,
    Window, WindowEvent,
};
use tauri_plugin_autostart::ManagerExt as _;
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};
use tauri_plugin_notification::{NotificationExt, PermissionState};

pub(crate) type HostResult<T> = Result<T, &'static str>;

// Written by desktop/build.mjs.
const LEAF: Image<'_> = include_image!("./icons/tray.png");
const PAUSED: Image<'_> = include_image!("./icons/tray-paused.png");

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
    panel_style: Option<String>,
}

#[derive(Default)]
pub(crate) struct Host {
    // Held while shortcuts and the tray change, which waits for the main thread.
    // Never lock this one in a window, tray or menu event.
    options: Mutex<Options>,
    tray: AtomicBool,
    quitting: AtomicBool,
    leaving: AtomicBool,
    // A new shortcut is being recorded in Settings.
    recording: AtomicBool,
    // A native menu is open.
    menu: AtomicBool,
    pinned: AtomicBool,
    popups: popup::Popups,
    panel: Mutex<panel::Panel>,
    style: Mutex<String>,
    display: Mutex<String>,
    bounds: Mutex<Bounds>,
}

#[derive(Default)]
struct Bounds {
    main: Option<bounds::Saved>,
    timer: Option<bounds::Saved>,
}

pub(crate) fn locked<T>(value: &Mutex<T>) -> MutexGuard<'_, T> {
    value.lock().unwrap_or_else(|error| error.into_inner())
}

pub(crate) fn local_page(url: &Url, file: &str) -> bool {
    let local = matches!(
        (url.scheme(), url.host_str()),
        ("tauri", Some("localhost")) | ("http" | "https", Some("tauri.localhost"))
    );
    local
        && url.port().is_none()
        && url.query().is_none()
        && (url.path() == file || (file == "/index.html" && url.path() == "/"))
}

pub(crate) fn dashboard(window: &WebviewWindow) -> HostResult<()> {
    if window.label() != "main" {
        return Err("Dashboard only");
    }
    Ok(())
}

pub(crate) fn restore(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

const MAIN_BOUNDS: &str = "main-window";
const TIMER_BOUNDS: &str = "timer-window";

fn load_bounds(app: &AppHandle) {
    let read = |name| bounds::load_text(app, name).and_then(|text| bounds::parse(&text));
    *locked(&app.state::<Host>().bounds) = Bounds {
        main: read(MAIN_BOUNDS),
        timer: read(TIMER_BOUNDS),
    };
}

fn save_bounds(app: &AppHandle) {
    let (main, timer) = {
        let state = app.state::<Host>();
        let current = locked(&state.bounds);
        (current.main, current.timer)
    };
    for (name, at) in [(MAIN_BOUNDS, main), (TIMER_BOUNDS, timer)] {
        if let Some(at) = at {
            bounds::save_text(app, name, &bounds::text(at));
        }
    }
}

fn remember(window: &Window) {
    // A hidden window is still being put in its place.
    if !window.is_visible().unwrap_or(false) {
        return;
    }
    let Some(at) = bounds::read(window) else {
        return;
    };
    let state = window.state::<Host>();
    let mut current = locked(&state.bounds);
    if window.label() == timer::LABEL {
        current.timer = Some(at);
    } else {
        current.main = Some(at);
    }
}

// Safe: the page has saved and synced everything and no timer runs.
fn exit(app: &AppHandle, safe: bool) {
    if app.state::<Host>().leaving.swap(true, Ordering::SeqCst) {
        return;
    }
    save_bounds(app);
    if safe && !oauth::waiting() {
        updates::install(app);
    }
    app.exit(0);
}

// With the tray on, the timer carries on behind its icon.
fn close_main(app: &AppHandle) {
    if !app.state::<Host>().tray.load(Ordering::SeqCst) {
        return request_exit(app);
    }
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.hide();
    }
    save_bounds(app);
}

fn request_exit(app: &AppHandle) {
    if app.state::<Host>().quitting.swap(true, Ordering::SeqCst) {
        return;
    }
    let _ = app.emit_to("main", "prepare-quit", ());
    let app = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_secs(3));
        exit(&app, false);
    });
}

#[tauri::command]
fn confirm_quit(window: WebviewWindow, safe: bool) -> HostResult<()> {
    dashboard(&window)?;
    if window.state::<Host>().quitting.load(Ordering::SeqCst) {
        exit(window.app_handle(), safe);
    }
    Ok(())
}

#[tauri::command]
fn quit_app(window: WebviewWindow) -> HostResult<()> {
    dashboard(&window)?;
    request_exit(window.app_handle());
    Ok(())
}

#[tauri::command]
fn close_dashboard(window: WebviewWindow) -> HostResult<()> {
    dashboard(&window)?;
    close_main(window.app_handle());
    Ok(())
}

fn apply_tray(app: &AppHandle, visible: bool, arabic: bool) -> tauri::Result<()> {
    if !visible {
        if let Some(tray) = app.tray_by_id("olivepace") {
            tray.set_visible(false)?;
        }
        panel::close(app);
        return Ok(());
    }
    let mut menu = MenuBuilder::new(app)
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
        );
    // Linux tray icons have a menu but report no clicks.
    if cfg!(target_os = "linux") {
        menu = menu.text(
            "panel",
            if arabic {
                "اللوحة السريعة"
            } else {
                "Quick panel"
            },
        );
    }
    let menu = menu
        .separator()
        .text("quit", if arabic { "خروج" } else { "Quit" })
        .build()?;
    if let Some(tray) = app.tray_by_id("olivepace") {
        tray.set_menu(Some(menu))?;
        return tray.set_visible(true);
    }
    TrayIconBuilder::with_id("olivepace")
        .menu(&menu)
        .icon(LEAF)
        .tooltip("OlivePace")
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "restore" => restore(app),
            "float" => {
                let _ = app.emit_to("main", "shortcut", "floating");
            }
            "panel" => panel::open_later(app, None, false),
            "quit" => request_exit(app),
            _ => (),
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state,
                rect,
                ..
            } = event
            {
                match button_state {
                    MouseButtonState::Down => panel::pressed(tray.app_handle()),
                    MouseButtonState::Up => panel::released(tray.app_handle(), rect),
                }
            }
        })
        .build(app)?;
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
    if app.state::<Host>().recording.load(Ordering::SeqCst) {
        return Ok(());
    }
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
                if name == "add" {
                    if app.state::<Host>().tray.load(Ordering::SeqCst) {
                        return panel::open_later(app, None, true);
                    }
                    restore(app);
                    let _ = app.emit_to("main", "menu", "new");
                    return;
                }
                if name == "focus" {
                    restore(app);
                }
                let _ = app.emit_to("main", "shortcut", name);
            })
            .map_err(|_| "Shortcut unavailable")?;
    }
    Ok(())
}

// Lets go of every shortcut while a new one is recorded, so its keys reach the page and
// start nothing, and takes them back afterwards.
fn set_recording(app: &AppHandle, on: bool) -> HostResult<()> {
    let state = app.state::<Host>();
    let options = state.options.lock().map_err(|_| "Settings busy")?;
    if state.recording.swap(on, Ordering::SeqCst) == on {
        return Ok(());
    }
    bind(app, &options)
}

#[tauri::command(async)]
fn record(window: WebviewWindow, on: bool) -> HostResult<()> {
    dashboard(&window)?;
    set_recording(window.app_handle(), on)
}

// The page is being replaced, so nothing it opened or started still has an owner.
fn page_gone(app: &AppHandle) {
    timer::close(app);
    panel::close(app);
    if app.state::<Host>().recording.load(Ordering::SeqCst) {
        let app = app.clone();
        // Off the main thread, which registering shortcuts waits for.
        std::thread::spawn(move || set_recording(&app, false));
    }
}

#[tauri::command]
async fn configure(
    window: WebviewWindow,
    options: Options,
    save: bool,
    locale: String,
) -> HostResult<bool> {
    dashboard(&window)?;
    if let Some(style) = &options.panel_style {
        if !panel::valid_style(style) {
            return Err("Invalid panel style");
        }
    }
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
    if let Some(style) = &options.panel_style {
        panel::set_style(app, style)?;
    }
    *old = options;
    Ok(launcher.is_enabled().unwrap_or(current))
}

#[tauri::command]
fn timer_status(window: WebviewWindow, text: String) -> HostResult<()> {
    dashboard(&window)?;
    set_tooltip(window.app_handle(), &text);
    Ok(())
}

// Counted in characters: an Arabic letter takes two bytes. Windows keeps up to 127.
fn set_tooltip(app: &AppHandle, text: &str) {
    if let Some(tray) = app.tray_by_id("olivepace") {
        let _ = tray.set_tooltip(Some(text.chars().take(120).collect::<String>()));
    }
}

#[derive(Deserialize)]
struct TimerState {
    active: bool,
    running: bool,
    paused: bool,
    // From 0 to 1, or above that for a session without an end.
    progress: Option<f64>,
    label: String,
}

fn taskbar(state: &TimerState) -> ProgressBarState {
    let progress = state
        .progress
        .filter(|value| state.active && value.is_finite() && *value >= 0.)
        .map(|value| (value.min(1.) * 100.).round() as u64);
    let endless = state.progress.is_some_and(|value| value > 1.);
    let status = match progress {
        None => ProgressBarStatus::None,
        Some(_) if endless && state.running => ProgressBarStatus::Indeterminate,
        Some(_) if state.paused => ProgressBarStatus::Paused,
        Some(_) if state.running => ProgressBarStatus::Normal,
        Some(_) => ProgressBarStatus::None,
    };
    ProgressBarState {
        status: Some(status),
        progress,
    }
}

#[tauri::command]
fn timer_state(window: WebviewWindow, state: TimerState) -> HostResult<()> {
    dashboard(&window)?;
    let app = window.app_handle();
    set_tooltip(app, &state.label);
    if let Some(tray) = app.tray_by_id("olivepace") {
        let paused = state.active && state.paused;
        let _ = tray.set_icon(Some(if paused { PAUSED } else { LEAF }));
    }
    window
        .set_progress_bar(taskbar(&state))
        .map_err(|_| "Taskbar unavailable")
}

// The title bar follows the theme chosen in the app, not only the system one.
#[tauri::command]
fn set_theme(window: WebviewWindow, theme: String) -> HostResult<()> {
    dashboard(&window)?;
    let theme = match theme.as_str() {
        "light" => Some(Theme::Light),
        "dark" => Some(Theme::Dark),
        "system" => None,
        _ => return Err("Invalid theme"),
    };
    window.set_theme(theme).map_err(|_| "Theme unavailable")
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
    if message.chars().count() > 120 {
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
        .manage(updates::Updates::default())
        .invoke_handler(tauri::generate_handler![
            configure,
            record,
            timer::open_timer,
            timer::close_timer,
            timer::companion_pin,
            timer::companion_float,
            panel::companion_size,
            panel::companion_close,
            panel::companion_open,
            panel::open_panel,
            panel::panel_style,
            panel::popup,
            timer_status,
            timer_state,
            set_theme,
            quit_app,
            close_dashboard,
            confirm_quit,
            request_alerts,
            notify,
            updates::update_state,
            updates::check_update,
            updates::updates_online,
            updates::auto_update,
            vault::read_session,
            vault::write_session,
            oauth::prepare_oauth,
            oauth::authorize
        ])
        .on_menu_event(|app, event| {
            app.state::<Host>().popups.choose(event.id().as_ref());
        })
        .setup(|app| {
            let handle = app.handle();
            load_bounds(handle);
            timer::load(handle);
            panel::load(handle);
            let saved = locked(&handle.state::<Host>().bounds).main;
            let at = bounds::place(saved, &bounds::MAIN, &bounds::screens(handle));
            let window =
                WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                    .title("OlivePace")
                    .visible(false)
                    .inner_size(at.w, at.h)
                    .min_inner_size(bounds::MAIN.min.0, bounds::MAIN.min.1)
                    .devtools(false)
                    .disable_drag_drop_handler()
                    .background_throttling(BackgroundThrottlingPolicy::Disabled)
                    .on_page_load(|window, page| {
                        if page.event() == PageLoadEvent::Started {
                            page_gone(window.app_handle());
                        }
                    })
                    .on_navigation(|url| local_page(url, "/index.html"))
                    .on_new_window(|_, _| NewWindowResponse::Deny)
                    .build()?;
            bounds::apply(&window, at)?;
            window.show()?;
            updates::start(handle);
            Ok(())
        })
        .on_window_event(|window, event| {
            match (window.label(), event) {
                (panel::LABEL, WindowEvent::Focused(false)) => panel::blurred(window.app_handle()),
                (panel::LABEL, WindowEvent::Destroyed) => panel::closed(window.app_handle()),
                (timer::LABEL, WindowEvent::Destroyed) => save_bounds(window.app_handle()),
                ("main" | timer::LABEL, WindowEvent::Moved(_) | WindowEvent::Resized(_)) => {
                    remember(window)
                }
                _ => (),
            }
            if window.label() != "main" {
                return;
            }
            let state = window.state::<Host>();
            match event {
                WindowEvent::CloseRequested { api, .. } => {
                    api.prevent_close();
                    close_main(window.app_handle());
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

#[cfg(test)]
mod tests {
    use super::{taskbar, valid_key, ProgressBarStatus, TimerState};

    fn state(active: bool, paused: bool, progress: f64) -> TimerState {
        TimerState {
            active,
            running: active && !paused,
            paused,
            progress: Some(progress),
            label: String::new(),
        }
    }

    #[test]
    fn shows_the_timer_on_the_taskbar() {
        let running = taskbar(&state(true, false, 0.5));
        assert!(matches!(running.status, Some(ProgressBarStatus::Normal)));
        assert_eq!(running.progress, Some(50));
        let paused = taskbar(&state(true, true, 2.));
        assert!(matches!(paused.status, Some(ProgressBarStatus::Paused)));
        assert_eq!(paused.progress, Some(100));
        let stopwatch = taskbar(&state(true, false, 2.));
        assert!(matches!(
            stopwatch.status,
            Some(ProgressBarStatus::Indeterminate)
        ));
        for none in [state(true, false, -1.), state(false, false, 0.5)] {
            let hidden = taskbar(&none);
            assert!(matches!(hidden.status, Some(ProgressBarStatus::None)));
            assert_eq!(hidden.progress, None);
        }
    }

    #[test]
    fn accepts_two_modifiers_and_one_key() {
        assert!(valid_key(""));
        assert!(valid_key("Control+Alt+P"));
        for bad in ["P", "Control+P", "Control+Alt+p", "Control+Alt+F1"] {
            assert!(!valid_key(bad));
        }
    }
}
