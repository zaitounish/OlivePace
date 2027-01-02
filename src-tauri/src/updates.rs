// Finds and prepares updates in the background. An update installs only on a safe quit.
// Windows only for now: other systems report that updates are unavailable.
use crate::{dashboard, locked, HostResult};
use serde::Serialize;
use std::{
    sync::{atomic::AtomicBool, Arc, Mutex},
    time::Duration,
};
use tauri::{AppHandle, Emitter, Manager, WebviewWindow};

#[derive(Clone, Copy, Default, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
#[cfg_attr(not(target_os = "windows"), allow(dead_code))]
enum Phase {
    #[default]
    Unsupported,
    Idle,
    Checking,
    Current,
    Downloading,
    Ready,
    Error,
}

// The shape of UpdateState in src/lib/update-types.ts.
#[derive(Clone, Default, Serialize)]
pub struct State {
    version: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    next: Option<String>,
    phase: Phase,
    automatic: bool,
}

#[derive(Default)]
struct Work {
    state: State,
    // Set to stop the check in progress.
    job: Option<Arc<AtomicBool>>,
    #[cfg(target_os = "windows")]
    staged: Option<windows::Staged>,
}

#[derive(Default)]
pub struct Updates(Mutex<Work>);

fn report(app: &AppHandle, work: &mut Work, phase: Phase, next: Option<String>) {
    work.state.phase = phase;
    work.state.next = next;
    let _ = app.emit_to("main", "update-change", work.state.clone());
}

pub fn start(app: &AppHandle) {
    let updates = app.state::<Updates>();
    let mut work = locked(&updates.0);
    work.state.version = app.package_info().version.to_string();
    #[cfg(target_os = "windows")]
    if windows::installed() {
        work.state.phase = Phase::Idle;
        work.state.automatic = !windows::disabled(app).is_some_and(|file| file.exists());
        let app = app.clone();
        std::thread::spawn(move || loop {
            windows::check(&app, false);
            std::thread::sleep(Duration::from_secs(60 * 60));
        });
    }
}

fn check_later(app: &AppHandle, manual: bool) {
    #[cfg(target_os = "windows")]
    {
        let app = app.clone();
        std::thread::spawn(move || windows::check(&app, manual));
    }
    #[cfg(not(target_os = "windows"))]
    let _ = (app, manual);
}

// The work is saved and no timer runs. Called once, just before the app exits.
pub fn install(app: &AppHandle) {
    #[cfg(target_os = "windows")]
    windows::install(app);
    #[cfg(not(target_os = "windows"))]
    let _ = app;
}

#[tauri::command]
pub fn update_state(window: WebviewWindow) -> HostResult<State> {
    dashboard(&window)?;
    Ok(locked(&window.state::<Updates>().0).state.clone())
}

#[tauri::command]
pub fn check_update(window: WebviewWindow) -> HostResult<()> {
    dashboard(&window)?;
    check_later(window.app_handle(), true);
    Ok(())
}

#[tauri::command]
pub fn updates_online(window: WebviewWindow) -> HostResult<()> {
    dashboard(&window)?;
    if locked(&window.state::<Updates>().0).state.phase == Phase::Error {
        check_later(window.app_handle(), false);
    }
    Ok(())
}

#[tauri::command]
pub fn auto_update(window: WebviewWindow, on: bool) -> HostResult<()> {
    dashboard(&window)?;
    #[cfg(target_os = "windows")]
    {
        let app = window.app_handle();
        if windows::enable(app, on)? {
            check_later(app, false);
        }
        Ok(())
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = on;
        Err("Updates unavailable")
    }
}

#[cfg(target_os = "windows")]
mod windows {
    use super::{locked, report, Phase, Updates};
    use crate::{
        feed::{self, Asset},
        HostResult,
    };
    use std::{
        fs,
        os::windows::process::CommandExt,
        path::{Path, PathBuf},
        process::{Command, Stdio},
        sync::{
            atomic::{AtomicBool, Ordering},
            Arc,
        },
    };
    use tauri::{AppHandle, Manager};

    const KEY: &str = include_str!("../../desktop/electron/update-key.json");
    // The release signing script reads the channel from the same file.
    const PACKAGE: &str = include_str!("../../desktop/electron/package.json");
    const DETACHED_PROCESS: u32 = 0x8;

    pub struct Staged {
        file: PathBuf,
        asset: Asset,
        version: String,
    }

    // Only a release build in its own folder may replace itself. A build for another
    // backend must never install the official one.
    fn managed(official: bool, exe: &Path, local: &Path) -> bool {
        let expected = local
            .join("Programs")
            .join("OlivePace")
            .join("olivepace.exe");
        official
            && cfg!(target_arch = "x86_64")
            && local.is_absolute()
            && exe.as_os_str().eq_ignore_ascii_case(expected.as_os_str())
    }

