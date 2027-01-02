/* global Buffer, console, setTimeout */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { root } from "../resolve.ts";
import { driver } from "./browser.ts";

const palettes = ["classic", "olive", "ocean", "lavender", "sakura", "autumn", "sand", "graphite", "mint"];
const least = 4.5;
const menu = (selector, id) => `window.harness.answers.push(${JSON.stringify(id)}); document.querySelector(${JSON.stringify(selector)}).dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }))`;

// Every page, sheet and small window. After a "~" comes what the harness names cannot open.
export const screens = {
  today: "", "today-idle": "", "today-paused": "", "today-finished": "", "today-breakover": "", "today-overtime": "", "today-overdue": "", "today-empty": "", "today-suggestion": "",
  "today-offline": "", "today-error": "", "today-sync-offline": "", "today-long": "", focus: "", "focus-empty": "", "focus-ideas-empty": "", "focus-sessions-empty": "", "focus-evening": "", "focus-ideas": "", "focus-sessions": "", "focus-session": "", "focus-parts": "", "focus-log": "", "focus-profile": "",
  plan: "", "plan-list": "", "plan-busy": "", "plan-archived": "", "plan-removed": "", "plan-calendar-small": "", "plan-long": "", "plan-overdue": "", editor: "", "editor-menu": "", "sheet-date": "", "sheet-time": "", "sheet-links": "", "sheet-block": "",
  "plan~category": 'window.harness.answers.push("category"); document.querySelector(".bar [aria-label=More]").click()',
  "plan~categories": 'window.harness.answers.push("manage"); document.querySelector(".bar [aria-label=More]").click()',
  "plan~picking": 'window.harness.answers.push("select"); document.querySelector(".bar [aria-label=More]").click()',
  habits: "", "habits-archived": "", "habits-empty": "", "today~habit": menu(".tile", "edit"), goals: "", "goals-empty": "", "goals-sheet": "",
  insights: "", "insights-table": "", "insights-donut": "", "insights-month": "", "insights-year": "", "insights-drill": "", "insights-data": "", "insights-nohistory": "",
  garden: "", "garden-quiet": "", settings: "", "settings-focus": "", "settings-appearance": "", "settings-sounds": "", "settings-shortcuts": "", "settings-recording": "", "settings-account": "", "settings-leave": "", "settings-delete": "",
  add: "", "add-create": "", "add-many": "", "add-habit": "", "add-goal": "", "add-session": "", "add-block": "", "add-idea": "", "add-duplicate": "", "add-kinds": "", "add-monthly": "", "conflict": "", "conflict-manyClash": "",
  signin: "", "signin-code": "", "signin-wrong": "", "signin-password": "", "signin-join": "", "signin-confirm": "", setup: "", "today-loading-blank": "", "today-expired": "",
  "companion": "", "companion-idle": "", "companion-paused": "", "companion-finished": "", "companion-breakover": "", "companion-chips": "", "companion-signedout": "",
};

