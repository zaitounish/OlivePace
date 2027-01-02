import {
  app, BrowserWindow, globalShortcut, ipcMain, Menu, nativeTheme, Notification, protocol, screen, session, shell, Tray,
  type MenuItemConstructorOptions,
} from "electron";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { release } from "node:os";
import { join } from "node:path";
import { createPublicKey } from "node:crypto";
import { spawn } from "node:child_process";
import { once } from "node:events";
import {
  initialDesktop, shortcuts, validDesktop, validPanelStyle,
  type DesktopOptions, type DesktopPanelStyle, type DesktopPopupItem,
} from "../../src/lib/desktop";
import { clampFloatingBounds, clampSize, clampWindowBounds, type Rect } from "./bounds";
import { loopback } from "./authorization";
import { readSession, writeSession } from "./storage";
import { UpdateService } from "./update-service";
import { installedTarget } from "./updates";
import { spki } from "./update-key.json";
import metadata from "./package.json";

const appId = "app.olivepace.desktop";
const toastId = "{E6364549-332C-4505-BED3-13EF622B81B6}";
const origin = "olivepace://app";
const ui = join(__dirname, "ui");
const win11 = process.platform === "win32" && Number(release().split(".")[2] ?? 0) >= 22621;
const panelWidth = 312;
const panelMargin = 8;
const panelGap = 6;
const sameClickMs = 250;
const extensions: Record<string, string> = {
  js: "text/javascript", html: "text/html", css: "text/css", svg: "image/svg+xml",
  png: "image/png", jpg: "image/jpeg", webp: "image/webp", woff2: "font/woff2", txt: "text/plain",
};
const policy = [
  "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'",
  "font-src 'self'", "img-src 'self' data:", "connect-src 'self' https://*.supabase.co wss://*.supabase.co",
  "object-src 'none'", "base-uri 'none'", "frame-ancestors 'none'", "frame-src 'none'", "form-action 'none'",
].join("; ");

let dashboard: BrowserWindow | null = null;
let timer: BrowserWindow | null = null;
let panel: BrowserWindow | null = null;
let tray: Tray | null = null;
let trayPaused = false;
let panelClosedAt = 0;
const dashboardMin = { width: 360, height: 520 };
const floatingMin = { width: 180, height: 56 };
const floatingMax = { width: 540, height: 380 };
let currentDisplay = "compact";
let floatingPinned = true;
let panelPopupOpen = 0;
let gesture: { kind: "drag" | "resize"; startCursor: Electron.Point; startBounds: Rect } | null = null;
let previous: DesktopOptions = { ...initialDesktop, tray: true, panelStyle: "day" };
let recording = false;
let quitting = false;
let exiting = false;
let auth: Awaited<ReturnType<typeof loopback>> | undefined;
let tooltip = "OlivePace";
let updates: UpdateService;

function styleFile() {
  return join(app.getPath("userData"), "panel-style.txt");
}

function loadPanelStyle(): DesktopPanelStyle {
  try {
    const raw = readFileSync(styleFile(), "utf8").trim();
    if (validPanelStyle(raw)) return raw;
  } catch { /* Default to My day. */ }
  return "day";
}

function savePanelStyle(style: DesktopPanelStyle) {
  mkdirSync(app.getPath("userData"), { recursive: true });
  writeFileSync(styleFile(), style, "utf8");
}

let currentStyle: DesktopPanelStyle = "day";

