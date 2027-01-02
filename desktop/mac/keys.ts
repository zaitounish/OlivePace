const pageKeys = ["today", "focus", "plan", "habits", "goals", "insights", "garden"] as const;

export type ShortcutEvent = Pick<KeyboardEvent, "key" | "code" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey" | "repeat" | "isComposing" | "target">;

export type InAppShortcut = { id: string; label: [string, string]; keys: string };

export function inAppShortcuts(host: "mac" | "desktop" | "web"): InAppShortcut[] {
  if (host === "mac") return [
    { id: "new", label: ["New task", "مهمة جديدة"], keys: "⌘N" },
    { id: "idea", label: ["New idea", "فكرة جديدة"], keys: "⇧⌘N" },
    { id: "search", label: ["Search tasks", "دوّر في المهام"], keys: "⌘F" },
    { id: "pages", label: ["Go to a page", "روح لصفحة"], keys: "⌘1 – ⌘7" },
    { id: "toggle", label: ["Start, pause or resume", "ابدأ أو وقّف مؤقتًا أو كمّل"], keys: "⌘↩" },
    { id: "finish", label: ["Finish session", "خلّص الجلسة"], keys: "⇧⌘↩" },
    { id: "settings", label: ["Settings", "الإعدادات"], keys: "⌘," },
  ];
  if (host === "desktop") return [
    { id: "new", label: ["New task", "مهمة جديدة"], keys: "Ctrl+N" },
    { id: "idea", label: ["New idea", "فكرة جديدة"], keys: "Ctrl+Shift+N" },
    { id: "search", label: ["Search tasks", "دوّر في المهام"], keys: "Ctrl+F" },
    { id: "pages", label: ["Go to a page", "روح لصفحة"], keys: "Ctrl+1 – Ctrl+7" },
    { id: "toggle", label: ["Start, pause or resume", "ابدأ أو وقّف مؤقتًا أو كمّل"], keys: "Ctrl+Enter" },
    { id: "finish", label: ["Finish session", "خلّص الجلسة"], keys: "Ctrl+Shift+Enter" },
    { id: "settings", label: ["Settings", "الإعدادات"], keys: "Ctrl+," },
  ];
  return [
    { id: "new", label: ["New task", "مهمة جديدة"], keys: "Alt+N · Ctrl+K" },
    { id: "idea", label: ["New idea", "فكرة جديدة"], keys: "Alt+Shift+N" },
    { id: "search", label: ["Search tasks", "دوّر في المهام"], keys: "/" },
    { id: "pages", label: ["Go to a page", "روح لصفحة"], keys: "Alt+1 – Alt+7" },
    { id: "toggle", label: ["Start, pause or resume", "ابدأ أو وقّف مؤقتًا أو كمّل"], keys: "Ctrl+Enter" },
    { id: "finish", label: ["Finish session", "خلّص الجلسة"], keys: "Ctrl+Shift+Enter" },
    { id: "settings", label: ["Settings", "الإعدادات"], keys: "Ctrl+," },
  ];
}

function editable(target: EventTarget | null) {
  return typeof Element !== "undefined" && target instanceof Element && !!target.closest("input,textarea,select,[contenteditable=true]");
}

// Maps keyboard events to shell action IDs for Electron (desktop) and Web.
// The Mac host routes its own native menu bar accelerators via onMenu.
export function mapShortcut(event: ShortcutEvent, isDesktop: boolean, sheetOpen = false): string | null {
  if (event.repeat || event.isComposing || sheetOpen || editable(event.target)) return null;
  const mod = event.ctrlKey || event.metaKey;
  const code = event.code;
  const key = event.key.toLowerCase();

  if (mod && !event.altKey) {
    if (key === "," || code === "Comma") return event.shiftKey ? null : "settings";
    if (key === "enter" || code === "Enter") return event.shiftKey ? "finish" : "toggle";
    if (isDesktop) {
      if (code === "KeyN") return event.shiftKey ? "idea" : "new";
      if (code === "KeyF" && !event.shiftKey) return "search";
      const digit = /^Digit([1-7])$/.exec(code)?.[1];
      if (digit && !event.shiftKey) return pageKeys[Number(digit) - 1] ?? null;
    } else if (code === "KeyK" && !event.shiftKey) {
      return "new";
    }
    return null;
  }

  if (!isDesktop && event.altKey && !mod) {
    if (code === "KeyN") return event.shiftKey ? "idea" : "new";
    const digit = /^Digit([1-7])$/.exec(code)?.[1];
    if (digit && !event.shiftKey) return pageKeys[Number(digit) - 1] ?? null;
    return null;
  }

  if (!isDesktop && !mod && !event.altKey && !event.shiftKey && event.key === "/") {
    return "search";
  }

  return null;
}

export function desktopShortcutText(keys: string) {
  return keys.replaceAll("Control", "Ctrl").replaceAll("Command", "Meta").split("+").join(" + ");
}
