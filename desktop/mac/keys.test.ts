import { describe, expect, it } from "vitest";
import { desktopShortcutText, inAppShortcuts, mapShortcut, type ShortcutEvent } from "./keys";

function key(init: Partial<ShortcutEvent>): ShortcutEvent {
  return {
    key: "", code: "", ctrlKey: false, metaKey: false, altKey: false, shiftKey: false,
    repeat: false, isComposing: false, target: null, ...init,
  };
}

describe("mapShortcut", () => {
  it("maps Desktop Ctrl shortcuts matching the Mac set", () => {
    expect(mapShortcut(key({ ctrlKey: true, code: "KeyN", key: "n" }), true)).toBe("new");
    expect(mapShortcut(key({ ctrlKey: true, shiftKey: true, code: "KeyN", key: "N" }), true)).toBe("idea");
    expect(mapShortcut(key({ ctrlKey: true, code: "KeyF", key: "f" }), true)).toBe("search");
    expect(mapShortcut(key({ ctrlKey: true, code: "Digit1", key: "1" }), true)).toBe("today");
    expect(mapShortcut(key({ ctrlKey: true, code: "Digit7", key: "7" }), true)).toBe("garden");
    expect(mapShortcut(key({ ctrlKey: true, code: "Enter", key: "Enter" }), true)).toBe("toggle");
    expect(mapShortcut(key({ ctrlKey: true, shiftKey: true, code: "Enter", key: "Enter" }), true)).toBe("finish");
    expect(mapShortcut(key({ ctrlKey: true, code: "Comma", key: "," }), true)).toBe("settings");
    expect(mapShortcut(key({ key: "/" }), true)).toBeNull();
  });

  it("maps browser-safe Web shortcuts without stealing reserved browser keys", () => {
    expect(mapShortcut(key({ ctrlKey: true, code: "KeyN", key: "n" }), false)).toBeNull();
    expect(mapShortcut(key({ ctrlKey: true, code: "Digit3", key: "3" }), false)).toBeNull();
    expect(mapShortcut(key({ altKey: true, code: "KeyN", key: "n" }), false)).toBe("new");
    expect(mapShortcut(key({ ctrlKey: true, code: "KeyK", key: "k" }), false)).toBe("new");
    expect(mapShortcut(key({ altKey: true, shiftKey: true, code: "KeyN", key: "N" }), false)).toBe("idea");
    expect(mapShortcut(key({ altKey: true, code: "Digit2", key: "2" }), false)).toBe("focus");
    expect(mapShortcut(key({ altKey: true, code: "Digit7", key: "7" }), false)).toBe("garden");
    expect(mapShortcut(key({ key: "/" }), false)).toBe("search");
    expect(mapShortcut(key({ ctrlKey: true, code: "Enter", key: "Enter" }), false)).toBe("toggle");
    expect(mapShortcut(key({ metaKey: true, code: "Comma", key: "," }), false)).toBe("settings");
  });

  it("ignores repeated, composing, and open-sheet events", () => {
    expect(mapShortcut(key({ ctrlKey: true, code: "KeyN", repeat: true }), true)).toBeNull();
    expect(mapShortcut(key({ ctrlKey: true, code: "KeyN", isComposing: true }), true)).toBeNull();
    expect(mapShortcut(key({ ctrlKey: true, code: "KeyN" }), true, true)).toBeNull();
    expect(mapShortcut(key({ altKey: true, code: "KeyN" }), false, true)).toBeNull();
  });

  it("lists all seven shortcuts on every platform and formats desktop labels", () => {
    expect(inAppShortcuts("mac")).toHaveLength(7);
    expect(inAppShortcuts("desktop")).toHaveLength(7);
    expect(inAppShortcuts("web")).toHaveLength(7);
    expect(desktopShortcutText("Control+Alt+Shift+P")).toBe("Ctrl + Alt + Shift + P");
  });
});
