use crate::Host;
use serde::Deserialize;
use std::sync::{atomic::Ordering, Condvar, Mutex, MutexGuard};
use std::time::{Duration, Instant};
use tauri::{
    menu::{CheckMenuItemBuilder, MenuBuilder, MenuItemBuilder},
    Manager, WebviewWindow,
};

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PopupItem {
    pub id: String,
    pub label: String,
    #[serde(default = "enabled_default")]
    pub enabled: bool,
    pub checked: Option<bool>,
    #[serde(default)]
    pub separator: bool,
}

fn enabled_default() -> bool {
    true
}

pub fn check_items(items: &[PopupItem]) -> Result<(), &'static str> {
    if items.is_empty() || items.len() > 40 {
        return Err("Invalid menu");
    }
    for item in items {
        if item.id.len() > 120 || item.label.chars().count() > 120 {
            return Err("Invalid menu");
        }
        if !item.separator && (item.id.is_empty() || item.label.is_empty()) {
            return Err("Invalid menu");
        }
    }
    Ok(())
}

// The choice arrives as a menu event through the main event loop, after the menu
// has closed. Each popup is numbered, so a late event never answers a newer one.
#[derive(Default)]
pub struct Popups {
    current: Mutex<Current>,
    changed: Condvar,
}

#[derive(Default)]
struct Current {
    number: u64,
    choice: Option<String>,
    closed: bool,
}

const PREFIX: &str = "popup:";

impl Popups {
    fn lock(&self) -> MutexGuard<'_, Current> {
        self.current
            .lock()
            .unwrap_or_else(|error| error.into_inner())
    }

    fn open(&self) -> u64 {
        let mut current = self.lock();
        *current = Current {
            number: current.number + 1,
            ..Current::default()
        };
        self.changed.notify_all();
        current.number
    }

    fn item(number: u64, id: &str) -> String {
        format!("{PREFIX}{number}:{id}")
    }

    // Returns false for the ids of other menus.
    pub fn choose(&self, event: &str) -> bool {
        let Some((number, id)) = event
            .strip_prefix(PREFIX)
            .and_then(|rest| rest.split_once(':'))
        else {
            return false;
        };
        let mut current = self.lock();
        if number.parse() == Ok(current.number) && current.choice.is_none() {
            current.choice = Some(id.into());
            self.changed.notify_all();
        }
        true
    }

    fn close(&self, number: u64) {
        let mut current = self.lock();
        if current.number == number {
            current.closed = true;
            self.changed.notify_all();
        }
    }

    // Call off the main thread, which has to be free to deliver the choice.
    fn wait(&self, number: u64, grace: Duration) -> Option<String> {
        let mut current = self.lock();
        let mut deadline = None;
        loop {
            if current.number != number {
                return None;
            }
            if let Some(choice) = current.choice.take() {
                return Some(choice);
            }
            if !current.closed {
                current = self
                    .changed
                    .wait(current)
                    .unwrap_or_else(|error| error.into_inner());
                continue;
            }
            let now = Instant::now();
            let until = *deadline.get_or_insert(now + grace);
            if now >= until {
                return None;
            }
            current = self
                .changed
                .wait_timeout(current, until - now)
                .unwrap_or_else(|error| error.into_inner())
                .0;
        }
    }
}

pub fn show(window: &WebviewWindow, items: Vec<PopupItem>) -> Result<Option<String>, &'static str> {
    let state = window.state::<Host>();
    state.menu.store(true, Ordering::SeqCst);
    let choice = ask(window, items);
    // The focus returns to the window a moment after the menu has closed.
    std::thread::sleep(Duration::from_millis(120));
    state.menu.store(false, Ordering::SeqCst);
    choice
}

