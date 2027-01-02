import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type { Companion } from "./mac/companion";

// The floating timer and the tray panel. The host sets window.panelStyle, panelAdd and
// floatingPinned before the page loads.
const none = () => {};
const companion: Companion = {
  start: async () => ({ kept: null, failed: false }),
  hold: async () => false,
  draft: none,
  size: (height) => { void invoke("companion_size", { height }); },
  close: () => { void invoke("companion_close"); },
  open: () => { void invoke("companion_open"); },
  float: () => { void invoke("companion_float"); },
  pin: (on) => invoke("companion_pin", { on }),
  // The system moves and resizes the window itself once the pointer is down.
  drag: () => { void getCurrentWindow().startDragging(); },
  resizeStart: () => { void getCurrentWindow().startResizeDragging("SouthEast"); },
  resizeMove: none,
  resizeEnd: none,
  popup: (items) => invoke("popup", { items }),
};

window.oliveCompanion = Object.freeze(companion);