function startUpdates() {
  const target = installedTarget({
    official: process.env.OLIVEPACE_RELEASE_UPDATES === "1", packaged: app.isPackaged,
    platform: process.platform, arch: process.arch, exe: process.execPath,
    localAppData: process.env.LOCALAPPDATA, appDir: process.env.APPDIR, appImage: process.env.APPIMAGE,
  });
  updates = new UpdateService({
    target, version: app.getVersion(), appImage: process.env.APPIMAGE,
    folder: join(app.getPath("userData"), "updates"),
    key: createPublicKey({ key: Buffer.from(spki, "base64"), format: "der", type: "spki" }),
    previews: metadata.olivepaceChannel === "prerelease",
    changed: (state) => {
      if (dashboard && !dashboard.isDestroyed()) dashboard.webContents.send("update-change", state);
    },
    reveal: file => shell.showItemInFolder(file),
    applyWindows: async file => {
      const installer = spawn(file, ["/S", "/OLIVEPACEPID=" + process.pid], {
        detached: true, stdio: "ignore", windowsHide: true, shell: false,
      });
      await once(installer, "spawn");
      installer.unref();
    },
  });
  void updates.check();
  setInterval(() => { void updates.check(); }, 60 * 60_000).unref();
}

function restore() {
  if (!dashboard || dashboard.isDestroyed()) return;
  if (dashboard.isMinimized()) dashboard.restore();
  dashboard.show();
  dashboard.focus();
}

function toHexColor(value: unknown, fallback: string) {
  if (typeof value !== "string") return fallback;
  const trimmed = value.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed;
  const rgb = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/.exec(trimmed);
  if (rgb) {
    return "#" + [rgb[1], rgb[2], rgb[3]]
      .map((part) => Math.max(0, Math.min(255, Number(part))).toString(16).padStart(2, "0"))
      .join("");
  }
  const srgb = /^color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)/.exec(trimmed);
  if (!srgb) return fallback;
  return "#" + [srgb[1], srgb[2], srgb[3]]
    .map((part) => Math.max(0, Math.min(255, Math.round(Number(part) * 255))).toString(16).padStart(2, "0"))
    .join("");
}

function workAreas() {
  const primary = screen.getPrimaryDisplay();
  return [primary.workArea, ...screen.getAllDisplays().filter(d => d.id !== primary.id).map(d => d.workArea)];
}

type WindowFile = "window-bounds.json" | "floating-bounds.json" | "floating-prefs.json";

function readWindowFile(file: WindowFile): Partial<Rect> & { pinned?: unknown } {
  try {
    const value = JSON.parse(readFileSync(join(app.getPath("userData"), file), "utf8"));
    if (value && typeof value === "object") return value;
  } catch { /* Missing or unreadable settings use defaults. */ }
  return {};
}

function writeWindowFile(file: WindowFile, value: Rect | { pinned: boolean }) {
  try {
    const directory = app.getPath("userData");
    mkdirSync(directory, { recursive: true });
    writeFileSync(join(directory, file), JSON.stringify(value), "utf8");
  } catch { /* A read-only profile must not interrupt the timer or block quit. */ }
}

function rememberBounds(view: BrowserWindow, file: "window-bounds.json" | "floating-bounds.json") {
  let pending: Rect | undefined;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  function flush() {
    clearTimeout(timeout);
    if (pending) writeWindowFile(file, pending);
    pending = undefined;
  }
  function capture() {
    if (view.isDestroyed() || view.isMinimized() || view.isMaximized() || view.isFullScreen()) return;
    pending = view.getBounds();
    clearTimeout(timeout);
    timeout = setTimeout(flush, 280);
  }
  function save() {
    capture();
    flush();
  }
  view.on("move", capture);
  view.on("resize", capture);
  view.on("moved", capture);
  view.on("resized", capture);
  app.on("before-quit", save);
  view.on("close", save);
  view.once("closed", () => {
    app.off("before-quit", save);
    flush();
  });
  return save;
}

function timerSize(display: string): [number, number] {
  return display === "minimal" ? [190, 60]
    : display === "expanded" ? [330, 192] : [284, 92];
}

function applyFloatingPin(view: BrowserWindow, pinned: boolean) {
  view.setAlwaysOnTop(pinned, pinned ? "screen-saver" : "normal");
  view.setVisibleOnAllWorkspaces(pinned);
}

