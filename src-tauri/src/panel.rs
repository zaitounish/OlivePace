use crate::{
    bounds::{self, Area, Screen},
    dashboard, locked,
    popup::{self, PopupItem},
    timer, Host, HostResult,
};
use std::sync::atomic::Ordering;
use std::time::{Duration, Instant};
use tauri::{
    webview::NewWindowResponse, AppHandle, LogicalSize, Manager, PhysicalPosition, Rect,
    WebviewUrl, WebviewWindow, WebviewWindowBuilder,
};

pub const LABEL: &str = "panel";
const STYLE: &str = "panel-style";
const WIDTH: f64 = 312.;
const MARGIN: f64 = 8.;
const GAP: f64 = 6.;
const SAME_CLICK: Duration = Duration::from_millis(250);

// A click on the tray icon while the panel is open takes the focus from the panel first,
// which closes it. The same click must not open it again.
#[derive(Default)]
pub struct Panel {
    icon: Option<Area>,
    closed: Option<Instant>,
    closing: bool,
}

impl Panel {
    fn press(&mut self, open: bool, now: Instant) {
        self.closing = open
            || self
                .closed
                .is_some_and(|closed| now.duration_since(closed) < SAME_CLICK);
    }

    fn release(&mut self) -> bool {
        !std::mem::take(&mut self.closing)
    }
}

// Above a taskbar at the bottom, below one at the top. In physical pixels.
fn place(icon: Option<Area>, height: f64, screens: &[Screen]) -> (f64, f64) {
    let middle = icon.map(|icon| (icon.x + icon.w / 2., icon.y + icon.h / 2.));
    let found = middle.and_then(|(x, y)| screens.iter().find(|screen| screen.full.contains(x, y)));
    let Some(screen) = found.or(screens.first()) else {
        return (MARGIN, MARGIN);
    };
    let (work, scale) = (screen.work, screen.scale);
    let (w, h, margin) = (WIDTH * scale, height * scale, MARGIN * scale);
    let right = work.x + work.w - w - margin;
    let bottom = work.y + work.h - h - margin;
    let (x, y) = match (found, icon, middle) {
        (Some(_), Some(icon), Some((x, y))) => (
            x - w / 2.,
            if y > work.y + work.h / 2. {
                icon.y - h - GAP * scale
            } else {
                icon.y + icon.h + GAP * scale
            },
        ),
        // The icon is hidden or the system does not say where it is.
        _ if cfg!(target_os = "windows") => (right, bottom),
        _ => (right, work.y + margin),
    };
    (
        x.min(right).max(work.x + margin).round(),
        y.min(bottom).max(work.y + margin).round(),
    )
}

pub fn valid_style(style: &str) -> bool {
    matches!(style, "day" | "calm" | "scenery" | "dial" | "mini")
}

pub fn load(app: &AppHandle) {
    let style = bounds::load_text(app, STYLE)
        .filter(|style| valid_style(style))
        .unwrap_or_else(|| "day".into());
    *locked(&app.state::<Host>().style) = style;
}

pub fn set_style(app: &AppHandle, style: &str) -> HostResult<()> {
    if !valid_style(style) {
        return Err("Invalid panel style");
    }
    *locked(&app.state::<Host>().style) = style.into();
    bounds::save_text(app, STYLE, style);
    if let Some(panel) = app.get_webview_window(LABEL) {
        let _ = panel.eval(format!(
            "window.dispatchEvent(new CustomEvent('panel-style', {{ detail: '{style}' }}))"
        ));
    }
    Ok(())
}

fn area(rect: Rect) -> Option<Area> {
    // Tauri passes physical pixels on, so the scale has no effect here.
    let position = rect.position.to_physical::<f64>(1.);
    let size = rect.size.to_physical::<f64>(1.);
    (size.width > 0. && size.height > 0.).then_some(Area {
        x: position.x,
        y: position.y,
        w: size.width,
        h: size.height,
    })
}