fn ask(window: &WebviewWindow, items: Vec<PopupItem>) -> Result<Option<String>, &'static str> {
    let app = window.app_handle();
    let state = app.state::<Host>();
    let number = state.popups.open();
    let mut builder = MenuBuilder::new(app);
    for item in &items {
        if item.separator {
            builder = builder.separator();
            continue;
        }
        let id = Popups::item(number, &item.id);
        if let Some(checked) = item.checked {
            let built = CheckMenuItemBuilder::with_id(id, &item.label)
                .enabled(item.enabled)
                .checked(checked)
                .build(app)
                .map_err(|_| "Menu unavailable")?;
            builder = builder.item(&built);
        } else {
            let built = MenuItemBuilder::with_id(id, &item.label)
                .enabled(item.enabled)
                .build(app)
                .map_err(|_| "Menu unavailable")?;
            builder = builder.item(&built);
        }
    }
    let menu = builder.build().map_err(|_| "Menu unavailable")?;
    // Returns once the menu has closed. The main thread then handles its queue in
    // order, so this marker lands behind any choice already sent.
    window.popup_menu(&menu).map_err(|_| "Menu unavailable")?;
    let handle = app.clone();
    app.run_on_main_thread(move || handle.state::<Host>().popups.close(number))
        .map_err(|_| "Menu unavailable")?;
    Ok(state.popups.wait(number, Duration::from_millis(150)))
}

#[cfg(test)]
mod tests {
    use super::{check_items, PopupItem, Popups};
    use std::sync::Arc;
    use std::thread;
    use std::time::Duration;

    const GRACE: Duration = Duration::from_millis(40);

    fn item(id: &str, label: &str) -> PopupItem {
        PopupItem {
            id: id.into(),
            label: label.into(),
            enabled: true,
            checked: None,
            separator: false,
        }
    }

    #[test]
    fn accepts_forty_items_of_one_hundred_twenty_characters() {
        let items: Vec<_> = (0..40)
            .map(|n| item(&format!("i{n}"), &"a".repeat(120)))
            .collect();
        assert!(check_items(&items).is_ok());
    }

    #[test]
    fn rejects_too_many_items_or_long_labels() {
        let many: Vec<_> = (0..41).map(|n| item(&format!("i{n}"), "Ok")).collect();
        assert!(check_items(&many).is_err());
        assert!(check_items(&[item("a", &"b".repeat(121))]).is_err());
        assert!(check_items(&[item(&"c".repeat(121), "Ok")]).is_err());
        assert!(check_items(&[]).is_err());
    }

    fn later(popups: &Arc<Popups>, after: u64, act: impl FnOnce(&Popups) + Send + 'static) {
        let popups = popups.clone();
        thread::spawn(move || {
            thread::sleep(Duration::from_millis(after));
            act(&popups);
        });
    }

    #[test]
    fn returns_a_choice_delivered_after_the_menu_closed() {
        let popups = Arc::new(Popups::default());
        let number = popups.open();
        later(&popups, 20, move |popups| {
            popups.close(number);
            thread::sleep(Duration::from_millis(10));
            assert!(popups.choose(&Popups::item(number, "edit:one")));
        });
        assert_eq!(popups.wait(number, GRACE).as_deref(), Some("edit:one"));
    }

    #[test]
    fn returns_a_choice_delivered_before_the_wait_starts() {
        let popups = Popups::default();
        let number = popups.open();
        popups.choose(&Popups::item(number, "one"));
        popups.close(number);
        assert_eq!(popups.wait(number, GRACE).as_deref(), Some("one"));
    }

    #[test]
    fn waits_for_a_busy_main_thread_and_then_reports_a_dismissal() {
        let popups = Arc::new(Popups::default());
        let number = popups.open();
        let started = std::time::Instant::now();
        later(&popups, 120, move |popups| popups.close(number));
        assert_eq!(popups.wait(number, GRACE), None);
        assert!(started.elapsed() >= Duration::from_millis(150));
    }

    #[test]
    fn ignores_a_stale_choice_from_an_earlier_popup() {
        let popups = Popups::default();
        let first = popups.open();
        let second = popups.open();
        assert_eq!(popups.wait(first, GRACE), None);
        assert!(popups.choose(&Popups::item(first, "old")));
        popups.close(first);
        popups.close(second);
        assert_eq!(popups.wait(second, GRACE), None);
        let third = popups.open();
        popups.choose(&Popups::item(first, "old"));
        popups.choose(&Popups::item(third, "new"));
        assert_eq!(popups.wait(third, GRACE).as_deref(), Some("new"));
    }

    #[test]
    fn leaves_the_ids_of_other_menus_alone() {
        let popups = Popups::default();
        assert!(!popups.choose("settings"));
        assert!(!popups.choose("popup:"));
    }
}