function panelBounds(height: number) {
  const anchor = tray ? tray.getBounds() : { x: 0, y: 0, width: 0, height: 0 };
  const center = anchor.width > 0 || anchor.height > 0
    ? { x: Math.round(anchor.x + anchor.width / 2), y: Math.round(anchor.y + anchor.height / 2) }
    : screen.getCursorScreenPoint();
  const { workArea: area } = screen.getDisplayNearestPoint(center);
  const h = Math.min(640, Math.max(54, Math.ceil(height)));
  const rawX = anchor.width > 0 ? Math.round(anchor.x + anchor.width / 2 - panelWidth / 2) : area.x + area.width - panelWidth - panelMargin;
  const x = Math.max(area.x + panelMargin, Math.min(rawX, area.x + area.width - panelWidth - panelMargin));
  // Anchor above bottom taskbars (Windows) or below top panels (Linux).
  const onBottom = anchor.height > 0 ? center.y > area.y + area.height / 2 : process.platform === "win32";
  const rawY = onBottom
    ? (anchor.height > 0 ? anchor.y - h - panelGap : area.y + area.height - h - panelMargin)
    : (anchor.height > 0 ? anchor.y + anchor.height + panelGap : area.y + panelMargin);
  const y = Math.max(area.y + panelMargin, Math.min(rawY, area.y + area.height - h - panelMargin));
  return { x, y, width: panelWidth, height: h };
}

function closePanel() {
  if (!panel || panel.isDestroyed()) return;
  panel.destroy();
  panel = null;
  panelClosedAt = Date.now();
}

function openPanel(add = false) {
  if (panel && !panel.isDestroyed()) {
    if (add) panel.webContents.send("panel-add");
    panel.focus();
    return;
  }
  const url = `${origin}/panel.html?style=${encodeURIComponent(currentStyle)}${add ? "&add=1" : ""}`;
  const view = new BrowserWindow({
    width: panelWidth, height: 220, useContentSize: true, title: "OlivePace", icon: join(ui, "icon-192.png"),
    show: false, frame: false, resizable: false, alwaysOnTop: true, skipTaskbar: true, hasShadow: true,
    transparent: true, backgroundColor: "#00000000",
    webPreferences: {
      nodeIntegration: false, contextIsolation: true, sandbox: true, webSecurity: true,
      devTools: false, webviewTag: false, backgroundThrottling: false,
      preload: join(__dirname, "companion-preload.cjs"),
    },
  });
  harden(view, origin + "/panel.html");
  panelPopupOpen = 0;
  view.on("blur", () => {
    if (panel === view && !panelPopupOpen) closePanel();
  });
  view.on("closed", () => {
    if (panel === view) panel = null;
    panelClosedAt = Date.now();
  });
  panel = view;
  void view.loadURL(url);
}

function mapAccelerator(input: Electron.Input): string | null {
  if (recording || input.type !== "keyDown" || input.isAutoRepeat || input.alt) return null;
  const mod = input.control || (process.platform === "darwin" && input.meta);
  if (!mod || input.shift) return null;
  const key = input.key.toLowerCase();
  if (key === "q") return "quit";
  if (key === "w") return "close";
  return null;
}

