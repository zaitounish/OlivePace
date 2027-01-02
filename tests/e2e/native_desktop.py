"""Check the built Windows app itself: windows, tray panel, credentials, close and quit.

Opens real windows for about a minute. Uses an empty browser profile and a synthetic credential.
Usage: native_desktop.py [path to olivepace.exe]
"""

import ctypes
import ctypes.wintypes as wt
import os
import socket
import subprocess
import sys
import tempfile
import time
from pathlib import Path

os.environ["SE_AVOID_STATS"] = "true"

from selenium import webdriver

ROOT = Path(__file__).resolve().parents[2]
EXE = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "src-tauri/target/release/olivepace.exe"
user = ctypes.WinDLL("user32")
user.SetProcessDpiAwarenessContext(ctypes.c_void_p(-4))
user.GetForegroundWindow.restype = wt.HWND
user.GetWindowLongPtrW.restype = ctypes.c_ssize_t
user.GetWindowLongPtrW.argtypes = [wt.HWND, ctypes.c_int]
user.PostMessageW.argtypes = [wt.HWND, wt.UINT, wt.WPARAM, wt.LPARAM]
TOPMOST, WM_CLOSE, WM_KEYDOWN, ESCAPE = 0x8, 0x10, 0x100, 0x1B
failed = []


def note(ok, name, detail=""):
    print("PASS " if ok else "FAIL ", name, detail if detail or ok else "")
    if not ok:
        failed.append(name)


def until(test, seconds=8):
    end = time.time() + seconds
    while True:
        value = test()
        if value or time.time() > end:
            return value
        time.sleep(0.05)


def windows(pid):
    """Visible top-level windows of one process: handle to (x, y, w, h)."""
    found = {}

    @ctypes.WINFUNCTYPE(wt.BOOL, wt.HWND, wt.LPARAM)
    def each(handle, _):
        owner = wt.DWORD()
        user.GetWindowThreadProcessId(wt.HWND(handle), ctypes.byref(owner))
        if owner.value == pid and user.IsWindowVisible(wt.HWND(handle)):
            box = wt.RECT()
            user.GetClientRect(wt.HWND(handle), ctypes.byref(box))
            at = wt.RECT()
            user.GetWindowRect(wt.HWND(handle), ctypes.byref(at))
            if box.right and box.bottom:
                found[handle] = (at.left, at.top, box.right, box.bottom)
        return True

    user.EnumWindows(each, 0)
    return found


def style(handle):
    return user.GetWindowLongPtrW(wt.HWND(handle), -20)


def start(profile):
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        port = probe.getsockname()[1]
    env = dict(os.environ, WEBVIEW2_USER_DATA_FOLDER=profile,
               WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=f"--remote-debugging-port={port}")
    began = time.time()
    app = subprocess.Popen([str(EXE)], env=env)
    shown = until(lambda: windows(app.pid), 20)
    note(shown, "Main window opens", f"{time.time() - began:.1f}s")
    options = webdriver.EdgeOptions()
    options.debugger_address = f"127.0.0.1:{port}"
    driver = webdriver.Edge(options=options)
    driver.set_script_timeout(10)
    until(lambda: driver.execute_script("return !!window.oliveDesktop"))
    return app, driver, next(iter(shown))


def call(driver, code):
    """The resolved value, or "error: reason"."""
    return driver.execute_async_script(
        "const done = arguments[arguments.length - 1];"
        f"(async () => {code})().then((v) => done(v ?? null), (e) => done('error: ' + e));")


def page(driver, file):
    for handle in driver.window_handles:
        driver.switch_to.window(handle)
        if file in driver.current_url:
            return True
    return False


