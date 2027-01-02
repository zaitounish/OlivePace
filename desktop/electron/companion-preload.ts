import { contextBridge, ipcRenderer } from "electron";
import type { Companion } from "../mac/companion";
import type { PanelStyle } from "../mac/host";

const params = new URLSearchParams(location.search);
const initialStyle = params.get("style");
const allowed = ["day", "calm", "scenery", "dial", "mini"] as const;
const panelStyle: PanelStyle = (allowed as readonly string[]).includes(initialStyle ?? "") ? initialStyle as PanelStyle : "day";

const companion: Companion = {
  start: async () => ({ kept: null, failed: false }),
  hold: async () => false,
  draft: () => {},
  size: (height) => ipcRenderer.send("companion-size", height),
  close: () => ipcRenderer.send("companion-close"),
  open: () => ipcRenderer.send("companion-open"),
  drag: () => {},
  pin: (on) => ipcRenderer.invoke("companion-pin", on),
  dragStart: () => ipcRenderer.send("companion-drag-start"),
  dragMove: () => ipcRenderer.send("companion-drag-move"),
  dragEnd: () => ipcRenderer.send("companion-drag-end"),
  resizeStart: () => ipcRenderer.send("companion-resize-start"),
  resizeMove: () => ipcRenderer.send("companion-resize-move"),
  resizeEnd: () => ipcRenderer.send("companion-resize-end"),
  float: () => ipcRenderer.send("companion-float"),
  popup: (items) => ipcRenderer.invoke("popup", items),
};

// A primitive exposed with exposeInMainWorld would be frozen at its initial value.
function publishPin(pinned: boolean, notify: boolean) {
  contextBridge.executeInMainWorld({
    func: (value: boolean, changed: boolean) => {
      window.floatingPinned = value;
      if (changed) window.dispatchEvent(new CustomEvent("floating-pin", { detail: value }));
    },
    args: [pinned, notify],
  });
}

publishPin(params.get("pinned") !== "0", false);
ipcRenderer.on("floating-pin", (_event, pinned: boolean) => publishPin(pinned, true));

ipcRenderer.on("panel-add", () => {
  (window as unknown as { panelAdd?: boolean }).panelAdd = true;
  window.dispatchEvent(new Event("panel-add"));
});

ipcRenderer.on("panel-style", (_event, style: string) => {
  if ((allowed as readonly string[]).includes(style)) {
    window.dispatchEvent(new CustomEvent("panel-style", { detail: style }));
  }
});

contextBridge.exposeInMainWorld("oliveCompanion", companion);
contextBridge.exposeInMainWorld("panelStyle", panelStyle);
contextBridge.exposeInMainWorld("panelAdd", params.get("add") === "1");