const light = (rgb) => {
  const [r, g, b] = rgb.map((value) => value / 255).map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

// Every text that can be seen, its colour, and where it is.
const collect = `(() => {
  const canvas = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const rgba = (color) => { canvas.clearRect(0, 0, 1, 1); canvas.fillStyle = color; canvas.fillRect(0, 0, 1, 1); return [...canvas.getImageData(0, 0, 1, 1).data]; };
  const reach = Object.assign(document.createElement("style"), { textContent: "*{pointer-events:auto!important}" });
  document.head.append(reach);
  const found = [];
  const add = (text, node, pseudo, rects) => {
    const style = getComputedStyle(node, pseudo);
    let faint = Number(style.opacity);
    for (let up = pseudo ? node : node.parentElement; up; up = up.parentElement) faint *= Number(getComputedStyle(up).opacity);
    if (style.visibility === "hidden" || faint < 0.05) return;
    const color = rgba(node instanceof SVGElement ? style.fill : style.color);
    color[3] *= faint;
    // Only the part that is not cut off by a box around it.
    const cut = [0, 0, innerWidth, innerHeight];
    for (let up = node; up; up = up.parentElement) {
      if (getComputedStyle(up).overflowX === "visible") continue;
      const box = up.getBoundingClientRect();
      cut[0] = Math.max(cut[0], box.left); cut[1] = Math.max(cut[1], box.top); cut[2] = Math.min(cut[2], box.right); cut[3] = Math.min(cut[3], box.bottom);
    }
    for (const rect of rects) {
      const [left, top, right, bottom] = [Math.max(cut[0], rect.left), Math.max(cut[1], rect.top), Math.min(cut[2], rect.right), Math.min(cut[3], rect.bottom)];
      if (right - left < 2 || bottom - top < 2) continue;
      const over = document.elementFromPoint((left + right) / 2, (top + bottom) / 2);
      if (!over || !(node.contains(over) || over.contains(node))) continue;
      found.push({ text: text.trim().slice(0, 40), at: node.closest("[class]")?.className?.toString().slice(0, 40) ?? "", color, box: [left, top, right - left, bottom - top] });
    }
  };
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walk.nextNode(); node; node = walk.nextNode()) {
    const parent = node.parentElement;
    if (!node.data.trim() || parent.closest("script,style,.spoken,.mir,datalist,:disabled,[aria-disabled=true]")) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    add(node.data, parent, undefined, range.getClientRects());
  }
  for (const field of document.querySelectorAll("input,textarea")) {
    if (field.disabled || ["color", "range", "checkbox", "file"].includes(field.type)) continue;
    add(field.value || field.placeholder, field, field.value ? undefined : "::placeholder", [field.getBoundingClientRect()]);
  }
  reach.remove();
  return found;
})()`;

export async function audit({ port, parseName, names }) {
  const browser = driver();
  const { send, evaluate, until } = browser;
  const axe = await readFile(join(root, "node_modules/axe-core/axe.min.js"), "utf8");
  const wanted = names.length ? names : Object.keys(screens);
  const problems = new Map();
  let texts = 0;
  let looked = 0;
  await browser.start();
  try {
    for (const theme of ["light", "dark"]) for (const full of wanted) {
      const [name, step] = full.split("~");
      const { query, width, height } = parseName(theme === "dark" ? `${name}-dark` : name);
      await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
      await send("Page.navigate", { url: "about:blank" });
      await send("Page.navigate", { url: `http://127.0.0.1:${port}/index.html#${query.toString().replaceAll("+", "%20")}` });
      if (!await until("document.documentElement.dataset.ready").then(() => true, () => false)) {
        console.log(`LOST  ${full} did not open`);
        continue;
      }
      if (step) {
        await evaluate(`{ ${screens[full]} }`);
        await until(full === "plan~picking" ? "document.querySelector('.picking')" : "document.querySelector('.sheet')");
        await new Promise((done) => setTimeout(done, 400));
      }
      await evaluate("Promise.all(document.getAnimations().filter((move) => move.effect.getComputedTiming().iterations !== Infinity).map((move) => move.finished.catch(() => 0))).then(() => 0)");
      await evaluate("document.head.append(Object.assign(document.createElement('style'), { textContent: '*,*::before,*::after{transition:none!important;animation:none!important}' }))");
      if (theme === "light") {
        await evaluate(axe);
        const { violations } = await evaluate("axe.run(document, { rules: { 'color-contrast': { enabled: false } } }).then(({ violations }) => ({ violations: violations.map(({ id, impact, help, nodes }) => ({ id, impact, help, count: nodes.length, first: nodes[0].html.slice(0, 160) })) }))");
        for (const { id, impact, help, count, first } of violations) console.log(`AXE   ${impact.padEnd(8)} ${full}: ${id} (${count}) ${help}\n        ${first}`);
      }
      for (const palette of palettes) {
        await evaluate(`{ document.documentElement.dataset.palette = ${JSON.stringify(palette)}; }`);
        const seen = await evaluate(collect);
        await evaluate("{ const plain = document.createElement('style'); plain.id = 'plain'; plain.textContent = '*,*::placeholder{color:transparent!important;caret-color:transparent!important;text-decoration-color:transparent!important}svg text{fill:transparent!important}'; document.head.append(plain); }");
        const { data: shot } = await send("Page.captureScreenshot", { format: "png" });
        await evaluate("document.getElementById('plain').remove()");
        const { data: pixels, info } = await sharp(Buffer.from(shot, "base64")).removeAlpha().raw().toBuffer({ resolveWithObject: true });
        looked++;
        texts += seen.length;
        for (const { text, at, color, box: [left, top, wide, high] } of seen) {
          const ratios = [];
          for (let y = Math.max(0, Math.ceil(top)); y < Math.min(info.height, top + high); y++) for (let x = Math.max(0, Math.ceil(left)); x < Math.min(info.width, left + wide); x++) {
            const i = (y * info.width + x) * 3;
            const under = [pixels[i], pixels[i + 1], pixels[i + 2]];
            const [a, b] = [light(under), light(under.map((value, index) => value + (color[index] - value) * color[3] / 255))];
            ratios.push((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05));
          }
          if (!ratios.length) continue;
          // A line or an icon that only touches the box of the text does not count.
          const ratio = ratios.sort((a, b) => a - b)[Math.floor(ratios.length * 0.05)];
          if (ratio >= least) continue;
          const key = `${theme} ${palette} | ${at || "-"}`;
          const known = problems.get(key);
          if (!known || ratio < known.ratio) problems.set(key, { ratio, text, screens: new Set([...known?.screens ?? [], full]) });
          else known.screens.add(full);
        }
      }
    }
  } finally {
    await browser.stop();
  }
  for (const [key, { ratio, text, screens }] of [...problems].sort(([, a], [, b]) => a.ratio - b.ratio))
    console.log(`TEXT  ${ratio.toFixed(2)}  ${key} | "${text}" | ${[...screens].slice(0, 4).join(", ")}${screens.size > 4 ? ` and ${screens.size - 4} more` : ""}`);
  console.log(`${wanted.length} screens in light and dark, ${palettes.length} palettes: ${looked} pictures, ${texts} texts, ${problems.size} places under ${least}`);
}