function harden(view: BrowserWindow, expectedPage: string) {
  view.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  view.webContents.on("will-navigate", (event, url) => {
    if (url.split(/[?#]/)[0] !== expectedPage) event.preventDefault();
  });
  view.webContents.on("will-redirect", (event) => event.preventDefault());
  view.webContents.on("will-attach-webview", (event) => event.preventDefault());
}

function openDashboard() {
  const page = origin + "/index.html";
  const dark = nativeTheme.shouldUseDarkColors;
  const bounds = clampWindowBounds(readWindowFile("window-bounds.json"), workAreas(),
    { x: 0, y: 0, width: 1180, height: 760 }, dashboardMin);
  const view = new BrowserWindow({
    ...bounds, title: "OlivePace", icon: join(ui, "icon-192.png"),
    show: false, resizable: true, autoHideMenuBar: true,
    minWidth: dashboardMin.width, minHeight: dashboardMin.height,
    ...(process.platform === "win32" ? {
      titleBarStyle: "hidden" as const,
      titleBarOverlay: { color: "#00000000", symbolColor: dark ? "#edf6f2" : "#172822", height: 36 },
    } : {}),
    ...(win11
      ? { transparent: false, backgroundColor: "#00000000", backgroundMaterial: "mica" as const }
      : { backgroundColor: dark ? "#1b2522" : "#ffffff" }),
    webPreferences: {
      nodeIntegration: false, contextIsolation: true, sandbox: true, webSecurity: true,
      devTools: false, webviewTag: false, backgroundThrottling: false,
      preload: join(__dirname, "preload.cjs"),
    },
  });
  harden(view, page);
  rememberBounds(view, "window-bounds.json");
  view.webContents.on("before-input-event", (event, input) => {
    const id = mapAccelerator(input);
    if (!id) return;
    event.preventDefault();
    if (id === "quit") return requestExit();
    if (id === "close") {
      if (previous.tray) view.hide();
      else requestExit();
      return;
    }
    view.webContents.send("menu", id);
  });
  view.webContents.on("render-process-gone", () => {
    timer?.destroy();
    closePanel();
    if (!quitting && !view.isDestroyed()) view.reload();
  });
  view.once("ready-to-show", () => view.show());
  void view.loadURL(page);
  return view;
}

let saveFloatingBounds: (() => void) | undefined;

function openFloating(display: string) {
  const [width, height] = timerSize(display);
  const areas = workAreas();
  const area = areas[0]!;
  const fallback = { x: area.x + area.width - width - 24, y: area.y + area.height - height - 24, width, height };
  const bounds = clampFloatingBounds(readWindowFile("floating-bounds.json"), areas, floatingMin, floatingMax, fallback);
  const page = origin + "/floating.html";
  const view = new BrowserWindow({
    ...bounds, title: "OlivePace", icon: join(ui, "icon-192.png"),
    show: false, frame: false, resizable: true, alwaysOnTop: floatingPinned, skipTaskbar: true, hasShadow: true,
    maximizable: false, minimizable: false, fullscreenable: false,
    minWidth: floatingMin.width, minHeight: floatingMin.height,
    maxWidth: floatingMax.width, maxHeight: floatingMax.height,
    transparent: true, backgroundColor: "#00000000",
    webPreferences: {
      nodeIntegration: false, contextIsolation: true, sandbox: true, webSecurity: true,
      devTools: false, webviewTag: false, backgroundThrottling: false,
      preload: join(__dirname, "companion-preload.cjs"),
    },
  });
  harden(view, page);
  saveFloatingBounds = rememberBounds(view, "floating-bounds.json");
  const pin = () => applyFloatingPin(view, floatingPinned);
  view.on("show", pin);
  view.on("blur", pin);
  view.on("closed", () => {
    if (timer === view) {
      timer = null;
      gesture = null;
      saveFloatingBounds = undefined;
    }
  });
  view.webContents.on("render-process-gone", () => {
    if (!quitting && !view.isDestroyed()) load();
  });
  const load = () => void view.loadURL(`${page}?pinned=${floatingPinned ? 1 : 0}`);
  view.once("ready-to-show", () => {
    pin();
    view.showInactive();
  });
  load();
  return view;
}

function requestExit() {
  if (quitting) return;
  quitting = true;
  let finishing = false;
  const finish = (safe = false) => {
    if (finishing) return;
    finishing = true;
    const done = () => {
      exiting = true;
      app.quit();
    };
    if (updates) void updates.quit(safe && !auth).finally(done);
    else done();
  };
  if (!dashboard || dashboard.isDestroyed()) return finish();
  ipcMain.once("confirm-quit", (event, safe) => { if (trusted(event)) finish(safe === true); });
  dashboard.webContents.send("prepare-quit");
  setTimeout(finish, 3000);
}

function trayIconPath() {
  const name = trayPaused ? "menu-paused.png" : "menu.png";
  const candidate = join(ui, name);
  return existsSync(candidate) ? candidate : join(ui, "icon-192.png");
}

function setTray(enabled: boolean, arabic: boolean) {
  if (!enabled) {
    closePanel();
    tray?.destroy();
    tray = null;
    return;
  }
  if (!tray) {
    tray = new Tray(trayIconPath());
    tray.on("click", () => {
      if (panel && !panel.isDestroyed()) return closePanel();
      if (Date.now() - panelClosedAt < sameClickMs) return;
      openPanel(false);
    });
  } else {
    tray.setImage(trayIconPath());
  }
  tray.setToolTip(tooltip);
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: arabic ? "افتح أوليف بيس" : "Open OlivePace", click: restore },
    { label: arabic ? "المؤقت العايم" : "Floating timer",
      click: () => dashboard?.webContents.send("shortcut", "floating") },
    { type: "separator" },
    { label: arabic ? "خروج" : "Quit", click: requestExit },
  ]));
}

