export type PopupItem = { id: string; label: string; enabled?: boolean; checked?: boolean; separator?: boolean };

// A modal list also works inside an editor dialog and returns focus on dismissal.
// In short Document PiP windows, temporarily expand so the menu is never clipped.
export function popup(items: PopupItem[], point?: { x: number; y: number }, doc = document) {
  const win = doc.defaultView ?? window;
  const isPip = doc !== document;
  const prior = isPip && win.innerHeight < 260 ? { width: win.outerWidth, height: win.outerHeight } : null;
  if (prior) {
    try { win.resizeTo(Math.max(prior.width, 250), Math.max(prior.height, 340)); } catch { /* Browser may block resizing. */ }
  }
  return new Promise<string | null>(resolve => {
    const menu = doc.createElement("dialog");
    const anchor = doc.activeElement?.getBoundingClientRect();
    const tight = win.innerHeight < 160;
    menu.className = tight ? "menu portable-menu compact-menu" : "menu portable-menu";
    menu.setAttribute("role", "menu");
    menu.setAttribute("aria-label", doc.dir === "rtl" ? "اختيارات" : "Options");
    menu.tabIndex = -1;
    const options: HTMLButtonElement[] = [];
    for (const item of items) {
      if (item.separator) {
        const rule = doc.createElement("hr");
        rule.setAttribute("role", "separator");
        menu.append(rule);
        continue;
      }
      const button = doc.createElement("button");
      button.type = "button";
      button.setAttribute("role", item.checked !== undefined ? "menuitemcheckbox" : "menuitem");
      if (item.checked !== undefined) button.setAttribute("aria-checked", String(item.checked));
      button.disabled = item.enabled === false;
      const mark = doc.createElement("span");
      mark.className = "chk";
      mark.setAttribute("aria-hidden", "true");
      if (item.checked) mark.textContent = "✓";
      const text = doc.createElement("span");
      text.className = "lbl";
      text.textContent = item.label;
      button.append(mark, text);
      button.onclick = () => menu.close(item.id);
      menu.append(button);
      if (!button.disabled) options.push(button);
    }
    menu.onkeydown = event => {
      if (!options.length) return;
      const i = options.findIndex(option => option === doc.activeElement);
      const next = event.key === "ArrowDown" ? (i < 0 ? 0 : (i + 1) % options.length)
        : event.key === "ArrowUp" ? (i < 0 ? options.length - 1 : (i + options.length - 1) % options.length)
        : event.key === "Home" ? 0 : event.key === "End" ? options.length - 1 : -1;
      if (next < 0) return;
      event.preventDefault();
      options[next]?.focus();
    };
    menu.onclick = event => { if (event.target === menu) menu.close(); };
    menu.onclose = () => {
      menu.remove();
      if (prior) {
        try { win.resizeTo(prior.width, prior.height); } catch { /* Restore is best-effort. */ }
      }
      resolve(menu.returnValue || null);
    };
    doc.body.append(menu);
    menu.showModal();
    menu.focus({ preventScroll: true });
    const x = point?.x ?? anchor?.left ?? 8;
    const y = point?.y ?? anchor?.bottom ?? 8;
    menu.style.left = Math.max(6, Math.min(x, win.innerWidth - menu.offsetWidth - 6)) + "px";
    menu.style.top = Math.max(6, Math.min(y, win.innerHeight - menu.offsetHeight - 6)) + "px";
  });
}