    pub fn installed() -> bool {
        let official = option_env!("OLIVEPACE_RELEASE_UPDATES") == Some("1");
        match (std::env::current_exe(), std::env::var_os("LOCALAPPDATA")) {
            (Ok(exe), Some(local)) => managed(official, &exe, Path::new(&local)),
            _ => false,
        }
    }

    fn previews() -> bool {
        serde_json::from_str::<serde_json::Value>(PACKAGE)
            .is_ok_and(|package| package["olivepaceChannel"] == "prerelease")
    }

    fn folder(app: &AppHandle) -> Option<PathBuf> {
        app.path()
            .app_local_data_dir()
            .ok()
            .map(|dir| dir.join("updates"))
    }

    pub fn disabled(app: &AppHandle) -> Option<PathBuf> {
        folder(app).map(|dir| dir.join("automatic-updates-disabled"))
    }

    // Returns whether a check should follow.
    pub fn enable(app: &AppHandle, on: bool) -> HostResult<bool> {
        const FAILED: &str = "Cannot save the update setting";
        let updates = app.state::<Updates>();
        let mut work = locked(&updates.0);
        if work.state.phase == Phase::Unsupported {
            return Err("Updates unavailable");
        }
        if work.state.automatic == on {
            return Ok(false);
        }
        let file = disabled(app).ok_or(FAILED)?;
        if on {
            fs::remove_file(file).map_err(|_| FAILED)?;
        } else {
            fs::create_dir_all(file.parent().ok_or(FAILED)?).map_err(|_| FAILED)?;
            fs::write(file, "off").map_err(|_| FAILED)?;
        }
        if let Some(job) = work.job.take() {
            job.store(true, Ordering::SeqCst);
        }
        work.staged = None;
        work.state.automatic = on;
        report(app, &mut work, Phase::Idle, None);
        Ok(on)
    }

    // Blocks until the check and the download are done.
    pub fn check(app: &AppHandle, manual: bool) {
        let updates = app.state::<Updates>();
        let job = Arc::new(AtomicBool::new(false));
        {
            let mut work = locked(&updates.0);
            if work.state.phase == Phase::Unsupported
                || work.job.is_some()
                || (!manual && !work.state.automatic)
            {
                return;
            }
            work.job = Some(job.clone());
            report(app, &mut work, Phase::Checking, None);
        }
        let result = prepare(app, &job);
        let mut work = locked(&updates.0);
        // Stopped: whoever did that has already reported what comes next.
        if job.load(Ordering::SeqCst) {
            return;
        }
        work.job = None;
        match result {
            Ok(staged) => work.staged = staged,
            Err(_) if work.staged.is_some() => (),
            Err(_) => return report(app, &mut work, Phase::Error, None),
        }
        let next = work.staged.as_ref().map(|staged| staged.version.clone());
        let phase = if next.is_some() {
            Phase::Ready
        } else {
            Phase::Current
        };
        report(app, &mut work, phase, next);
    }

    fn prepare(app: &AppHandle, job: &AtomicBool) -> feed::Result<Option<Staged>> {
        let current = app.package_info().version.to_string();
        let folder = folder(app).ok_or("No update folder")?;
        feed::tidy(&folder, &current);
        let key = feed::publisher(KEY)?;
        let Some((release, asset)) = feed::discover(&current, previews(), &key, job)? else {
            return Ok(None);
        };
        {
            let updates = app.state::<Updates>();
            let mut work = locked(&updates.0);
            if job.load(Ordering::SeqCst) {
                return Err("Stopped");
            }
            report(
                app,
                &mut work,
                Phase::Downloading,
                Some(release.version.clone()),
            );
        }
        let file = feed::stage(&folder, &release, &asset, job)?;
        Ok(Some(Staged {
            file,
            asset,
            version: release.version,
        }))
    }

    // A changed package or a refusal by Windows must never prevent a normal exit.
    pub fn install(app: &AppHandle) {
        let updates = app.state::<Updates>();
        let staged = locked(&updates.0).staged.take();
        let Some(staged) = staged else {
            return;
        };
        // Held open until the installer has started, so it is the file that was verified.
        let Ok(_held) = feed::verify_package(&staged.file, &staged.asset) else {
            return;
        };
        let _ = Command::new(&staged.file)
            .args(["/S", "/UPDATE"])
            .arg(format!("/OLIVEPACEPID={}", std::process::id()))
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .creation_flags(DETACHED_PROCESS)
            .spawn();
    }

    #[cfg(test)]
    mod tests {
        use super::{managed, previews};
        use std::path::Path;

        #[test]
        fn replaces_only_an_official_installation() {
            let local = Path::new("C:\\User");
            let exe = Path::new("C:\\User\\Programs\\OlivePace\\OlivePace.exe");
            assert!(managed(true, exe, local));
            assert!(!managed(false, exe, local));
            assert!(!managed(true, Path::new("C:\\Other\\olivepace.exe"), local));
            assert!(!managed(true, exe, Path::new("User")));
        }

        #[test]
        fn reads_the_channel() {
            assert!(previews());
        }
    }
}