def check(app, driver, main):
    home = driver.current_window_handle

    def extra():
        return [handle for handle in windows(app.pid) if handle != main]

    def on_main():
        driver.switch_to.window(home)

    scale = user.GetDpiForWindow(wt.HWND(main)) / 96
    host = "window.oliveDesktop"
    text = until(lambda: driver.execute_script("return document.body.innerText").strip())
    note(bool(text), "Dashboard renders", f"{len(text)} characters, signed out")

    key, value = "sb-native-check-auth-token", "x" * 5000 + "زيتون"
    call(driver, f"{host}.write('{key}', 'x'.repeat(5000) + 'زيتون')")
    note(call(driver, f"{host}.read('{key}')") == value, "Credential in several parts is kept")
    call(driver, f"{host}.write('{key}', null)")
    note(call(driver, f"{host}.read('{key}')") is None, "Credential is removed")
    note(str(call(driver, f"{host}.read('other')")).startswith("error"), "Other keys are refused")

    empty = "{tray: true, startup: false, toggle: '', focus: '', floating: '', add: '', panelStyle: 'day'}"
    answer = call(driver, f"{host}.configure({empty}, false, 'en')")
    note(answer in (True, False), "Tray starts", str(answer))

    sizes = {"minimal": (190, 60), "compact": (284, 92), "expanded": (330, 192)}
    for display, (width, height) in sizes.items():
        answer = call(driver, f"{host}.openTimer('{display}')")
        timer = until(extra)
        if not timer:
            note(False, f"Timer {display}", str(answer))
            continue
        x, y, w, h = windows(app.pid)[timer[0]]
        right = abs(w - width * scale) <= 2 and abs(h - height * scale) <= 2
        note(right, f"Timer {display} size", f"{w}x{h} at {scale:g}x")
        if display == "minimal":
            note(user.GetForegroundWindow() != timer[0], "Timer leaves the focus alone")
            note(bool(style(timer[0]) & TOPMOST), "Timer stays on top")
    timer = extra()
    if timer and until(lambda: page(driver, "floating.html")):
        until(lambda: driver.execute_script("return !!window.oliveCompanion"))
        call(driver, "window.oliveCompanion.pin(false)")
        note(until(lambda: not style(timer[0]) & TOPMOST), "Timer unpins")
        call(driver, "window.oliveCompanion.pin(true)")
        note(until(lambda: style(timer[0]) & TOPMOST), "Timer pins")
        refused = call(driver, "window.__TAURI_INTERNALS__.invoke('read_session', {key: 'sb-a-auth-token'})")
        note(str(refused).startswith("error"), "Timer cannot read credentials")
    else:
        note(False, "Timer page loads")
    on_main()
    call(driver, f"{host}.closeTimer()")
    note(until(lambda: not extra()), "Timer closes")

    for state in ("running: true, paused: false, progress: 0.4", "running: false, paused: true, progress: 0.4",
                  "running: true, paused: false, progress: 2"):
        answer = call(driver, "window.__TAURI_INTERNALS__.invoke('timer_state', "
                              f"{{state: {{active: true, label: 'Check', {state}}}}})")
        note(answer is None, "Taskbar and tray icon accept a state", str(answer or ""))
    call(driver, "window.__TAURI_INTERNALS__.invoke('timer_state', "
                 "{state: {active: false, running: false, paused: false, progress: -1, label: 'OlivePace'}})")

    for look in ("day", "calm", "scenery", "dial", "mini"):
        call(driver, f"{host}.panelStyle('{look}')")
        # Using another app closes the panel, so a busy computer gets more than one try.
        for _ in range(3):
            answer = call(driver, f"{host}.openPanel()")
            shown = until(lambda: [box for handle, box in windows(app.pid).items() if handle != main], 3)
            if shown:
                break
        if not shown:
            note(False, f"Panel {look}", str(answer))
            continue
        x, y, w, h = shown[0]
        area = wt.RECT()
        user.SystemParametersInfoW(0x30, 0, ctypes.byref(area), 0)
        inside = w and area.left <= x and area.top <= y and x + w <= area.right and y + h <= area.bottom
        note(bool(inside), f"Panel {look} is on screen", f"{w}x{h} at {x},{y}")
        if page(driver, "panel.html"):
            driver.execute_script("window.oliveCompanion.close()")
        gone = until(lambda: not extra())
        on_main()
        note(gone, f"Panel {look} closes")

    call(driver, f"{host}.openPanel()")
    opened = until(extra)
    time.sleep(0.4)
    user.SetForegroundWindow(wt.HWND(main))
    closed = until(lambda: not extra(), 3)
    note(opened and closed, "Panel closes when it loses the focus")
    if not closed and page(driver, "panel.html"):
        driver.execute_script("window.oliveCompanion.close()")
    on_main()

    user.FindWindowW.restype = wt.HWND
    for _ in range(3):
        user.SetForegroundWindow(wt.HWND(main))
        driver.execute_script(f"window.chosen = 'open'; {host}.popup([{{id: 'a', label: 'Check'}}])"
                              ".then((v) => { window.chosen = v ?? 'none'; }, (e) => { window.chosen = 'error: ' + e; });")
        menu = until(lambda: user.FindWindowW("#32768", None), 4)
        if menu:
            user.PostMessageW(menu, WM_KEYDOWN, ESCAPE, 0)
            user.PostMessageW(wt.HWND(main), WM_KEYDOWN, ESCAPE, 0)
        chosen = until(lambda: (lambda v: v != "open" and v)(driver.execute_script("return window.chosen")), 4)
        if menu:
            break
    note(menu and chosen == "none", "Native menu opens and is dismissed", str(chosen))

    user.PostMessageW(wt.HWND(main), WM_CLOSE, 0, 0)
    hidden = until(lambda: not windows(app.pid))
    note(hidden and app.poll() is None, "Closing keeps the app in the tray")
    second = subprocess.Popen([str(EXE)])
    note(until(lambda: main in windows(app.pid)), "Opening it again brings the window back")
    note(until(lambda: second.poll() is not None), "Only one copy runs")


def leave(app, driver):
    try:
        call(driver, "window.__TAURI_INTERNALS__.invoke('quit_app')")
    except Exception:
        pass  # The page closes while it answers.
    began = time.time()
    note(until(lambda: app.poll() is not None, 8), "Quit ends the app", f"{time.time() - began:.1f}s")


def main():
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as profile:
        app, driver, window = start(profile)
        try:
            check(app, driver, window)
            user.SetWindowPos(wt.HWND(window), None, 140, 120, 1100, 760, 0x14)
            time.sleep(0.5)
            at = windows(app.pid)[window]
            leave(app, driver)
            app, driver, window = start(profile)
            time.sleep(0.5)
            home = driver.current_window_handle
            call(driver, "window.oliveDesktop.openTimer('minimal')")
            small = until(lambda: [box for handle, box in windows(app.pid).items() if handle != window])
            scale = user.GetDpiForWindow(wt.HWND(window)) / 96
            note(small and abs(small[0][2] - 190 * scale) <= 2, "Another display after a restart gets its own size")
            driver.switch_to.window(home)
            call(driver, "window.oliveDesktop.closeTimer()")
            now = windows(app.pid)[window]
            note(all(abs(a - b) <= 2 for a, b in zip(at, now)), "Window returns to its place", f"{at} {now}")
            leave(app, driver)
        finally:
            if app.poll() is None:
                app.kill()
            driver.service.stop()
    print(f"{len(failed)} failed")
    sys.exit(bool(failed))


main()