function register(options: DesktopOptions) {
  globalShortcut.unregisterAll();
  if (recording) return;
  for (const name of shortcuts) {
    const shortcut = options[name];
    if (!shortcut) continue;
    if (!globalShortcut.register(shortcut, () => {
      if (name === "focus") restore();
      if (name === "add") {
        if (previous.tray) openPanel(true);
        else {
          restore();
          dashboard?.webContents.send("menu", "new");
        }
        return;
      }
      dashboard?.webContents.send("shortcut", name);
    })) throw new Error("Shortcut unavailable");
  }
}

function startup(save: boolean, enabled: boolean) {
  if (!app.isPackaged) {
    if (save && enabled) throw new Error("Install OlivePace first");
    return false;
  }
  if (process.platform !== "linux") {
    if (save) app.setLoginItemSettings({ openAtLogin: enabled, name: appId });
    return app.getLoginItemSettings().openAtLogin;
  }
  const directory = join(app.getPath("appData"), "autostart");
  const file = join(directory, "app.olivepace.desktop.desktop");
  if (save && enabled) {
    const path = process.env.APPIMAGE || process.execPath;
    if (!/^\/[\p{L}\p{N}_./()+ -]+$/u.test(path)) throw new Error("Invalid startup path");
    mkdirSync(directory, { recursive: true });
    writeFileSync(file, '[Desktop Entry]\nType=Application\nName=OlivePace\nExec="' + path + '"\n');
  } else if (save) rmSync(file, { force: true });
  return existsSync(file);
}

// Windows associates desktop notifications with the installed Start Menu
// shortcut. Only update a link that already points to this exact executable.
function notificationsAvailable() {
  if (!Notification.isSupported()) return false;
  if (process.platform !== "win32") return true;
  if (!app.isPackaged) return false;
  const link = join(app.getPath("appData"), "Microsoft", "Windows", "Start Menu", "Programs", "OlivePace.lnk");
  try {
    const current = shell.readShortcutLink(link);
    if (current.target.toLowerCase() !== process.execPath.toLowerCase()) return false;
    if (current.appUserModelId === appId && current.toastActivatorClsid?.toUpperCase() === toastId) return true;
    return shell.writeShortcutLink(link, "update", {
      target: process.execPath, appUserModelId: appId, toastActivatorClsid: toastId,
    });
  } catch {
    return false;
  }
}