pub fn pressed(app: &AppHandle) {
    let open = app.get_webview_window(LABEL).is_some();
    locked(&app.state::<Host>().panel).press(open, Instant::now());
}

pub fn released(app: &AppHandle, rect: Rect) {
    let opens = locked(&app.state::<Host>().panel).release();
    if opens {
        open_later(app, Some(rect), false);
    } else {
        close(app);
    }
}

pub fn closed(app: &AppHandle) {
    locked(&app.state::<Host>().panel).closed = Some(Instant::now());
}

pub fn close(app: &AppHandle) {
    if let Some(panel) = app.get_webview_window(LABEL) {
        let _ = panel.destroy();
    }
}

// A menu of its own takes the focus from the panel without leaving it.
pub fn blurred(app: &AppHandle) {
    // Windows also reports a lost focus while the new window is still hidden.
    let shown = app
        .get_webview_window(LABEL)
        .is_some_and(|panel| panel.is_visible().unwrap_or(false));
    if shown && !app.state::<Host>().menu.load(Ordering::SeqCst) {
        close(app);
    }
}

// From tray and shortcut events. Windows cannot create a web view inside one.
pub fn open_later(app: &AppHandle, rect: Option<Rect>, add: bool) {
    let app = app.clone();
    std::thread::spawn(move || {
        let _ = open(&app, rect, add);
    });
}

