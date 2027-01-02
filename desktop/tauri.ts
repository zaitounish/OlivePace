import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { DesktopHost, Shortcut } from "@/lib/desktop";
import type { UpdateState } from "@/lib/update-types";

function subscribe<T>(event: string, receive: (value: T) => void) {
  const pending = listen<T>(event, ({ payload }) => receive(payload));
  return () => { void pending.then((off) => off()); };
}

let recording = false;
let flush: (() => Promise<boolean>) | undefined;
// An update may replace the app only after a safe answer.
subscribe("prepare-quit", () => {
  void Promise.resolve(flush ? flush() : navigator.onLine).then(
    (safe) => invoke("confirm_quit", { safe }),
    () => invoke("confirm_quit", { safe: false }),
  );
});
window.addEventListener("online", () => { void invoke("updates_online"); });

// "platform" and "backdrop" stay unset: they make room for window buttons drawn over the
// page, and this window keeps the title bar of the system.
const host: DesktopHost = {
  configure: (options, save, locale) => invoke("configure", { options, save, locale }),
  openTimer: (display, resizeOnly = false) => invoke("open_timer", { display, resizeOnly }),
  closeTimer: () => { void invoke("close_timer"); },
  status: (text) => { void invoke("timer_status", { text }); },
  onShortcut: (handle) => subscribe<Shortcut>("shortcut", handle),
  onQuit: (handler) => {
    flush = handler;
    return () => { flush = undefined; };
  },
  updates: {
    read: () => invoke("update_state"),
    check: () => invoke("check_update"),
    enable: (on) => invoke("auto_update", { on }),
    showPackage: async () => {},
    subscribe: (notify) => subscribe<UpdateState>("update-change", notify),
  },
  onMenu: (handle) => subscribe<string>("menu", handle),
  popup: (items) => invoke("popup", { items }),
  record: async (on) => {
    recording = on;
    await invoke("record", { on });
  },
  theme: ({ theme }) => { void invoke("set_theme", { theme }); },
  timerState: (state) => { void invoke("timer_state", { state }); },
  panelStyle: (style) => invoke("panel_style", { style }),
  openPanel: (add = false) => invoke("open_panel", { add }),
  permission: () => invoke("request_alerts"),
  notify: (message) => invoke("notify", { message }),
  callback: (project) => invoke("prepare_oauth", { project }),
  authorize: (url) => invoke("authorize", { url }),
  read: (key) => invoke("read_session", { key }),
  write: (key, value) => invoke("write_session", { key, value }),
};

window.oliveDesktop = Object.freeze(host);

window.addEventListener("keydown", (event) => {
  if (recording || event.repeat || event.altKey || event.shiftKey || !event.ctrlKey) return;
  const command = { KeyQ: "quit_app", KeyW: "close_dashboard" }[event.code];
  if (!command) return;
  event.preventDefault();
  void invoke(command);
}, true);
