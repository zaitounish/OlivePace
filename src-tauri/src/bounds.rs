use std::{fs, path::PathBuf};
use tauri::{
    AppHandle, LogicalSize, Manager, Monitor, PhysicalPosition, PhysicalSize, WebviewWindow, Window,
};

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Area {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}

impl Area {
    pub fn contains(&self, x: f64, y: f64) -> bool {
        x >= self.x && x < self.x + self.w && y >= self.y && y < self.y + self.h
    }
}

// Everything here is in physical pixels. "work" leaves out the taskbar.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Screen {
    pub full: Area,
    pub work: Area,
    pub scale: f64,
}

// Displays can differ in scale. The place is kept in physical pixels, which mean the
// same on all of them, and the size in logical ones, which look the same on all of them.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Saved {
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
}

pub struct Rules {
    pub size: (f64, f64),
    pub min: (f64, f64),
    pub max: (f64, f64),
    // Start in the lower right corner instead of the middle.
    pub corner: bool,
}

pub const MAIN: Rules = Rules {
    size: (1180., 760.),
    min: (360., 520.),
    max: (16000., 16000.),
    corner: false,
};

// Check the strip at the top, not just any visible part of the window.
fn reachable(saved: Saved, screen: &Screen) -> bool {
    let (work, scale) = (screen.work, screen.scale);
    let across = (saved.x + saved.w * scale).min(work.x + work.w) - saved.x.max(work.x);
    across >= 80. * scale && saved.y >= work.y && saved.y + 28. * scale <= work.y + work.h
}

// The first screen is the primary one.
pub fn place(saved: Option<Saved>, rules: &Rules, screens: &[Screen]) -> Saved {
    let saved = saved.filter(|s| [s.x, s.y, s.w, s.h].iter().all(|n| n.is_finite()));
    let (w, h) = saved.map_or(rules.size, |s| (s.w, s.h));
    let w = w.round().clamp(rules.min.0, rules.max.0);
    let h = h.round().clamp(rules.min.1, rules.max.1);
    if let Some(kept) = saved.map(|s| Saved { w, h, ..s }) {
        if screens.iter().any(|screen| reachable(kept, screen)) {
            return kept;
        }
    }
    let Some(Screen { work, scale, .. }) = screens.first().copied() else {
        return Saved { x: 0., y: 0., w, h };
    };
    let w = w.min((work.w / scale).floor());
    let h = h.min((work.h / scale).floor());
    let (free_x, free_y) = (work.w - w * scale, work.h - h * scale);
    let (x, y) = if rules.corner {
        (
            (free_x - 24. * scale).max(0.),
            (free_y - 24. * scale).max(0.),
        )
    } else {
        (free_x / 2., free_y / 2.)
    };
    Saved {
        x: (work.x + x).round(),
        y: (work.y + y).round(),
        w,
        h,
    }
}

fn area(position: PhysicalPosition<i32>, size: PhysicalSize<u32>) -> Area {
    Area {
        x: f64::from(position.x),
        y: f64::from(position.y),
        w: f64::from(size.width),
        h: f64::from(size.height),
    }
}

fn screen(monitor: &Monitor) -> Screen {
    let work = monitor.work_area();
    Screen {
        full: area(*monitor.position(), *monitor.size()),
        work: area(work.position, work.size),
        scale: monitor.scale_factor(),
    }
}

pub fn screens(app: &AppHandle) -> Vec<Screen> {
    let first = app
        .primary_monitor()
        .ok()
        .flatten()
        .map(|monitor| *monitor.position());
    let mut monitors = app.available_monitors().unwrap_or_default();
    monitors.sort_by_key(|monitor| Some(*monitor.position()) != first);
    monitors.iter().map(screen).collect()
}

// Position first: moving to a display with another scale changes the physical size.
pub fn apply(window: &WebviewWindow, at: Saved) -> tauri::Result<()> {
    window.set_position(PhysicalPosition::new(at.x as i32, at.y as i32))?;
    window.set_size(LogicalSize::new(at.w, at.h))
}

// None while the window has no place of its own to remember.
pub fn read(window: &Window) -> Option<Saved> {
    if window.is_minimized().unwrap_or(true)
        || window.is_maximized().unwrap_or(true)
        || window.is_fullscreen().unwrap_or(true)
    {
        return None;
    }
    let position = window.outer_position().ok()?;
    // Windows parks a window here just before it reports being minimized.
    if position.x <= -32000 || position.y <= -32000 {
        return None;
    }
    let size = window
        .inner_size()
        .ok()?
        .to_logical::<f64>(window.scale_factor().ok()?);
    Some(Saved {
        x: f64::from(position.x),
        y: f64::from(position.y),
        w: size.width,
        h: size.height,
    })
}