pub fn open(app: &AppHandle, rect: Option<Rect>, add: bool) -> tauri::Result<()> {
    if let Some(panel) = app.get_webview_window(LABEL) {
        if add {
            panel.eval("window.panelAdd = true; window.dispatchEvent(new Event('panel-add'))")?;
        }
        return panel.set_focus();
    }
    let rect = rect.or_else(|| {
        app.tray_by_id("olivepace")
            .and_then(|tray| tray.rect().ok().flatten())
    });
    let state = app.state::<Host>();
    locked(&state.panel).icon = rect.and_then(area);
    let style = locked(&state.style).clone();
    // Shown by companion_size, once the page knows how tall it is.
    WebviewWindowBuilder::new(app, LABEL, WebviewUrl::App("panel.html".into()))
        .title("OlivePace")
        .inner_size(WIDTH, 220.)
        .visible(false)
        .focused(false)
        .decorations(false)
        .transparent(true)
        .shadow(true)
        .resizable(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .devtools(false)
        .initialization_script(format!(
            "window.panelStyle = '{style}'; window.panelAdd = {add};"
        ))
        .on_navigation(|url| crate::local_page(url, "/panel.html"))
        .on_new_window(|_, _| NewWindowResponse::Deny)
        .build()?;
    Ok(())
}

fn companion(window: &WebviewWindow) -> HostResult<()> {
    if [LABEL, timer::LABEL].contains(&window.label()) {
        Ok(())
    } else {
        Err("Panel or timer only")
    }
}

#[tauri::command]
pub fn companion_size(window: WebviewWindow, height: f64) -> HostResult<()> {
    if window.label() != LABEL {
        return Err("Panel only");
    }
    if !height.is_finite() {
        return Err("Invalid size");
    }
    let height = height.ceil().clamp(54., 640.);
    let app = window.app_handle();
    let icon = locked(&app.state::<Host>().panel).icon;
    let (x, y) = place(icon, height, &bounds::screens(app));
    window
        .set_position(PhysicalPosition::new(x as i32, y as i32))
        .and_then(|()| window.set_size(LogicalSize::new(WIDTH, height)))
        .map_err(|_| "Cannot resize")?;
    if !window.is_visible().unwrap_or(false) {
        window
            .show()
            .and_then(|()| window.set_focus())
            .map_err(|_| "Cannot open")?;
    }
    Ok(())
}

#[tauri::command]
pub fn companion_close(window: WebviewWindow) -> HostResult<()> {
    companion(&window)?;
    window.destroy().map_err(|_| "Cannot close")
}

#[tauri::command]
pub fn companion_open(window: WebviewWindow) -> HostResult<()> {
    companion(&window)?;
    let app = window.app_handle();
    close(app);
    crate::restore(app);
    Ok(())
}

#[tauri::command]
pub async fn open_panel(window: WebviewWindow, add: bool) -> HostResult<()> {
    dashboard(&window)?;
    open(window.app_handle(), None, add).map_err(|_| "Panel unavailable")
}

#[tauri::command]
pub fn panel_style(window: WebviewWindow, style: String) -> HostResult<()> {
    dashboard(&window)?;
    set_style(window.app_handle(), &style)
}

// Async, so the main thread stays free to deliver the choice.
#[tauri::command(async)]
pub fn popup(window: WebviewWindow, items: Vec<PopupItem>) -> HostResult<Option<String>> {
    if window.label() != "main" {
        companion(&window)?;
    }
    popup::check_items(&items)?;
    popup::show(&window, items)
}

#[cfg(test)]
mod tests {
    use super::{place, valid_style, Panel};
    use crate::bounds::{Area, Screen};
    use std::time::{Duration, Instant};

    fn area(x: f64, y: f64, w: f64, h: f64) -> Area {
        Area { x, y, w, h }
    }

    #[test]
    fn opens_above_a_taskbar_at_the_bottom() {
        let screen = Screen {
            full: area(0., 0., 1920., 1080.),
            work: area(0., 0., 1920., 1032.),
            scale: 1.,
        };
        let icon = area(1500., 1040., 24., 32.);
        assert_eq!(place(Some(icon), 300., &[screen]), (1356., 724.));
        // Kept clear of the edge, and of the taskbar when the icon reaches above it.
        let corner = area(1900., 1040., 20., 32.);
        assert_eq!(place(Some(corner), 300., &[screen]), (1600., 724.));
        assert_eq!(place(Some(icon), 54., &[screen]).1, 970.);
    }

    #[test]
    fn opens_below_a_bar_at_the_top() {
        let screen = Screen {
            full: area(0., 0., 1920., 1080.),
            work: area(0., 40., 1920., 1040.),
            scale: 1.,
        };
        let icon = area(900., 8., 24., 24.);
        assert_eq!(place(Some(icon), 300., &[screen]), (756., 48.));
    }

    #[test]
    fn uses_the_scale_and_place_of_the_clicked_display() {
        let first = Screen {
            full: area(0., 0., 1920., 1080.),
            work: area(0., 0., 1920., 1032.),
            scale: 1.,
        };
        let second = Screen {
            full: area(1920., 0., 3000., 2000.),
            work: area(1920., 0., 3000., 1900.),
            scale: 2.,
        };
        let icon = area(4000., 1920., 40., 60.);
        assert_eq!(place(Some(icon), 300., &[first, second]), (3708., 1284.));
    }

    #[test]
    fn has_a_place_without_an_icon_or_a_display() {
        let screen = Screen {
            full: area(0., 0., 1920., 1080.),
            work: area(0., 0., 1920., 1032.),
            scale: 1.,
        };
        let y = if cfg!(target_os = "windows") {
            724.
        } else {
            8.
        };
        assert_eq!(place(None, 300., &[screen]), (1600., y));
        assert_eq!(place(None, 300., &[]), (8., 8.));
    }

    #[test]
    fn a_second_click_closes_and_does_not_reopen() {
        let start = Instant::now();
        let mut panel = Panel::default();
        panel.press(false, start);
        assert!(panel.release());
        panel.press(true, start);
        assert!(!panel.release());
        // The panel lost the focus to this very click and is already gone.
        panel.closed = Some(start);
        panel.press(false, start + Duration::from_millis(20));
        assert!(!panel.release());
        panel.press(false, start + Duration::from_secs(2));
        assert!(panel.release());
    }

    #[test]
    fn accepts_only_known_styles() {
        assert!(valid_style("day"));
        assert!(!valid_style("day'; alert(1)//"));
    }
}
