use crate::{
    bounds::{self, Rules},
    dashboard, locked, panel, Host, HostResult,
};
use std::sync::atomic::Ordering;
use tauri::{
    webview::NewWindowResponse, AppHandle, LogicalSize, Manager, WebviewUrl, WebviewWindow,
    WebviewWindowBuilder,
};

pub const LABEL: &str = "timer";
const PIN: &str = "timer-pinned";
const DISPLAY: &str = "timer-display";
const MIN: (f64, f64) = (180., 56.);
const MAX: (f64, f64) = (540., 380.);

fn size(display: &str) -> HostResult<(f64, f64)> {
    match display {
        "minimal" => Ok((190., 60.)),
        "compact" => Ok((284., 92.)),
        "expanded" => Ok((330., 192.)),
        _ => Err("Invalid display"),
    }
}

pub fn load(app: &AppHandle) {
    let pinned = bounds::load_text(app, PIN).as_deref() != Some("no");
    let state = app.state::<Host>();
    state.pinned.store(pinned, Ordering::SeqCst);
    // The display that the saved size belongs to.
    *locked(&state.display) = bounds::load_text(app, DISPLAY)
        .filter(|display| size(display).is_ok())
        .unwrap_or_else(|| "compact".into());
}

// Showing a window normally takes the keyboard from the app in front.
fn appear(timer: &WebviewWindow) -> tauri::Result<()> {
    timer.set_focusable(false)?;
    let shown = timer.show();
    timer.set_focusable(true)?;
    shown
}

// Call off the main thread. Windows cannot create a web view inside an event handler.
pub fn show(app: &AppHandle) -> HostResult<()> {
    if let Some(timer) = app.get_webview_window(LABEL) {
        return appear(&timer).map_err(|_| "Cannot open");
    }
    let state = app.state::<Host>();
    let display = locked(&state.display).clone();
    let saved = locked(&state.bounds).timer;
    let pinned = state.pinned.load(Ordering::SeqCst);
    let rules = Rules {
        size: size(&display)?,
        min: MIN,
        max: MAX,
        corner: true,
    };
    let at = bounds::place(saved, &rules, &bounds::screens(app));
    // Placed before it shows, without taking the keyboard from the app in front.
    let timer = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::App("floating.html".into()))
        .title("OlivePace")
        .inner_size(at.w, at.h)
        .min_inner_size(MIN.0, MIN.1)
        .max_inner_size(MAX.0, MAX.1)
        .visible(false)
        .focused(false)
        .decorations(false)
        .transparent(true)
        .shadow(true)
        .resizable(true)
        .maximizable(false)
        .minimizable(false)
        .always_on_top(pinned)
        .visible_on_all_workspaces(pinned)
        .skip_taskbar(true)
        .devtools(false)
        .initialization_script(format!("window.floatingPinned = {pinned};"))
        .on_navigation(|url| crate::local_page(url, "/floating.html"))
        .on_new_window(|_, _| NewWindowResponse::Deny)
        .build()
        .map_err(|_| "Timer window unavailable")?;
    bounds::apply(&timer, at)
        .and_then(|()| appear(&timer))
        .map_err(|_| "Timer window unavailable")
}

pub fn close(app: &AppHandle) {
    if let Some(timer) = app.get_webview_window(LABEL) {
        let _ = timer.destroy();
    }
}

#[tauri::command]
pub async fn open_timer(
    window: WebviewWindow,
    display: String,
    resize_only: bool,
) -> HostResult<()> {
    dashboard(&window)?;
    let (width, height) = size(&display)?;
    let app = window.app_handle();
    // Only another display changes a size that was set by hand.
    let changed = {
        let state = app.state::<Host>();
        let mut current = locked(&state.display);
        let changed = *current != display;
        *current = display.clone();
        changed
    };
    if changed {
        bounds::save_text(app, DISPLAY, &display);
        if let Some(saved) = locked(&app.state::<Host>().bounds).timer.as_mut() {
            (saved.w, saved.h) = (width, height);
        }
    }
    if let Some(timer) = app.get_webview_window(LABEL) {
        if changed {
            timer
                .set_size(LogicalSize::new(width, height))
                .map_err(|_| "Cannot resize")?;
        }
    }
    if resize_only {
        return Ok(());
    }
    show(app)
}

#[tauri::command]
pub fn close_timer(window: WebviewWindow) -> HostResult<()> {
    dashboard(&window)?;
    close(window.app_handle());
    Ok(())
}

#[tauri::command]
pub fn companion_pin(window: WebviewWindow, on: bool) -> HostResult<bool> {
    if window.label() != LABEL {
        return Err("Timer only");
    }
    window
        .set_always_on_top(on)
        .map_err(|_| "Cannot pin the timer")?;
    let _ = window.set_visible_on_all_workspaces(on);
    let app = window.app_handle();
    app.state::<Host>().pinned.store(on, Ordering::SeqCst);
    bounds::save_text(app, PIN, if on { "yes" } else { "no" });
    Ok(on)
}

#[tauri::command]
pub async fn companion_float(window: WebviewWindow) -> HostResult<()> {
    if window.label() != panel::LABEL {
        return Err("Panel only");
    }
    let app = window.app_handle();
    panel::close(app);
    show(app)
}

#[cfg(test)]
mod tests {
    use super::size;

    #[test]
    fn knows_three_sizes() {
        assert_eq!(size("minimal"), Ok((190., 60.)));
        assert_eq!(size("compact"), Ok((284., 92.)));
        assert_eq!(size("expanded"), Ok((330., 192.)));
        assert!(size("huge").is_err());
    }
}