function trusted(event: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent) {
  return !!dashboard && !dashboard.isDestroyed() && event.sender === dashboard.webContents &&
    event.senderFrame === dashboard.webContents.mainFrame &&
    event.senderFrame.url.split(/[?#]/)[0] === origin + "/index.html";
}

function trustedCompanion(event: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent) {
  const fromPanel = !!panel && !panel.isDestroyed() && event.sender === panel.webContents &&
    event.senderFrame === panel.webContents.mainFrame &&
    event.senderFrame.url.split(/[?#]/)[0] === origin + "/panel.html";
  const fromTimer = !!timer && !timer.isDestroyed() && event.sender === timer.webContents &&
    event.senderFrame === timer.webContents.mainFrame &&
    event.senderFrame.url.split(/[?#]/)[0] === origin + "/floating.html";
  return fromPanel || fromTimer;
}

function trustedTimer(event: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent) {
  return timer && !timer.isDestroyed() && event.sender === timer.webContents && trustedCompanion(event) ? timer : null;
}

function registerGesture(kind: "drag" | "resize") {
  ipcMain.on(`companion-${kind}-start`, event => {
    const view = trustedTimer(event);
    if (!view) return;
    gesture = { kind, startCursor: screen.getCursorScreenPoint(), startBounds: view.getBounds() };
  });
  ipcMain.on(`companion-${kind}-move`, event => {
    const view = trustedTimer(event);
    if (!view || gesture?.kind !== kind) return;
    const { startCursor, startBounds } = gesture;
    const cursor = screen.getCursorScreenPoint();
    const dx = cursor.x - startCursor.x;
    const dy = cursor.y - startCursor.y;
    const { x, y, width, height } = startBounds;
    view.setBounds(kind === "drag"
      ? { x: x + dx, y: y + dy, width, height }
      : { x, y, ...clampSize(width + dx, height + dy, floatingMin, floatingMax) });
  });
  ipcMain.on(`companion-${kind}-end`, event => {
    if (!trustedTimer(event) || gesture?.kind !== kind) return;
    gesture = null;
    saveFloatingBounds?.();
  });
}

function handle<T extends unknown[]>(name: string, fn: (...args: T) => unknown) {
  ipcMain.handle(name, (event, ...args: T) => {
    if (!trusted(event)) throw new Error("Dashboard only");
    return fn(...args);
  });
}

function checkPopupItems(items: unknown): items is DesktopPopupItem[] {
  if (!Array.isArray(items) || !items.length || items.length > 40) return false;
  return items.every((item) => {
    if (!item || typeof item !== "object") return false;
    const row = item as DesktopPopupItem;
    if (typeof row.id !== "string" || typeof row.label !== "string") return false;
    if (row.id.length > 120 || row.label.length > 120) return false;
    if (!row.separator && (!row.id || !row.label)) return false;
    return true;
  });
}

function commands() {
  ipcMain.on("host-info", (event) => {
    event.returnValue = {
      platform: process.platform === "win32" || process.platform === "linux" || process.platform === "darwin" ? process.platform : "linux",
      backdrop: win11 ? "mica" : "none",
    };
  });
  handle("update-state", () => updates.state);
  handle("updates-online", () => {
    if (updates.state.phase === "error") void updates.check();
  });
  handle("check-update", () => updates.check(true));
  handle("auto-update", (enabled: boolean) => updates.enable(enabled));
  handle("show-package", () => updates.showPackage());
  handle("configure", (options: DesktopOptions, save: boolean, locale: string) => {
    if (!validDesktop(options) || typeof save !== "boolean") throw new Error("Invalid settings");
    try {
      register(options);
      if (options.panelStyle) {
        currentStyle = options.panelStyle;
        savePanelStyle(currentStyle);
        panel?.webContents.send("panel-style", currentStyle);
      }
      setTray(options.tray, locale === "ar-EG");
      const enabled = startup(save, options.startup);
      if (save && enabled !== options.startup) throw new Error("Startup preference unavailable");
      previous = { ...options, startup: enabled, panelStyle: currentStyle };
      return enabled;
    } catch {
      register(previous);
      setTray(previous.tray, locale === "ar-EG");
      throw new Error("Desktop setting unavailable");
    }
  });
  handle("panel-style", (style: DesktopPanelStyle) => {
    if (!validPanelStyle(style)) throw new Error("Invalid panel style");
    currentStyle = style;
    savePanelStyle(style);
    if (panel && !panel.isDestroyed()) panel.webContents.send("panel-style", style);
  });
  handle("open-panel", (add: boolean) => {
    openPanel(add === true);
  });
  handle("record", (on: boolean) => {
    recording = on === true;
    register(previous);
  });
  handle("open-timer", (display: string, resizeOnly: boolean) => {
    const next = display === "minimal" || display === "expanded" ? display : "compact";
    const changed = next !== currentDisplay;
    currentDisplay = next;
    if (!timer || timer.isDestroyed()) {
      if (!resizeOnly) timer = openFloating(currentDisplay);
      return;
    }
    if (changed) {
      gesture = null;
      const [width, height] = timerSize(currentDisplay);
      timer.setContentSize(width, height);
    }
    if (!resizeOnly) timer.showInactive();
  });
  registerGesture("drag");
  registerGesture("resize");
  ipcMain.handle("companion-pin", (event, on?: boolean) => {
    const view = trustedTimer(event);
    if (!view) throw new Error("Floating timer only");
    floatingPinned = typeof on === "boolean" ? on : !floatingPinned;
    writeWindowFile("floating-prefs.json", { pinned: floatingPinned });
    applyFloatingPin(view, floatingPinned);
    view.webContents.send("floating-pin", floatingPinned);
    return floatingPinned;
  });
  ipcMain.on("companion-float", event => {
    if (!trustedCompanion(event)) return;
    closePanel();
    if (!timer || timer.isDestroyed()) timer = openFloating(currentDisplay);
    else timer.showInactive();
  });
  ipcMain.on("close-timer", (event) => { if (trusted(event)) timer?.close(); });
  ipcMain.on("companion-close", (event) => {
    if (!trustedCompanion(event)) return;
    if (panel && event.sender === panel.webContents) closePanel();
    else if (timer && event.sender === timer.webContents) timer.close();
  });
  ipcMain.on("companion-open", (event) => {
    if (!trustedCompanion(event)) return;
    closePanel();
    restore();
  });
  ipcMain.on("companion-size", (event, height: unknown) => {
    if (!panel || panel.isDestroyed() || event.sender !== panel.webContents || !trustedCompanion(event)) return;
    if (typeof height !== "number" || !Number.isFinite(height)) return;
    const bounds = panelBounds(height);
    panel.setBounds(bounds);
    if (!panel.isVisible()) {
      panel.show();
      panel.focus();
    }
  });
  ipcMain.on("timer-status", (event, text) => {
    if (trusted(event) && typeof text === "string" && text.length <= 120) {
      tooltip = text;
      tray?.setToolTip(text);
    }
  });
  ipcMain.on("timer-state", (event, state: unknown) => {
    if (!trusted(event) || !state || typeof state !== "object") return;
    const info = state as { active?: boolean; running?: boolean; paused?: boolean; progress?: number; label?: string };
    const nextPaused = !!info.active && !!info.paused;
    if (nextPaused !== trayPaused) {
      trayPaused = nextPaused;
      tray?.setImage(trayIconPath());
    }
    if (typeof info.label === "string" && info.label.length <= 120) {
      tooltip = info.label;
      tray?.setToolTip(info.label);
    }
    if (dashboard && !dashboard.isDestroyed()) {
      const value = !info.active ? -1 : typeof info.progress === "number" && Number.isFinite(info.progress) ? info.progress : 2;
      dashboard.setProgressBar(value, { mode: !info.active ? "none" : info.paused ? "paused" : info.running ? "normal" : "none" });
    }
  });
  ipcMain.on("theme", (event, state: unknown) => {
    if (!trusted(event) || !state || typeof state !== "object") return;
    const info = state as { theme?: string; surface?: string; ink?: string };
    if (info.theme === "system" || info.theme === "light" || info.theme === "dark") {
      nativeTheme.themeSource = info.theme;
    }
    if (!dashboard || dashboard.isDestroyed()) return;
    if (process.platform === "win32") {
      const symbolColor = toHexColor(info.ink, nativeTheme.shouldUseDarkColors ? "#edf6f2" : "#172822");
      dashboard.setTitleBarOverlay({ color: "#00000000", symbolColor, height: 36 });
    }
    if (!win11) {
      const bg = toHexColor(info.surface, nativeTheme.shouldUseDarkColors ? "#1b2522" : "#ffffff");
      dashboard.setBackgroundColor(bg);
    }
  });
  ipcMain.handle("popup", (event, items: unknown) => {
    if (!(trusted(event) || trustedCompanion(event)) || !checkPopupItems(items)) return Promise.resolve(null);
    const window = BrowserWindow.fromWebContents(event.sender);
    if (!window || window.isDestroyed()) return Promise.resolve(null);
    const fromPanel = window === panel;
    if (fromPanel) panelPopupOpen++;
    return new Promise<string | null>((resolve) => {
      let chosen: string | null = null;
      const template: MenuItemConstructorOptions[] = items.map((item) => item.separator
        ? { type: "separator" }
        : {
          label: item.label,
          type: item.checked !== undefined ? "checkbox" : "normal",
          checked: item.checked,
          enabled: item.enabled !== false,
          click: () => { chosen = item.id; },
        });
      Menu.buildFromTemplate(template).popup({
        window,
        callback: () => setImmediate(() => resolve(chosen)),
      });
    }).finally(() => {
      if (fromPanel) setTimeout(() => {
        if (panel === window) panelPopupOpen--;
      }, 120);
    });
  });
  handle("permission", notificationsAvailable);
  handle("notify", (body: string) => {
    if (typeof body !== "string" || body.length > 120 || !notificationsAvailable()) return;
    const toast = new Notification({ title: "OlivePace", body, silent: true });
    toast.on("click", restore);
    toast.show();
  });
  handle("read-session", readSession);
  handle("write-session", writeSession);
  handle("prepare-oauth", async (project: string) => {
    auth?.cancel();
    auth = await loopback(project);
    return auth.callback;
  });
  handle("authorize", async (url: string) => {
    const pending = auth;
    if (!pending) throw new Error("No pending authorization");
    try {
      return await pending.authorize(url, (target) => shell.openExternal(target));
    } finally {
      pending.cancel();
      if (pending === auth) auth = undefined;
      restore();
    }
  });
}

protocol.registerSchemesAsPrivileged([{
  scheme: "olivepace", privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true },
}]);

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", restore);
  app.on("activate", restore);
  app.on("before-quit", (event) => {
    if (!exiting) {
      event.preventDefault();
      requestExit();
    }
  });
  app.on("will-quit", () => {
    auth?.cancel();
    closePanel();
    tray?.destroy();
    globalShortcut.unregisterAll();
  });
  void app.whenReady().then(() => {
    if (process.platform === "win32") {
      app.setAppUserModelId(appId);
      app.setToastActivatorCLSID(toastId);
    }
    Menu.setApplicationMenu(null);
    const { pinned } = readWindowFile("floating-prefs.json");
    floatingPinned = typeof pinned === "boolean" ? pinned : true;
    currentStyle = loadPanelStyle();
    previous = { ...previous, panelStyle: currentStyle };
    session.defaultSession.setPermissionRequestHandler((_web, _permission, reply) => reply(false));
    session.defaultSession.setPermissionCheckHandler(() => false);
    protocol.handle("olivepace", (request) => {
      const url = new URL(request.url);
      const file = url.pathname.slice(1);
      const mime = extensions[file.split(".").at(-1) ?? ""];
      if (request.method !== "GET" || url.host !== "app" || !/^[a-z0-9-]+\.[a-z0-9]+$/.test(file) || !mime)
        return new Response(null, { status: 404 });
      try {
        return new Response(readFileSync(join(ui, file)), { headers: {
          "Content-Type": mime, "Content-Security-Policy": policy, "X-Content-Type-Options": "nosniff",
          "Referrer-Policy": "no-referrer",
        } });
      } catch { return new Response(null, { status: 404 }); }
    });
    startUpdates();
    commands();
    dashboard = openDashboard();
    setTray(previous.tray, false);
    dashboard.on("minimize", () => { if (previous.tray) dashboard?.hide(); });
    dashboard.on("close", (event) => {
      if (!exiting) {
        event.preventDefault();
        if (previous.tray) dashboard?.hide();
        else requestExit();
      }
    });
    dashboard.webContents.on("did-start-navigation", (_event, _url, inPlace, mainFrame) => {
      if (mainFrame && !inPlace) {
        timer?.destroy();
        closePanel();
      }
    });
  });
}