fn path(app: &AppHandle, name: &str) -> Option<PathBuf> {
    app.path().app_config_dir().ok().map(|dir| dir.join(name))
}

pub fn load_text(app: &AppHandle, name: &str) -> Option<String> {
    let text = fs::read_to_string(path(app, name)?).ok()?;
    Some(text.trim().into())
}

// A read-only profile must not interrupt the timer or block quitting.
pub fn save_text(app: &AppHandle, name: &str, text: &str) {
    let Some(path) = path(app, name) else {
        return;
    };
    if let Some(folder) = path.parent() {
        let _ = fs::create_dir_all(folder);
    }
    let _ = fs::write(path, text);
}

pub fn parse(text: &str) -> Option<Saved> {
    let parts: Vec<f64> = text
        .split_whitespace()
        .map(|part| part.parse().ok())
        .collect::<Option<_>>()?;
    let [x, y, w, h] = parts[..] else {
        return None;
    };
    Some(Saved { x, y, w, h })
}

pub fn text(at: Saved) -> String {
    format!("{} {} {} {}", at.x, at.y, at.w, at.h)
}

#[cfg(test)]
mod tests {
    use super::{parse, place, text, Area, Rules, Saved, Screen, MAIN};

    const TIMER: Rules = Rules {
        size: (284., 92.),
        min: (180., 56.),
        max: (540., 380.),
        corner: true,
    };

    fn screen(x: f64, y: f64, w: f64, h: f64, scale: f64) -> Screen {
        let work = Area { x, y, w, h };
        Screen {
            full: work,
            work,
            scale,
        }
    }

    fn at(x: f64, y: f64, w: f64, h: f64) -> Saved {
        Saved { x, y, w, h }
    }

    #[test]
    fn keeps_a_reachable_window_and_centres_a_lost_one() {
        let primary = screen(100., 40., 1600., 900., 1.);
        let left = screen(-1500., 40., 1600., 900., 1.);
        let saved = at(-1200., 120., 800., 600.);
        assert_eq!(place(Some(saved), &MAIN, &[primary, left]), saved);
        assert_eq!(
            place(Some(saved), &MAIN, &[primary]),
            at(500., 190., 800., 600.)
        );
        let huge = at(-4000., 120., 3000., 1500.);
        assert_eq!(
            place(Some(huge), &MAIN, &[primary]),
            at(100., 40., 1600., 900.)
        );
    }

    #[test]
    fn needs_part_of_the_title_bar_on_one_display() {
        let primary = screen(100., 40., 1600., 900., 1.);
        let edge = at(1620., 912., 600., 650.);
        assert_eq!(place(Some(edge), &MAIN, &[primary]), edge);
        for lost in [
            Saved { x: 1621., ..edge },
            Saved { y: 913., ..edge },
            Saved { y: -500., ..edge },
        ] {
            assert_eq!(
                place(Some(lost), &MAIN, &[primary]),
                at(600., 165., 600., 650.)
            );
        }
    }

    #[test]
    fn measures_in_the_scale_of_the_display() {
        let sharp = screen(0., 0., 3000., 2000., 2.);
        assert_eq!(place(None, &MAIN, &[sharp]), at(320., 240., 1180., 760.));
        assert_eq!(
            place(None, &TIMER, &[sharp]),
            at(3000. - 568. - 48., 2000. - 184. - 48., 284., 92.)
        );
        // 80 logical pixels are 160 physical ones here.
        let edge = at(2840., 100., 284., 92.);
        assert_eq!(place(Some(edge), &TIMER, &[sharp]), edge);
        assert_ne!(
            place(Some(Saved { x: 2841., ..edge }), &TIMER, &[sharp]).x,
            2841.
        );
    }

    #[test]
    fn limits_the_size_and_survives_bad_values() {
        let primary = screen(0., 0., 1600., 900., 1.);
        assert_eq!(
            place(Some(at(20., 20., 900., 2.)), &TIMER, &[primary]),
            at(20., 20., 540., 56.)
        );
        let fresh = place(None, &TIMER, &[primary]);
        for broken in [at(f64::NAN, 0., 284., 92.), at(0., 0., f64::INFINITY, 92.)] {
            assert_eq!(place(Some(broken), &TIMER, &[primary]), fresh);
        }
        assert_eq!(place(None, &MAIN, &[]), at(0., 0., 1180., 760.));
    }

    #[test]
    fn reads_back_what_it_wrote() {
        let saved = at(-1200., 40.5, 800., 600.25);
        assert_eq!(parse(&text(saved)), Some(saved));
        for bad in ["", "1 2 3", "1 2 3 4 5", "1 2 x 4"] {
            assert_eq!(parse(bad), None);
        }
    }
}
