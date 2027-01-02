import { execFileSync } from "node:child_process";
import { appendFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import sharp from "sharp";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import type { Data, Task } from "@/features/workspace/model";
import { dataSchema } from "@/features/data/schema";
import { driver, hasChrome } from "./design/browser";
import { storeKey, syncedFor } from "./scenes/scenes";
import { dist, mac } from "./resolve";

const out = join(dist, "preview-app");

// The whole app window in Chrome, with fixture data and a stand-in for the native side.
describe.skipIf(!hasChrome)("the window", () => {
  const browser = driver();
  const { send, evaluate, until, press, type, hover, click, drag } = browser;
  const data = () => evaluate<Data>("window.harness.data()");
  const task = async (id: string) => (await data()).tasks.find((item) => item.id === id);
  const newest = async () => (await data()).tasks[0]!;
  const text = (selector: string) => evaluate<string | undefined>(`document.querySelector(${JSON.stringify(selector)})?.textContent`);
  const count = (selector: string) => evaluate<number>(`document.querySelectorAll(${JSON.stringify(selector)}).length`);
  const focused = (selector: string) => evaluate<boolean>(`document.activeElement === document.querySelector(${JSON.stringify(selector)})`);
  const typed = () => evaluate<string>("document.querySelector('.adder .in input').value");
  const chips = (scope: string) => evaluate<string[]>(`[...document.querySelectorAll('${scope} .chip:not(.kind)')].map((chip) => chip.textContent)`);
  const toast = () => text(".toast");
  const sheet = () => evaluate<{ sheet: boolean }>("window.harness.state").then((state) => state.sheet);
  const pick = (...answers: string[]) => evaluate(`window.harness.answers.push(...${JSON.stringify(answers)})`);
  const menu = (id: string) => evaluate(`window.harness.menu(${JSON.stringify(id)})`);
  const paste = (value: string) => evaluate(`(() => {
    const clipboardData = new DataTransfer();
    clipboardData.setData("text", ${JSON.stringify(value)});
    document.activeElement.dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }));
  })()`);
  const commit = () => evaluate("new Promise((done) => requestAnimationFrame(() => setTimeout(done)))");
  async function load(query = "") {
    await send("Page.navigate", { url: "about:blank" });
    await send("Page.navigate", { url: `${pathToFileURL(join(out, "index.html")).href}#${query}` });
    await until("document.documentElement.dataset.ready && document.querySelector('.rail')");
  }
  const ready = () => until("document.querySelector('.adder .in input') === document.activeElement");
  async function open(query = "") {
    await load(query);
    await menu("new");
    await ready();
  }
  const row = (id: string) => `[data-row=${id}]`;

  beforeAll(async () => {
    execFileSync("node", [join(mac, "design/compare.mjs"), "--build", out]);
    await browser.start();
  }, 30_000);
  afterAll(() => browser.stop());
  afterEach(async () => { expect(await evaluate("window.harness?.broken ?? ''")).toBe(""); });

  it("lets the toolbar title and date drag the window and keeps its button clickable", async () => {
    await load();
    expect(await count(".bar[data-tauri-drag-region=deep] > h1 + span")).toBe(1);
    expect(await count(".bar button")).toBeGreaterThan(0);
    expect(await count(".bar button[data-tauri-drag-region]")).toBe(0);
  });

  type Text = { name: string; color: [number, number, number, number]; box: [number, number, number, number] };
  const light = (rgb: number[]) => {
    const [r, g, b] = rgb.map((value) => value / 255).map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  };
  // Every text on the page against the worst pixel that really lies behind it.
  async function contrast(palettes: string[]) {
    const texts = await evaluate<Text[]>(`(() => {
      const canvas = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
      const rgba = (color) => { canvas.clearRect(0, 0, 1, 1); canvas.fillStyle = color; canvas.fillRect(0, 0, 1, 1); return [...canvas.getImageData(0, 0, 1, 1).data]; };
      const found = [];
      for (const palette of ${JSON.stringify(palettes)}) {
        document.documentElement.dataset.palette = palette;
        const walk = document.createTreeWalker(document.querySelector(".scene-page"), NodeFilter.SHOW_TEXT);
        const side = document.querySelector(".side");
        const over = side?.getBoundingClientRect();
        const add = (name, node, color, area) => {
          for (const rect of area) {
            // In a small window the panel lies over part of the page. Only what still shows is read.
            let { left, right } = rect;
            if (over && !side.contains(node) && over.left < right && over.right > left) [left, right] = over.left > innerWidth / 2 ? [left, over.left] : [over.right, right];
            if (right - left > 1 && rect.height > 1)
              found.push({ name: palette + " " + name, color: rgba(getComputedStyle(node, color).color), box: [left, rect.top, right - left, rect.height] });
          }
        };
        for (let node = walk.nextNode(); node; node = walk.nextNode()) {
          const parent = node.parentElement;
          if (!node.data.trim() || parent.closest(".spoken,.btn.p,[aria-hidden=true],datalist")) continue;
          const range = document.createRange();
          range.selectNodeContents(node);
          add(node.data.trim(), parent, undefined, range.getClientRects());
        }
        for (const field of document.querySelectorAll(".scene-page input")) add(field.placeholder, field, "::placeholder", [field.getBoundingClientRect()]);
      }
      document.documentElement.dataset.palette = "classic";
      document.head.append(Object.assign(document.createElement("style"), { textContent: "*,::placeholder{color:transparent!important}" }));
      return found;
    })()`);
    const { data: shot } = await send<{ data: string }>("Page.captureScreenshot", { format: "png" });
    const { data: pixels, info } = await sharp(Buffer.from(shot, "base64")).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    let lowest = { ratio: Infinity, name: "" };
    for (const { name, color, box: [left, top, width, height] } of texts) {
      for (let y = Math.max(0, Math.floor(top)); y < Math.min(info.height, top + height); y++) for (let x = Math.max(0, Math.floor(left)); x < Math.min(info.width, left + width); x++) {
        const at = (y * info.width + x) * 3;
        const under = [pixels[at]!, pixels[at + 1]!, pixels[at + 2]!];
        const over = under.map((value, index) => value + (color[index]! - value) * color[3] / 255);
        const [a, b] = [light(under), light(over)];
        const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
        if (ratio < lowest.ratio) lowest = { ratio, name };
      }
    }
    return { ...lowest, count: texts.length };
  }

  describe("Focus", () => {
    const palettes = ["classic", "olive", "ocean", "lavender", "sakura", "autumn", "sand", "graphite", "mint"];
    it.each(["morning", "evening"].flatMap((art) => ["en", "ar"].flatMap((lang) => [[1180, 760], [960, 620], [1440, 900]].map(([width, height]) => [art, lang, width!, height!] as const))))(
      "keeps text readable over %s in %s at %i by %i", async (art, lang, width, height) => {
        await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
        try {
          const found: Awaited<ReturnType<typeof contrast>>[] = [];
          for (const state of ["queue", "queue,reached", "queue,suggestion"]) {
            await load(`screen=focus&lang=${lang}&state=${state}${art === "evening" ? ",evening" : ""}`);
            found.push(await contrast(palettes));
          }
          await load(`screen=focus&lang=${lang}&state=queue${art === "evening" ? ",evening" : ""}`);
          await click(".scene-page .bar .ib:last-child");
          await until("document.getAnimations().every((move) => move.playState === 'finished')");
          found.push(await contrast(palettes));
          await evaluate("localStorage.clear()");
          const lowest = found.sort((a, b) => a.ratio - b.ratio)[0]!;
          if (process.env.CONTRAST) await appendFile(process.env.CONTRAST, `${art} ${lang} ${width}x${height} ${lowest.ratio.toFixed(2)} ${lowest.name}\n`);
          expect(lowest.ratio, lowest.name).toBeGreaterThanOrEqual(4.5);
        } finally {
          await send("Emulation.setDeviceMetricsOverride", { width: 1180, height: 760, deviceScaleFactor: 1, mobile: false });
        }
      });

    it.each(["dawn", "sunset", "rain", "winter", "nile", "lavender", "cove", "desert"] as const)("keeps text readable over %s", async (scene) => {
      const synced = syncedFor(scene);
      try {
        const found: Awaited<ReturnType<typeof contrast>>[] = [];
        for (const lang of ["en", "ar"]) {
          const page = `screen=focus&lang=${lang}&state=queue${synced === "evening" ? ",evening" : ""}`;
          await load(page);
          await evaluate(`localStorage.setItem(${JSON.stringify(storeKey)}, ${JSON.stringify(JSON.stringify({ default: { scene, follow: false, synced } }))})`);
          await load(page);
          expect(await evaluate("document.querySelector('.painting').dataset.scene")).toBe(scene);
          found.push(await contrast(palettes));
        }
        const lowest = found.sort((a, b) => a.ratio - b.ratio)[0]!;
        if (process.env.CONTRAST) await appendFile(process.env.CONTRAST, `${scene} ${lowest.ratio.toFixed(2)} ${lowest.name}\n`);
        expect(lowest.ratio, lowest.name).toBeGreaterThanOrEqual(4.5);
      } finally {
        await evaluate("localStorage.clear()");
      }
    });
  });

  describe("Today", () => {
    it("ticks a task and saves when it was finished", async () => {
      await load();
      await click(`${row("notes")} .ck`);
      expect(await task("notes")).toMatchObject({ done: true, completed: "2026-12-31" });
      expect(await text("#today-tasks + .sub")).toBe("2 of 4 done");
      await click(`${row("notes")} .ck`);
      expect((await task("notes"))!.done).toBe(false);
    });

    it("starts focus on another task and keeps the time already spent", async () => {
      await load();
      await click(`${row("images")} .play`);
      const { clock, selected } = await data();
      expect(selected).toBe("images");
      expect(clock).toMatchObject({ taskId: "images", phase: "focus" });
      expect(clock!.intervals).toHaveLength(1);
      expect(clock!.intervals[0]!.taskId).toBe("intro");
    });

    it("checks a habit in and out", async () => {
      await load();
      await click(".tile:nth-child(3) .o");
      expect((await data()).habits.find((habit) => habit.id === "walk")!.checks).toContain("2026-12-31");
      await click(".tile:nth-child(3) .o");
      expect((await data()).habits.find((habit) => habit.id === "walk")!.checks).not.toContain("2026-12-31");
    });

    it("adds from the row on Return and stays ready for the next one", async () => {
      await load();
      await click(".li.add input");
      expect(await count(".chips.under")).toBe(0);
      await type("Buy paper");
      expect(await count(".chips.under")).toBe(0);
      await press("Enter");
      expect(await newest()).toMatchObject({ title: "Buy paper", date: "2026-12-31", minutes: 0 });
      expect(await focused(".li.add input")).toBe(true);
      expect(await evaluate("document.activeElement.value")).toBe("");
      await type("Send invoice tomorrow 20m");
      expect(await chips(".under")).toEqual(["Tomorrow", "20 min"]);
      await press("Enter");
      expect(await newest()).toMatchObject({ title: "Send invoice", date: "2027-01-01", minutes: 20 });
      expect((await data()).tasks).toHaveLength(7);
    });

    it("offers Undo after adding, and takes the task back", async () => {
      await load();
      await click(".li.add input");
      await type("Buy paper");
      await press("Enter");
      expect(await toast()).toBe("Added: Buy paperUndo");
      await click(".toast button");
      expect((await data()).tasks.map((item) => item.title)).not.toContain("Buy paper");
      expect(await count(".toast")).toBe(0);
    });

    it("moves between rows by key, and asks before archiving", async () => {
      await load();
      await evaluate(`document.querySelector('${row("intro")} .ck').focus()`);
      await press("ArrowDown", "ArrowDown");
      expect(await focused(`${row("notes")} .ck`)).toBe(true);
      await press("ArrowUp", "Delete");
      expect(await text("dialog .ttl")).toBe("Choose images for the case study");
      expect(await sheet()).toBe(true);
      await press("Escape");
      expect(await count("dialog")).toBe(0);
      expect((await task("images"))!.archived).toBeFalsy();
      expect(await focused(`${row("images")} .ck`)).toBe(true);
      await press("Backspace");
      await click("dialog .btn.danger");
      expect((await task("images"))!.archived).toBe(true);
      expect(await sheet()).toBe(false);
      await click(".toast button");
      expect((await task("images"))!.archived).toBeFalsy();
    });

    it("runs the task menu", async () => {
      await load();
      await pick("queue");
      await click(`${row("images")} .t`, "right");
      expect(await evaluate("window.harness.asked[0].filter((item) => !item.separator).map((item) => item.id)")).toEqual(
        ["focus", "queue", "done", "edit", "copy", "sub", "move", "up", "down", "archive", "remove"]);
      expect((await task("images"))!.queued).toBe(true);
      await pick("move", "33333333-3333-4333-8333-333333333333");
      await click(`${row("images")} .t`, "right");
      await until("document.querySelector('.toast')");
      expect((await task("images"))!.category).toBe("Learning");
      await pick("up");
      await click(`${row("images")} .t`, "right");
      expect(await evaluate("[...document.querySelectorAll('[data-row]')].map((item) => item.dataset.row)")).toEqual(["images", "intro", "notes", "outline"]);
      await pick("sub");
      await click(`${row("images")} .t`, "right");
      await ready();
      await type("Crop them");
      await press("Enter");
      expect(await newest()).toMatchObject({ title: "Crop them", parent: "images", category: "Learning" });
    });

    it("ignores a timer choice made after the timer moved on", async () => {
      await load();
      await evaluate(`window.oliveMac.popup = () => new Promise((done) => { window.answer = done; })`);
      await click(".stage .big", "right");
      await click(".stage .btn.p");
      expect((await data()).clock!.since).toBeNull();
      await evaluate("window.answer('finish')");
      await commit();
      expect((await data()).clock).not.toBeNull();
    });

    it("runs the timer: pause, five more minutes, finish", async () => {
      await load();
      await click(".stage .rd");
      expect((await data()).clock!.target).toBe(30 * 60_000);
      await click(".stage .btn.p");
      expect(await text(".stage .btn.p")).toBe("Resume");
      expect(await text(`${row("intro")} .live`)).toBe("Paused");
      await menu("toggle");
      await commit();
      expect(await text(".stage .btn.p")).toBe("Pause");
      await menu("finish");
      await commit();
      const { clock, history } = await data();
      expect(clock).toBeNull();
      expect(history[0]!.intervals[0]!.taskId).toBe("intro");
    });
  });

  describe("the add panel", () => {
    it("opens from the menu, stands the menus back, and keeps text left by Escape", async () => {
      await open();
      expect(await sheet()).toBe(true);
      expect(await evaluate("document.querySelector('.main').inert && document.querySelector('.rail').inert")).toBe(true);
      await menu("new");
      await commit();
      expect(await count(".adder")).toBe(1);
      await type("Call Mona tomorrow");
      await press("Escape");
      expect(await count(".adder")).toBe(0);
      expect(await sheet()).toBe(false);
      await menu("new");
      await ready();
      expect(await typed()).toBe("Call Mona tomorrow");
      expect(await chips(".adder")).toContain("Tomorrow");
    });

    it("starts with the kind the page is about", async () => {
      for (const [screen, kind] of [["today", "Task"], ["plan", "Task"], ["habits", "Habit"], ["goals", "Goal"], ["insights", "Past session"]] as const) {
        await open(`screen=${screen}`);
        expect(await text(".chip.kind")).toBe(kind);
      }
      await load();
      await menu("idea");
      await ready();
      expect(await text(".chip.kind")).toBe("Idea");
    });

    it("gives typed words back when their chip is removed", async () => {
      await open();
      await type("Read tomorrow 3pm 45m !high");
      expect(await chips(".adder")).toEqual(["Category", "Tomorrow, 15:00", "45 min", "High", "Repeat"]);
      expect(await evaluate("[...document.querySelectorAll('.adder mark')].map((mark) => mark.textContent)")).toEqual(["tomorrow", "3pm", "45m", "!high"]);
      await click("[data-chip=minutes] .x");
      expect(await chips(".adder")).toEqual(["Category", "Tomorrow, 15:00", "Estimate", "High", "Repeat"]);
      expect(await typed()).toBe("Read tomorrow 3pm 45m !high");
      expect(await focused(".adder .in input")).toBe(true);
      await press("Enter");
      expect(await newest()).toMatchObject({ title: "Read 45m", date: "2027-01-01", dueTime: "15:00", minutes: 0, priority: 2 });
      expect(await count(".adder")).toBe(1);
      expect(await typed()).toBe("");
    });

    it("lets a picked value win over typed words", async () => {
      await open();
      await type("Read tomorrow");
      await click("[data-chip=date] .pick");
      await click(".pop [role=option]");
      expect((await chips(".adder"))[1]).toBe("Today");
      await press("Enter");
      expect(await newest()).toMatchObject({ title: "Read", date: "2026-12-31" });
    });

    it("suggests a category and takes it with Tab", async () => {
      await open();
      await type("Choose cover images");
      expect((await chips(".adder"))[0]).toBe("DesignTab");
      await press("Tab");
      expect((await chips(".adder"))[0]).toBe("Design");
      expect(await focused(".adder .in input")).toBe(true);
      await press("Enter");
      expect((await newest()).category).toBe("Design");
    });

    it("never saves a suggestion that was not taken", async () => {
      await open();
      await type("Choose cover images");
      await press("Enter");
      expect((await newest()).categoryId).toBeUndefined();
    });

    it("finds a category at # without leaving the text", async () => {
      await open();
      await type("Sketch #");
      expect(await count(".pop [role=option]")).toBe(4);
      await type("le");
      expect(await text(".pop [aria-selected=true], .pop .hi")).toContain("Learning");
      await press("Enter");
      expect(await typed()).toBe("Sketch #Learning ");
      expect(await focused(".adder .in input")).toBe(true);
      await type("#new_one");
      await press("Escape");
      expect(await count(".pop")).toBe(0);
      expect(await count(".adder")).toBe(1);
    });

    it("creates a new category only when the task is added", async () => {
      await open();
      await type("Collect quotes #Research");
      expect((await chips(".adder"))[0]).toBe("New: Research");
      await press("Enter");
      expect((await data()).categories!.map((category) => category.name)).not.toContain("Research");
      await press("Enter");
      const { categories, tasks } = await data();
      expect(categories!.at(-1)!.name).toBe("Research");
      expect(tasks[0]).toMatchObject({ title: "Collect quotes", category: "Research" });
      await click(".toast button");
      expect((await data()).categories!.map((category) => category.name)).not.toContain("Research");
    });

    it("turns pasted lines into tasks, except the ones cleared", async () => {
      await open();
      await paste("- Send the draft tomorrow 10am 15m\n- Resize images #Design 30m\n\n- Read chapter four");
      expect(await count(".many .li")).toBe(3);
      await click(".many .li:nth-child(3) .bx");
      expect(await text(".adder .btn.p")).toBe("Add 2 tasks");
      await click(".adder .btn.p");
      const { tasks } = await data();
      expect(tasks.slice(0, 2)).toMatchObject([
        { title: "Send the draft", date: "2027-01-01", dueTime: "10:00", minutes: 15 },
        { title: "Resize images", category: "Design", minutes: 30 },
      ] satisfies Partial<Task>[]);
      expect(tasks).toHaveLength(7);
      expect(await toast()).toBe("2 tasks addedUndo");
      await click(".toast button");
      expect((await data()).tasks).toHaveLength(5);
    });

    it("warns about a task already on the list and opens it", async () => {
      await open();
      await type("choose images for the case study");
      expect(await text(".note.w")).toContain("Already on your list: Choose images for the case study, today, 15:00");
      await click(".note .btn");
      await until(`document.activeElement === document.querySelector('${row("images")} .ck')`);
      expect(await count(".adder")).toBe(0);
    });

    it("adds each kind with its own values", async () => {
      await open("screen=habits");
      await type("Stretch mon, wed and fri");
      await press("Enter");
      expect((await data()).habits.at(-1)).toMatchObject({ title: "Stretch", days: [1, 3, 5], target: 3 });
      await open("screen=goals");
      await type("Launch the shop 20 jan");
      await paste("Photos\nPrices");
      await click("dialog .btn.p");
      expect((await data()).goals.at(-1)).toMatchObject({ title: "Launch the shop", due: "2027-01-20", milestones: [{ title: "Photos" }, { title: "Prices" }] });
      await open();
      await click(".chip.kind .pick");
      await click(".pop [role=group] [role=option]:nth-of-type(5)");
      await type("Case study 2-3:30pm");
      expect(await text(".note.w")).toContain("Overlaps Case study images");
      await press("Enter");
      expect((await data()).blocks.at(-1)).toMatchObject({ title: "Case study", taskId: "images", to: Date.parse("2026-12-31T15:30:00+02:00") });
      await load();
      await menu("idea");
      await ready();
      await type("Ask Mona tomorrow 30m #Design");
      await press("Enter");
      expect((await data()).inbox[0]!.title).toBe("Ask Mona tomorrow 30m #Design");
    });

    it("explains what is missing instead of saving it", async () => {
      await open("screen=insights");
      await type("Emails");
      await press("Enter");
      expect(await text(".note[role=alert]")).toContain("Choose past, non-overlapping times");
      expect((await data()).history).toHaveLength(14);
      expect(await typed()).toBe("Emails");
    });
  });

  describe("Focus", () => {
    const tab = (index: number) => click(`[role=tab]:nth-child(${index})`);
    const session = async (id: string) => (await data()).history.find((item) => item.id === id);
    const names = () => evaluate<string[]>("[...document.querySelectorAll('.side [data-row]')].map((item) => item.dataset.row)");

    it("queues, starts and finishes what is up next", async () => {
      await load("screen=focus&state=queue");
      expect(await names()).toEqual(["intro", "images", "notes", "draft"]);
      await hover(`.side ${row("notes")}`);
      await click(`.side ${row("notes")} .play`);
      const { clock, selected } = await data();
      expect([clock!.taskId, selected, clock!.intervals[0]!.taskId]).toEqual(["notes", "notes", "intro"]);
      await click(`.side ${row("images")} .ck`);
      expect((await task("images"))!.done).toBe(true);
      expect(await names()).toEqual(["intro", "notes", "draft"]);
      await menu("new");
      await ready();
      await type("Pick a font");
      await press("Enter");
      expect(await newest()).toMatchObject({ title: "Pick a font", queued: true });
    });

    it("keeps a thought without leaving the session, then makes a task of it or drops it", async () => {
      await load("screen=focus");
      await click(".qa input");
      await type("Ask Mona about the cover");
      await press("Enter");
      expect((await data()).inbox.map((item) => item.title)).toEqual(["Ask Mona about the cover", "Collect feedback on the first draft"]);
      expect(await evaluate("document.activeElement.name + document.activeElement.value")).toBe("idea");
      expect((await data()).clock!.since).not.toBeNull();
      await tab(2);
      await hover(".idea");
      await click(".idea .ib");
      await ready();
      expect(await typed()).toBe("Ask Mona about the cover");
      await press("Enter");
      expect(await newest()).toMatchObject({ title: "Ask Mona about the cover" });
      expect((await data()).inbox).toHaveLength(1);
      await press("Escape");
      await hover(".idea");
      await click(".idea .ib:last-child");
      expect((await data()).inbox).toHaveLength(0);
      await click(".toast button");
      expect((await data()).inbox).toHaveLength(1);
    });

    it("rates, notes and splits a session, and refuses times that overlap", async () => {
      await load("screen=focus");
      await tab(3);
      await click(`.side ${row("s-today")}`);
      await click(".form-body > .fr button");
      await press("End", "ArrowUp", "Enter");
      await click(".sheet textarea");
      await type("Start with the headings");
      await click(".part .acts button");
      expect(await count(".part")).toBe(2);
      await click(".part:nth-child(2) .fr button");
      await press("c", "Enter");
      await click("[data-sheet-submit]");
      expect(await count("dialog")).toBe(0);
      const saved = (await session("s-today"))!;
      expect(saved).toMatchObject({ rating: 1, note: "Start with the headings", intervals: [{ taskId: "outline" }, { taskId: "images", category: "Design" }] });
      expect(saved.intervals[0]!.to).toBe(saved.intervals[1]!.from);
      await click(".li.log");
      await click("[data-sheet-submit]");
      expect(await text(".note[role=alert]")).toContain("Choose past, non-overlapping times");
      expect((await data()).history).toHaveLength(14);
    });

    it("removes a session only after asking", async () => {
      await load("screen=focus");
      await tab(3);
      await click(`.side ${row("s-today")}`);
      await click(".sheet .ft .danger");
      expect(await session("s-today")).toBeDefined();
      expect(await text(".sheet .ft .danger")).toBe("Confirm removal");
      await click(".sheet .ft .danger");
      expect(await session("s-today")).toBeUndefined();
      expect(await count("dialog")).toBe(0);
    });

    it("changes the running session alone, or the profile for later", async () => {
      await load("screen=focus");
      const before = await data();
      const sheetButton = (label: string) => evaluate(`[...document.querySelectorAll(".sheet button")].find((button) => button.textContent === ${JSON.stringify(label)} || button.getAttribute("aria-label") === ${JSON.stringify(label)}).click()`);
      const options = ".tools .cut + .rd";
      await click(options);
      await sheetButton("Background");
      await until("document.querySelector('#picker:not([hidden])')");
      await click("#picker [data-id=evening]");
      await until("!document.querySelector('#picker')");
      await click(".sheet .choice [aria-label=Focus], .sheet button[aria-label^=Focus], .sheet input[aria-label=Focus]");
      await evaluate("document.activeElement.select?.()");
      await type("50m");
      await press("Enter");
      await click("[data-sheet-submit]");
      const now = await data();
      expect(now.clock!.settings).toMatchObject({ background: "evening", duration: 50 });
      expect(now.clock!.target).toBe(50 * 60_000);
      expect(now.clock!.started).toBe(before.clock!.started);
      expect(now.profile).toEqual(before.profile);
      expect(await evaluate("document.querySelector('.scene-page').dataset.theme")).toBe("dark");
      await click(options);
      await sheetButton("Profile");
      await sheetButton("Digital");
      await click("[data-sheet-submit]");
      expect((await data()).profile.style).toBe("digital");
      expect((await data()).clock!.settings!.style).toBe("circular");
    });

    it("hides the panel and remembers it, and slides it over a small window", async () => {
      await load("screen=focus");
      const toggle = ".scene-page > .bar .ib:last-child";
      await click(toggle);
      expect(await count(".side")).toBe(0);
      await load("screen=focus");
      expect(await count(".side")).toBe(0);
      await click(toggle);
      expect(await count(".side")).toBe(1);
      await send("Emulation.setDeviceMetricsOverride", { width: 960, height: 620, deviceScaleFactor: 1, mobile: false });
      try {
        await until("!document.querySelector('.side')");
        await click(toggle);
        expect(await count(".side")).toBe(1);
        await click(".qa input");
        await press("Escape");
        expect(await count(".side")).toBe(0);
      } finally {
        await send("Emulation.setDeviceMetricsOverride", { width: 1180, height: 760, deviceScaleFactor: 1, mobile: false });
      }
    });
  });

  const rows = (scope = "") => evaluate<string[]>(`[...document.querySelectorAll('${scope} [data-row]')].map((item) => item.dataset.row)`);
  const groups = () => evaluate<string[]>("[...document.querySelectorAll('.grp h2')].map((item) => item.textContent)");
  const group = (name: string) => `.grp:nth-of-type(${["Portfolio", "Design", "Learning", "Admin"].indexOf(name) + 1})`;
  const category = async (name: string) => (await data()).categories!.find((item) => item.name === name);
  const say = (label: string, scope = "") => evaluate(`[...document.querySelectorAll('${scope} button')].find((button) => [button.textContent, button.getAttribute("aria-label")].includes(${JSON.stringify(label)})).click()`);
  // Opens a dropdown and clicks the row with this text.
  async function choose(opener: string, label: string) {
    await click(opener);
    await until("document.querySelector('.pop')");
    await evaluate(`[...document.querySelectorAll('.pop [role=option]')].find((option) => option.querySelector('.l').textContent === ${JSON.stringify(label)}).click()`);
    await commit();
  }

  describe("Plan", () => {
    const filter = ".bar .choice .pick";
    const more = ".bar [aria-label=More]";
    const find = ".find input";

    it("lists every category with its totals, tasks and the ideas", async () => {
      await load("screen=plan");
      expect(await groups()).toEqual(["Portfolio", "Design", "Learning", "Admin", "Ideas"]);
      expect(await text(`${group("Portfolio")} .facts`)).toBe("1 of 2 done · 45 min planned · 3h 54m focused");
      expect(await text(`${group("Admin")} .facts`)).toBe("No tasks yet · 24 min focused");
      expect(await rows()).toEqual(["intro", "outline", "images", "draft", "notes", "idea-1"]);
      expect(await text(`${row("intro")} .due`)).toBe("Today, 11:00");
      expect(await text(`${row("draft")} .due`)).toBe("2 January");
      expect(await evaluate(`document.querySelector('${row("intro")} .live').getAttribute("aria-label")`)).toBe("Focusing");
      await say("List");
      expect(await groups()).toEqual(["Ideas"]);
      expect(await rows()).toEqual(["intro", "images", "notes", "outline", "draft", "idea-1"]);
      expect(await text(`${row("notes")} .cat`)).toBe("Learning");
      expect((await data()).planView).toBe("list");
    });

    it("folds a category", async () => {
      await load("screen=plan");
      await say("Hide tasks of Portfolio");
      expect(await rows(group("Portfolio"))).toEqual([]);
      await say("Show tasks of Portfolio");
      expect(await rows(group("Portfolio"))).toEqual(["intro", "outline"]);
    });

    it("ticks, starts focus and opens a task from its row", async () => {
      await load("screen=plan");
      await click(`${row("draft")} .ck`);
      expect(await task("draft")).toMatchObject({ done: true, completed: "2026-12-31" });
      await click(`${row("images")} .t`);
      expect(await evaluate("document.querySelector('.sheet textarea').value")).toBe("Choose images for the case study");
      await press("Escape");
      await hover(row("images"));
      await click(`${row("images")} .hov .ib`);
      expect((await data()).clock).toMatchObject({ taskId: "images", phase: "focus" });
      await until("document.querySelector('.scene-page')");
    });

    it("finds tasks by name, translated name and category from ⌘F", async () => {
      await load();
      await menu("search");
      await until(`document.activeElement === document.querySelector("${find}")`);
      await type("cover");
      await until("document.querySelectorAll('[data-row]').length === 1");
      expect(await rows()).toEqual(["draft"]);
      await menu("search");
      await until("document.activeElement.selectionEnd - document.activeElement.selectionStart === 5");
      await type("DESIGN");
      await until("document.querySelectorAll('[data-row]').length === 2");
      expect(await rows()).toEqual(["images", "draft"]);
      await press("Escape");
      expect(await evaluate(`document.querySelector("${find}").value`)).toBe("");
      await type("zebra");
      await until("document.querySelector('.none')");
      expect(await text(".none")).toBe("Nothing matches.Show all tasks");
      await click(".none button");
      await until("document.querySelectorAll('[data-row]').length === 6");
    });

    it("does not search behind an open sheet", async () => {
      await load();
      await click(`${row("images")} .t`);
      expect(await sheet()).toBe(true);
      await menu("search");
      expect(await count(".find")).toBe(0);
    });

    it("filters by status and category, and says so in the title", async () => {
      await load("screen=plan");
      await choose(filter, "Done");
      expect(await rows()).toEqual(["outline"]);
      expect(await text(".bar h1 + span")).toBe("Done");
      await choose(filter, "All tasks");
      await choose(filter, "Design");
      expect(await rows()).toEqual(["images", "draft"]);
      expect(await text(".bar h1 + span")).toBe("Design");
      await say("New task");
      await ready();
      await type("Pick the paper");
      await press("Enter");
      expect(await newest()).toMatchObject({ title: "Pick the paper", category: "Design" });
      await press("Escape");
      await choose(filter, "Open");
      expect(await rows()).not.toContain("outline");
      await choose(filter, "Portfolio");
      expect(await rows()).toEqual(["intro"]);
      expect(await text(".bar h1 + span")).toBe("Open · Portfolio");
    });

    it("moves the selected tasks to a category, and takes it back", async () => {
      await load("screen=plan");
      await pick("select");
      await click(more);
      await until("document.querySelector('.picking')");
      expect(await evaluate("[...document.querySelectorAll('.picking button')].find((button) => button.textContent === 'Move').disabled")).toBe(true);
      await click(`${row("intro")} .bx`);
      await click(`${row("notes")} .t`);
      expect(await text(".picking [role=status]")).toBe("2 selected");
      await until("document.getAnimations().every((move) => move.playState === 'finished')");
      await choose(".picking .pick", "Admin");
      await say("Move", ".picking");
      expect(await task("intro")).toMatchObject({ category: "Admin" });
      expect(await task("notes")).toMatchObject({ category: "Admin" });
      expect(await count(".picking")).toBe(0);
      // Time spent before stays where it was spent.
      expect((await data()).history.find((entry) => entry.id === "s-wed-1")!.intervals[0]!.category).toBe("Portfolio");
      await click(".toast button");
      expect(await task("intro")).toMatchObject({ category: "Portfolio" });
      await pick("select");
      await click(more);
      await until("document.querySelector('.picking')");
      await say("Select all");
      expect(await text(".picking [role=status]")).toBe("5 selected");
      await say("Clear selection");
      expect(await text(".picking [role=status]")).toBe("0 selected");
      await say("Done", ".picking");
      expect(await count(".picking")).toBe(0);
    });

    it("drags a task to a new place and to another category", async () => {
      await load("screen=plan");
      expect(await drag(`${row("draft")} .due`, row("images"), async () => {
        expect(await evaluate(`document.querySelector('${row("images")}').dataset.mark`)).toBe("above");
      })).toBe(true);
      expect(await rows(group("Design"))).toEqual(["draft", "images"]);
      expect(await count("[data-mark]")).toBe(0);
      expect(await drag(`${row("draft")} .due`, `${group("Admin")} .gh`, async () => {
        expect(await evaluate(`document.querySelector('${group("Admin")}').dataset.mark`)).toBe("into");
      })).toBe(true);
      expect(await task("draft")).toMatchObject({ category: "Admin" });
      expect(await toast()).toBe("Task movedUndo");
      await click(".toast button");
      expect(await task("draft")).toMatchObject({ category: "Design" });
      expect(await drag(`${row("notes")} .due`, row("intro"))).toBe(true);
      expect(await task("notes")).toMatchObject({ category: "Portfolio" });
    });

    it("drags a category by its heading, and moves it from its menu", async () => {
      await load("screen=plan");
      expect(await drag(`${group("Learning")} h2`, `${group("Portfolio")} h2`)).toBe(true);
      expect(await groups()).toEqual(["Learning", "Portfolio", "Design", "Admin", "Ideas"]);
      await pick("down");
      await click(".grp h2", "right");
      expect(await groups()).toEqual(["Portfolio", "Learning", "Design", "Admin", "Ideas"]);
    });

    it("does not drag while tasks are being selected", async () => {
      await load("screen=plan");
      await pick("select");
      await click(more);
      await until("document.querySelector('.picking')");
      expect(await drag(`${row("draft")} .due`, row("images"))).toBe(false);
    });

    it("moves a task by its menu instead of the mouse", async () => {
      await load("screen=plan");
      await pick("up");
      await click(`${row("draft")} .due`, "right");
      expect(await rows(group("Design"))).toEqual(["draft", "images"]);
      await evaluate(`document.querySelector('${row("draft")} .hov .ib:last-child').focus()`);
      await pick("move", "none");
      await press("Enter");
      await until("document.querySelector('.toast')");
      expect((await task("draft"))!.categoryId).toBeUndefined();
      expect(await groups()).toContain("Uncategorized");
    });

    it("archives, finds and restores a task", async () => {
      await load("screen=plan");
      await evaluate(`document.querySelector('${row("images")} .ck').focus()`);
      await press("Delete");
      await click("dialog .btn.danger");
      expect(await rows()).not.toContain("images");
      await choose(filter, "Archived");
      expect(await rows()).toEqual(["images"]);
      await click(`${row("images")} .btn`);
      expect((await task("images"))!.archived).toBeFalsy();
      await choose(filter, "All tasks");
      await pick("remove");
      await click(`${row("images")} .due`, "right");
      await until("document.querySelector('dialog')");
      await click("dialog .btn.danger");
      await choose(filter, "Removed");
      expect(await rows()).toEqual(["images"]);
      await click(`${row("images")} .btn`);
      expect((await task("images"))!.archived || (await task("images"))!.removed).toBeFalsy();
    });

    it("asks to restore an archived category before its tasks", async () => {
      await load("screen=plan&state=shelved");
      expect(await groups()).not.toContain("Learning");
      await choose(filter, "Archived");
      expect(await text(row("notes"))).toContain("Restore category first");
      expect(await count(`${row("notes")} .btn`)).toBe(0);
      await pick("restore");
      await evaluate(`[...document.querySelectorAll('.gh')].find((item) => item.textContent.includes('Learning')).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }))`);
      await until("document.querySelector('.toast')");
      expect((await category("Learning"))!.status).toBe("active");
      await click(`${row("notes")} .btn`);
      expect((await task("notes"))!.archived).toBeFalsy();
    });

    it("adds a task right inside its category", async () => {
      await load("screen=plan");
      await say("Add task to Admin");
      await until("document.activeElement.closest('.li.add')");
      await type("File the receipts 20m");
      await press("Enter");
      expect(await newest()).toMatchObject({ title: "File the receipts", category: "Admin", minutes: 20 });
      await press("Escape");
      expect(await count(`${group("Admin")} .li.add`)).toBe(0);
    });

    it("saves, removes and sorts ideas", async () => {
      await load("screen=plan");
      await click(".li.add input");
      await type("Try a darker cover");
      await press("Enter");
      expect((await data()).inbox.map((idea) => idea.title)).toEqual(expect.arrayContaining(["Try a darker cover", "Collect feedback on the first draft"]));
      await say("Remove idea · Try a darker cover");
      expect((await data()).inbox).toHaveLength(1);
      await click(".toast button");
      expect((await data()).inbox).toHaveLength(2);
      await say("Make task · Collect feedback on the first draft");
      await ready();
      expect(await typed()).toBe("Collect feedback on the first draft");
      await press("Enter");
      expect(await newest()).toMatchObject({ title: "Collect feedback on the first draft" });
      expect((await data()).inbox.map((idea) => idea.title)).toEqual(["Try a darker cover"]);
    });

    it("adds, edits, archives and removes a category", async () => {
      await load("screen=plan");
      await pick("category");
      await click(more);
      await until("document.querySelector('.sheet')");
      await type("design");
      await click("[data-sheet-submit]");
      expect(await text(".sheet [role=alert]")).toContain("Choose a unique name");
      await click(".sheet textarea");
      await press("End");
      await type(" research");
      await say("Star", ".sheet");
      await click(".sheet .colors button:nth-child(3)");
      await click("[data-sheet-submit]");
      expect(await category("design research")).toMatchObject({ icon: "star", status: "active" });
      await pick("edit");
      await click(`${group("Portfolio")} h2`, "right");
      await until("document.querySelector('.sheet')");
      await press("End");
      await type("s");
      await click("[data-sheet-submit]");
      expect(await category("Portfolios")).toBeDefined();
      expect(await task("intro")).toMatchObject({ category: "Portfolios" });
      await pick("remove");
      await click(`${group("Design")} h2`, "right");
      await until("document.querySelector('.sheet')");
      await choose(".sheet .pick", "Learning");
      await click("[data-sheet-submit]");
      expect(await task("images")).toMatchObject({ category: "Learning" });
      expect(await category("Design")).toMatchObject({ status: "removed" });
      await click(".toast button");
      expect(await task("images")).toMatchObject({ category: "Design" });
      await pick("archive");
      await click(`${group("Learning")} h2`, "right");
      await until("document.querySelector('.sheet')");
      await click("[data-sheet-submit]");
      expect(await groups()).not.toContain("Learning");
      expect(await toast()).toBe("Category archivedUndo");
    });

    it("sorts and restores in Manage categories", async () => {
      await load("screen=plan&state=shelved");
      await pick("manage");
      await click(more);
      await until("document.querySelector('.cats')");
      await say("Move category down · Portfolio");
      expect((await data()).categories!.filter((item) => item.status === "active").map((item) => item.name)).toEqual(["Design", "Portfolio", "Admin"]);
      await say("Restore", ".cats");
      expect((await category("Learning"))!.status).toBe("active");
      await say("Edit category · Admin");
      await until("document.querySelectorAll('.sheet').length === 2");
      await press("Escape");
      expect(await count(".sheet")).toBe(1);
    });

    it("shows a day, its due tasks and its blocks", async () => {
      await load("screen=plan");
      expect(await text(".cal .due")).toBe("Due today: 3 tasks");
      await click(".cal .due");
      expect(await count(".duelist .li")).toBe(3);
      await click(".duelist .li");
      expect(await evaluate("document.querySelector('.sheet textarea').value")).toBe("Write the project introduction");
      await press("Escape");
      await click(".wk button:nth-child(7)");
      expect(await text(".cal .due")).toBe("Due 2 January: 1 task");
      expect(await text(".cal .head b")).toBe("January 2027");
      expect(await count(".blk")).toBe(0);
      await say("Previous week");
      expect(await text(".cal .due")).toBe("Nothing due 26 December");
    });

    it("adds, edits, starts and removes a time block", async () => {
      await load("screen=plan");
      await click(".wk button:nth-child(6)");
      await say("Add a time block at 11:30");
      await until("document.querySelector('.sheet')");
      await type("Lunch with Mona");
      await click("[data-sheet-submit]");
      const lunch = (await data()).blocks.find((block) => block.title === "Lunch with Mona")!;
      expect([lunch.from, lunch.to].map((at) => new Date(at).toISOString())).toEqual(["2027-01-01T09:30:00.000Z", "2027-01-01T10:30:00.000Z"]);
      expect(await text(".blk .open")).toBe("Lunch with Mona 11:30 – 12:30");
      await say("Add a time block", ".cal .head");
      await ready();
      await type("Call Omar 3-3:30pm");
      await press("Enter");
      expect(await count(".blk")).toBe(2);
      await pick("remove");
      await click(`[data-block="${lunch.id}"]`, "right");
      expect(await count(".blk")).toBe(1);
      expect(await toast()).toBe("Time block removedUndo");
      await click(".wk button:nth-child(5)");
      await click("[data-block=block-images] .open");
      expect(await evaluate("document.querySelector('.sheet textarea').value")).toBe("Case study images");
      await press("Escape");
      await hover("[data-block=block-images]");
      await click("[data-block=block-images] .play");
      expect((await data()).clock).toMatchObject({ taskId: "images" });
      await until("document.querySelector('.scene-page')");
    });

    it("lays overlapping blocks side by side and shows a night on both days", async () => {
      await load("screen=plan&state=busy");
      const boxes = await evaluate<Record<string, number[]>>(`Object.fromEntries([...document.querySelectorAll('.blk')].map((item) => {
        const box = item.getBoundingClientRect();
        return [item.dataset.block, [box.left, box.top, box.right, box.bottom]];
      }))`);
      const list = Object.values(boxes);
      expect(list).toHaveLength(7);
      for (const [index, a] of list.entries()) for (const b of list.slice(index + 1))
        expect(a[0]! < b[2]! && b[0]! < a[2]! && a[1]! < b[3]! && b[1]! < a[3]!).toBe(false);
      await click(".wk button:nth-child(4)");
      expect(await evaluate("[...document.querySelectorAll('.blk')].map((item) => item.dataset.block)")).toEqual(["night"]);
      await click(".wk button:nth-child(6)");
      expect(await evaluate("[...document.querySelectorAll('.blk')].map((item) => item.dataset.block)")).toEqual(["f"]);
    });

    it("slides the calendar over a small window and closes it with Esc", async () => {
      await send("Emulation.setDeviceMetricsOverride", { width: 960, height: 620, deviceScaleFactor: 1, mobile: false });
      try {
        await load("screen=plan");
        expect(await count(".cal")).toBe(0);
        await say("Show calendar");
        expect(await count(".cal")).toBe(1);
        await evaluate("document.querySelector('.wk button').focus()");
        await press("Escape");
        expect(await count(".cal")).toBe(0);
      } finally {
        await send("Emulation.setDeviceMetricsOverride", { width: 1180, height: 760, deviceScaleFactor: 1, mobile: false });
      }
    });

    it("stays quick with 300 long tasks", async () => {
      await load("screen=plan&state=long");
      expect((await rows()).length).toBeGreaterThan(300);
      await click(find);
      // The time from a key press to the next picture, and how many rows a tick of the clock redraws.
      const slowest = await evaluate<number>(`(async () => {
        const input = document.activeElement;
        const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
        let slowest = 0;
        for (const text of ["c", "co", "cov", "cove", "cover", ""]) {
          const from = performance.now();
          set.call(input, text);
          input.dispatchEvent(new Event("input", { bubbles: true }));
          await new Promise((done) => requestAnimationFrame(() => setTimeout(done)));
          slowest = Math.max(slowest, performance.now() - from);
          await new Promise((done) => setTimeout(done, 150));
        }
        return slowest;
      })()`);
      expect(slowest).toBeLessThan(200);
    });
  });

  describe("Sheets", () => {
    const line = (label: string) => evaluate<number>(`[...document.querySelectorAll('.sheet .fr')].findIndex((item) => item.firstChild.textContent === ${JSON.stringify(label)}) + 1`);
    // The title takes its height one frame after the sheet opens.
    const control = async (label: string, last = false) => commit().then(async () => `.sheet .fr:nth-child(${await line(label)}) ${last ? ".choice:last-child " : ""}.pick`);
    const save = async () => { await click("[data-sheet-submit]"); await commit(); };
    const retitle = async (value: string) => {
      await evaluate("document.querySelector('.sheet textarea').focus(); document.querySelector('.sheet textarea').select()");
      await type(value);
    };
    // Chooses by typing into a dropdown that reads dates, times or lengths.
    async function write(opener: string, value: string) {
      await click(opener);
      await until("document.activeElement.closest('.pop')");
      await type(value);
      await press("Enter");
      await commit();
    }
    const elsewhere = (patch: string) => evaluate(`(() => { const data = window.harness.data(); window.harness.change(${patch}); })()`).then(commit);

    it("edits every field of a task and saves with ⌘Return", async () => {
      await load("screen=plan");
      await click(`${row("images")} .t`);
      expect(await evaluate("document.querySelector('.sheet').getAttribute('aria-label')")).toBe("Edit task");
      await retitle("Pick the photos");
      await choose(await control("Category"), "Learning");
      await write(await control("Due"), "5 jan");
      await write(await control("Due", true), "9:30");
      await write(await control("Estimate"), "1h");
      expect(await text(".sheet .fr:nth-child(3)")).toContain("125 min focused");
      await say("High", ".sheet");
      await choose(await control("Repeat"), "Every week");
      await click(".sheet .sw");
      await choose(await control("Parent task"), "Write the project introduction");
      await click(".sheet .partof .pick");
      await until("document.querySelector('.pop')");
      await evaluate("[...document.querySelectorAll('.pop [role=option]')].find((option) => option.textContent.includes('Take a walk')).click()");
      await press("Escape");
      expect(await sheet()).toBe(true);
      await evaluate("document.querySelector('.sheet').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', metaKey: true, bubbles: true }))");
      await until("!document.querySelector('.sheet')");
      expect(await task("images")).toMatchObject({
        title: "Pick the photos", category: "Learning", date: "2027-01-05", dueTime: "09:30", minutes: 60, priority: 2,
        repeat: "weekly", queued: true, parent: "intro", goals: ["portfolio"], habits: ["walk"],
      });
      expect((await task("images"))!.ar).toBeUndefined();
    });

    it("keeps an untouched task exactly as it was", async () => {
      await load("screen=plan");
      const before = await task("images");
      await click(`${row("images")} .t`);
      await save();
      expect(await task("images")).toEqual(before);
    });

    it("clears a date, time and length", async () => {
      await load("screen=plan");
      await click(`${row("images")} .t`);
      await choose(await control("Due", true), "No time");
      await choose(await control("Due"), "No date");
      await save();
      expect(await task("images")).toMatchObject({ date: "" });
      expect((await task("images"))!.dueTime).toBeUndefined();
    });

    it("creates a category from the sheet", async () => {
      await load("screen=plan");
      await click(`${row("images")} .t`);
      await write(await control("Category"), "Print");
      expect((await data()).categories!.map((item) => item.name)).not.toContain("Print");
      await save();
      expect(await task("images")).toMatchObject({ category: "Print", categoryId: (await category("Print"))!.id });
    });

    it("explains what is missing in a task", async () => {
      await load("screen=plan");
      await click(`${row("notes")} .t`);
      await retitle(" ");
      await save();
      expect(await text(".sheet [role=alert]")).toBe("Give it a name first.");
      await retitle("Notes");
      expect(await count(".sheet [role=alert]")).toBe(0);
      await choose(await control("Due"), "No date");
      await save();
      expect(await text(".sheet [role=alert]")).toBe("A task that repeats needs a date.");
      expect((await task("notes"))!.date).toBe("2026-12-31");
      await press("Escape");
      expect(await count(".sheet")).toBe(0);
    });

    it("archives a task only after a second click", async () => {
      await load("screen=plan");
      await click(`${row("images")} .t`);
      await click(".sheet .ft .btn");
      expect((await task("images"))!.archived).toBeFalsy();
      expect(await text(".sheet .ft .btn")).toBe("Confirm archive");
      await click(".sheet .ft .btn");
      expect((await task("images"))!.archived).toBe(true);
      expect(await toast()).toBe("Task archivedUndo");
    });

    it("does not overwrite what changed on another device", async () => {
      const changed = "This item changed on another device. Copy your edits and reopen it to review the latest version.";
      await load("screen=plan");
      await click(`${row("images")} .t`);
      await retitle("Mine");
      await elsewhere("{ tasks: data.tasks.map((task) => task.id === 'images' ? { ...task, title: 'Theirs', ar: undefined } : task) }");
      await save();
      expect(await text(".sheet .note [role=alert]")).toBe(changed);
      expect((await task("images"))!.title).toBe("Theirs");
      expect(await evaluate("document.querySelector('.sheet textarea').value")).toBe("Mine");
      await press("Escape");
      // A change to another field is kept beside mine.
      await click(`${row("images")} .t`);
      await retitle("Mine");
      await elsewhere("{ tasks: data.tasks.map((task) => task.id === 'images' ? { ...task, minutes: 5 } : task) }");
      await save();
      expect(await task("images")).toMatchObject({ title: "Mine", minutes: 5 });
    });

    it("does not overwrite a block or category that changed on another device", async () => {
      await load("screen=plan");
      await click("[data-block=block-images] .open");
      await elsewhere("{ blocks: data.blocks.map((block) => block.id === 'block-images' ? { ...block, title: 'Theirs' } : block) }");
      expect(await text(".sheet [role=alert]")).toBe("This block changed on another device. Reopen it to review.");
      expect(await evaluate("document.querySelector('[data-sheet-submit]').disabled")).toBe(true);
      await press("Escape");
      await pick("edit");
      await click(`${group("Design")} h2`, "right");
      await until("document.querySelector('.sheet')");
      await elsewhere("{ categories: data.categories.map((item) => item.name === 'Design' ? { ...item, color: '#000000', updatedAt: item.updatedAt + 1 } : item) }");
      expect(await text(".sheet [role=alert]")).toBe("This category changed. Reopen it to review.");
      expect(await evaluate("document.querySelector('[data-sheet-submit]').disabled")).toBe(true);
    });

    it("carries the typed line into All details, and gives it back on Cancel", async () => {
      await open();
      await type("Print the posters tomorrow 3pm 45m #Design !high");
      await say("All details");
      await until("document.querySelector('.sheet')");
      expect(await count(".adder")).toBe(0);
      expect(await evaluate("document.querySelector('.sheet textarea').value")).toBe("Print the posters");
      expect(await text(".sheet .form-body")).toMatch(/Design.*1 Jan 2027.*15:00.*45 min/);
      await say("Cancel", ".sheet");
      expect((await data()).tasks).toHaveLength(5);
      await menu("new");
      await ready();
      expect(await typed()).toContain("Print the posters");
      await say("All details");
      await until("document.querySelector('.sheet')");
      await save();
      expect(await newest()).toMatchObject({ title: "Print the posters", date: "2027-01-01", dueTime: "15:00", minutes: 45, category: "Design", priority: 2 });
      expect(await toast()).toBe("Added: Print the postersUndo");
      await menu("new");
      await ready();
      expect(await typed()).toBe("");
    });

    it("edits a habit", async () => {
      await load();
      await pick("edit");
      await click(".tile", "right");
      await until("document.querySelector('.sheet')");
      await retitle("Draw");
      await choose(await control("Weekly target"), "2 a week");
      for (const day of [1, 7]) await click(`.sheet .chip.day:nth-child(${day}), .sheet .chips > :nth-child(${day}) button`);
      await choose(await control("Linked tasks"), "Draft the cover layout");
      await press("Escape");
      await save();
      expect((await data()).habits[0]).toMatchObject({ title: "Draw", target: 2, days: [1, 2, 3, 4, 5] });
      expect((await task("draft"))!.habits).toEqual(["practice"]);
    });

    it("refuses fewer days than the target, and archives a habit after asking", async () => {
      await load();
      await pick("edit");
      await click(".tile:nth-child(2)", "right");
      await until("document.querySelector('.sheet')");
      await click(".sheet .chip.day");
      await save();
      expect(await text(".sheet [role=alert]")).toContain("select enough days to meet your target");
      await say("Archive…", ".sheet");
      expect(await text(".sheet .note")).toContain("pauses new check-ins");
      await say("Confirm archive", ".sheet");
      expect((await data()).habits[1]!.archived).toBe(true);
      expect(await toast()).toBe("Habit archivedUndo");
    });

    it("writes a goal with its date, tasks and milestones", async () => {
      await open("screen=goals");
      await type("Open the shop 20 jan");
      await say("All details");
      await until("document.querySelector('.sheet')");
      expect(await text(".sheet .form-body")).toContain("20 Jan 2027");
      await choose(await control("Linked tasks"), "Draft the cover layout");
      await press("Escape");
      await click(".sheet [name=milestone]");
      await type("Photos");
      await press("Enter");
      await type("Pricse");
      await press("Enter");
      await type("Orders");
      await evaluate("(() => { const field = document.querySelectorAll('.steps .li input')[1]; field.focus(); field.select(); })()");
      await type("Prices");
      await say("Remove milestone · Photos", ".sheet");
      await save();
      const goal = (await data()).goals.find((item) => item.title === "Open the shop")!;
      expect(goal).toMatchObject({ due: "2027-01-20", done: false });
      expect(goal.milestones.map((item) => item.title)).toEqual(["Prices", "Orders"]);
      expect((await task("draft"))!.goals).toEqual([goal.id]);
    });

    it("moves a block with its length, and refuses an end before the start", async () => {
      await load("screen=plan");
      await click("[data-block=block-images] .open");
      await write(await control("Starts", true), "16:30");
      expect(await text(`.sheet .fr:nth-child(${await line("Ends")})`)).toContain("17:30");
      await write(await control("Ends", true), "16:00");
      await save();
      expect(await text(".sheet [role=alert]")).toContain("choose a later end");
      await write(await control("Ends"), "1 jan");
      await choose(await control("Task"), "None");
      await save();
      const block = (await data()).blocks.find((item) => item.id === "block-images")!;
      expect([block.from, block.to].map((at) => new Date(at).toISOString())).toEqual(["2026-12-31T14:30:00.000Z", "2027-01-01T14:00:00.000Z"]);
      expect(block.taskId).toBeUndefined();
      await click("[data-block=block-images] .open");
      await say("Remove…", ".sheet");
      await say("Confirm removal", ".sheet");
      expect((await data()).blocks).toHaveLength(2);
    });

    it("fits a small window, with a long name and in Arabic", async () => {
      await send("Emulation.setDeviceMetricsOverride", { width: 960, height: 620, deviceScaleFactor: 1, mobile: false });
      try {
        for (const lang of ["en", "ar"]) {
          await load(`screen=plan&state=long&lang=${lang}`);
          await click(`${row("long-2")} .t`);
          await until("document.querySelector('.sheet .title').offsetHeight > 60");
          expect(await evaluate(`(() => {
            const box = document.querySelector(".sheet").getBoundingClientRect();
            const inside = [...document.querySelectorAll(".sheet .fr > *,.sheet .ft > *")].every((item) => {
              const at = item.getBoundingClientRect();
              return at.left >= box.left && at.right <= box.right && at.bottom <= box.bottom;
            });
            return inside && box.top >= 0 && box.bottom <= innerHeight;
          })()`)).toBe(true);
        }
      } finally {
        await send("Emulation.setDeviceMetricsOverride", { width: 1180, height: 760, deviceScaleFactor: 1, mobile: false });
      }
    });
  });

  describe("Habits", () => {
    const habit = async (id: string) => (await data()).habits.find((item) => item.id === id)!;
    const cell = (id: string, date: string) => `[data-habit=${id}][data-day="${date}"]`;
    const look = (id: string, date: string) => evaluate<string>(`document.querySelector('${cell(id, date)}').className.trim()`);
    const locked = (id: string, date: string) => evaluate<boolean>(`document.querySelector('${cell(id, date)}').disabled`);

    it("shows every kind of day", async () => {
      await load("screen=habits&state=marks");
      expect(await look("read", "2026-12-27")).toBe("o d");
      expect(await look("practice", "2026-12-30")).toBe("o f");
      expect(await look("practice", "2026-12-28")).toBe("o d");
      expect(await count(`${cell("practice", "2026-12-28")} .too`)).toBe(1);
      expect(await count(`${cell("read", "2026-12-28")} .too`)).toBe(0);
      expect(await look("walk", "2026-12-29")).toBe("o r");
      expect(await look("walk", "2026-12-31")).toBe("o");
      expect(await look("read", "2027-01-01")).toBe("o u");
      // Not a day of this habit, and a rest day of another.
      expect(await look("practice", "2026-12-27")).toBe("o r");
      expect([await locked("walk", "2026-12-29"), await locked("practice", "2026-12-27"), await locked("read", "2027-01-01"), await locked("walk", "2026-12-31")]).toEqual([true, true, true, false]);
      expect(await evaluate("[...document.querySelectorAll('.aim')].map((item) => item.textContent)")).toEqual(["3 of 3", "4 of 3", "2 of 5", "2 of 4"]);
    });

    it("checks in and out, and adds a manual check-in to one from focus", async () => {
      await load("screen=habits");
      await click(cell("walk", "2026-12-31"));
      expect((await habit("walk")).checks).toContain("2026-12-31");
      await click(cell("walk", "2026-12-31"));
      expect((await habit("walk")).checks).not.toContain("2026-12-31");
      await click(cell("practice", "2026-12-30"));
      expect((await habit("practice")).checks).toEqual(["2026-12-30"]);
      await click(cell("practice", "2026-12-30"));
      expect((await habit("practice")).checks).toEqual([]);
      expect(await look("practice", "2026-12-30")).toBe("o f");
    });

    it("goes back in weeks and returns, never past this one", async () => {
      await load("screen=habits");
      const next = "document.querySelector('[aria-label=\"Next week\"]').disabled";
      expect(await text(".bar h1 + span")).toBe("27 December – 2 January");
      expect(await evaluate(next)).toBe(true);
      await say("Previous week");
      expect(await text(".bar h1 + span")).toBe("20 December – 26 December");
      expect(await count(".hg .col")).toBe(0);
      expect(await evaluate(next)).toBe(false);
      await say("Previous week");
      await say("This week");
      expect(await text(".bar h1 + span")).toBe("27 December – 2 January");
      expect(await count(".hg .col")).toBe(1);
    });

    it("walks over the days with the arrow keys", async () => {
      await load("screen=habits");
      await evaluate(`document.querySelector('${cell("walk", "2026-12-31")}').focus()`);
      await press("ArrowLeft", "ArrowLeft");
      expect(await focused(cell("walk", "2026-12-28"))).toBe(true);
      await press("ArrowUp");
      expect(await focused(cell("read", "2026-12-28"))).toBe(true);
      await press(" ");
      expect((await habit("read")).checks).not.toContain("2026-12-28");
    });

    it("rests today, edits and archives from the menu, and restores", async () => {
      await load("screen=habits");
      await pick("rest");
      await click(".nm .hi", "right");
      expect((await habit("practice")).rest).toEqual(["2026-12-31"]);
      expect(await look("practice", "2026-12-31")).toBe("o r");
      await click(".toast button");
      expect((await habit("practice")).rest).toEqual([]);
      await pick("archive");
      await evaluate("document.querySelector('.nm .hov .ib').focus()");
      await press("Enter");
      await until("document.querySelector('dialog')");
      await click("dialog .btn.danger");
      expect((await habit("practice")).archived).toBe(true);
      expect(await text(".key [aria-expanded]")).toBe("3 archived");
      await click(".key [aria-expanded]");
      expect(await count(".shelf .li")).toBe(3);
      await say("Restore habit · Stretch");
      expect((await habit("old-a")).archived).toBe(false);
      expect(await text(".key [aria-expanded]")).toBe("2 archived");
      await click(".nm .t");
      expect(await evaluate("document.querySelector('.sheet textarea').value")).toBe("Read 10 pages");
    });

    it("keeps twelve long names inside their rows", async () => {
      await send("Emulation.setDeviceMetricsOverride", { width: 960, height: 620, deviceScaleFactor: 1, mobile: false });
      try {
        for (const lang of ["en", "ar"]) {
          await load(`screen=habits&state=long&lang=${lang}`);
          expect(await count(".nm")).toBe(12);
          expect(await evaluate("[...document.querySelectorAll('.nm')].every((item) => item.querySelector('.t').offsetHeight <= 44 && item.scrollWidth <= item.clientWidth + 1)")).toBe(true);
          expect(await evaluate("document.querySelector('.body').scrollWidth <= document.querySelector('.body').clientWidth")).toBe(true);
        }
      } finally {
        await send("Emulation.setDeviceMetricsOverride", { width: 1180, height: 760, deviceScaleFactor: 1, mobile: false });
      }
    });

    it("says what to do without habits", async () => {
      await load("screen=habits&state=empty");
      await click(".none button");
      await ready();
      await type("Stretch mon, wed and fri");
      await press("Enter");
      expect((await data()).habits[0]).toMatchObject({ title: "Stretch", days: [1, 3, 5], target: 3 });
    });
  });

  describe("with data made on the web", () => {
    const habit = async (id: string) => (await data()).habits.find((item) => item.id === id)!;
    const edit = async (screen: string, opener: string) => {
      await load(`screen=${screen}&state=web`);
      await click(opener);
      await until("document.querySelector('.sheet')");
      await commit();
    };
    const target = ".sheet .form-body > :first-child .pick";
    const save = async () => { await click("[data-sheet-submit]"); await commit(); };
    const nameOfHabit = (index: number) => `.hg > [role=row]:nth-of-type(${index + 1}) .nm .t`;
    afterEach(async () => { expect(dataSchema.safeParse(await data()).error).toBeUndefined(); });

    it("lists the tasks pinned for today and no older pin", async () => {
      await load("screen=today&state=web");
      expect([await count(row("far")), await count(row("undated")), await count(row("unpinned"))]).toEqual([1, 1, 0]);
      expect(await text(row("far"))).toBe("Book the printer20 Jan");
      expect(await text(row("undated"))).toBe("Water the plants");
      expect(await count(`${row("undated")} .late`)).toBe(0);
      await click(`${row("far")} .ck`);
      expect(await task("far")).toMatchObject({ done: true, pinnedOn: "2026-12-31" });
      expect(await count(row("far"))).toBe(1);
    });

    it("keeps a pin while the task is edited", async () => {
      await edit("today", `${row("far")} .t`);
      await evaluate("document.querySelector('.sheet textarea').focus(); document.querySelector('.sheet textarea').select()");
      await type("Book both printers");
      await save();
      expect(await task("far")).toMatchObject({ title: "Book both printers", date: "2027-01-20", pinnedOn: "2026-12-31" });
    });

    it("counts a habit in its own month or run of days", async () => {
      await load("screen=habits&state=web");
      expect(await evaluate("[...document.querySelectorAll('.aim')].map((item) => item.textContent)")).toEqual(["2 of 12Monthly", "2 of 5Every 10 days", "2 of 5", "2 of 4"]);
      expect(await evaluate("[...document.querySelectorAll('.aim')].every((item) => item.scrollWidth <= item.clientWidth)")).toBe(true);
      // The week before last is still December, but the other habit had its weekly rule then.
      for (let week = 0; week < 2; week++) await evaluate("document.querySelector('[aria-label=\"Previous week\"]').click()").then(commit);
      expect(await text(".aim")).toBe("2 of 12Monthly");
      expect(await evaluate("document.querySelectorAll('.aim')[1].textContent")).toBe("0 of 2");
      await load("screen=today&state=web");
      expect(await evaluate("[...document.querySelectorAll('.tile .cap')].map((item) => item.textContent)")).toEqual(["2 of 12 · Monthly", "2 of 5 · Every 10 days", "2 of 5 this week"]);
    });

    it("saves another name for a monthly habit and leaves its rule alone", async () => {
      await edit("habits", nameOfHabit(1));
      const before = await habit("practice");
      expect(await text(target)).toBe("12 a month");
      await evaluate("document.querySelector('.sheet textarea').focus(); document.querySelector('.sheet textarea').select()");
      await type("Draw");
      await save();
      const { ar, ...rest } = before;
      expect(ar).toBeTruthy();
      expect(await habit("practice")).toEqual({ ...rest, title: "Draw" });
    });

    it("starts a changed rule today and keeps what was before", async () => {
      await edit("habits", nameOfHabit(1));
      await choose(target, "20 a month");
      await save();
      expect(await habit("practice")).toMatchObject({
        period: "month", target: 20, categoryIds: [(await data()).categories![0]!.id],
        previous: [{ period: "month", target: 12, until: "2026-12-31" }],
      });
      await edit("habits", nameOfHabit(2));
      expect(await text(target)).toBe("5 in 10 days");
      await choose(target, "10 in 10 days");
      await save();
      expect(await habit("read")).toMatchObject({ period: "custom", every: 10, target: 10, previous: [{ target: 2, until: "2026-12-20" }, { every: 10, target: 5, until: "2026-12-31" }] });
    });

    it("never mixes a rule from here with one from another device", async () => {
      await edit("habits", nameOfHabit(1));
      await choose(target, "20 a month");
      await evaluate("window.harness.change({ habits: window.harness.data().habits.map((item) => item.id === 'practice' ? { ...item, period: undefined, target: 2 } : item) })").then(commit);
      await save();
      expect(await text(".sheet [role=alert]")).toContain("changed on another device");
      expect((await habit("practice")).target).toBe(2);
    });

    it("counts the tasks of a goal’s categories and keeps them", async () => {
      await load("screen=goals&state=web");
      expect(await text("[data-goal=typing-goal] .more")).toBe("0 of 1 linked task done");
      await click("[data-goal=typing-goal] h2 button");
      await until("document.querySelector('.sheet')");
      await click(".sheet [name=milestone]");
      await type("First hour");
      await save();
      const goal = (await data()).goals.find((item) => item.id === "typing-goal")!;
      expect(goal).toMatchObject({ milestones: [{ title: "First hour" }], categoryIds: [(await data()).categories![2]!.id] });
    });

    it("keeps an archived task’s link when it comes back while the form is open", async () => {
      await load("screen=habits&state=web");
      const shelve = (archived: boolean) => evaluate(`window.harness.change({ tasks: window.harness.data().tasks.map((item) => item.id === "notes" ? { ...item, archived: ${archived}, habits: ["practice"] } : item) })`).then(commit);
      await shelve(true);
      await click(nameOfHabit(1));
      await until("document.querySelector('.sheet')");
      await shelve(false);
      await save();
      expect((await task("notes"))!.habits).toEqual(["practice"]);
    });

    it("gives a past session credit only for what it was about", async () => {
      const entry = async () => (await data()).history.find((item) => item.id === "s-mon-2")!;
      const reopen = async () => {
        await evaluate(`document.querySelector('${row("s-mon-2")} button').click()`);
        await until("document.querySelector('.sheet')");
        await commit();
      };
      await load("screen=insights&state=web");
      await reopen();
      await evaluate("document.querySelector('.sheet textarea').focus()");
      await type("Quiet");
      await save();
      // Learning counts for the walk by now, but this session was saved before that.
      expect(await entry()).toMatchObject({ note: "Quiet" });
      expect((await entry()).habitIds).toBeUndefined();
      await reopen();
      await choose(".sheet .part .fr:nth-child(1) .pick", "Write the project introduction");
      await save();
      expect((await entry()).habitIds).toEqual(["practice"]);
      await reopen();
      await choose(".sheet .part .fr:nth-child(2) .pick", "Learning");
      await save();
      expect((await entry()).habitIds).toEqual(["walk"]);
    });

    it("refuses a block for a task that was archived meanwhile", async () => {
      await load("screen=plan&state=web");
      await click("[data-block=block-images] .open");
      await until("document.querySelector('.sheet')");
      await commit();
      const label = await evaluate<number>("[...document.querySelectorAll('.sheet .fr')].findIndex((item) => item.firstChild.textContent === 'Task') + 1");
      await choose(`.sheet .fr:nth-child(${label}) .pick`, "Draft the cover layout");
      await evaluate("window.harness.change({ tasks: window.harness.data().tasks.map((item) => item.id === 'draft' ? { ...item, archived: true } : item) })").then(commit);
      await save();
      expect(await count(".sheet [role=alert]")).toBe(1);
      expect((await data()).blocks.find((item) => item.id === "block-images")!.taskId).toBe("images");
    });
  });

  describe("Goals", () => {
    const goal = async (id: string) => (await data()).goals.find((item) => item.id === id)!;
    const box = (id: string) => `[data-goal=${id}]`;

    it("shows progress, dates and linked tasks", async () => {
      await load("screen=goals&state=goalsSample");
      expect(await evaluate("[...document.querySelectorAll('.pct')].map((item) => item.textContent)")).toEqual(["50%", "33%", "0%"]);
      expect(await evaluate("[...document.querySelectorAll('.when')].map((item) => item.textContent)")).toEqual(
        ["21 January · in 21 days", "20 March · in 79 days", "No target date"]);
      expect(await text(`${box("portfolio")} .more`)).toBe("1 of 4 linked tasks done");
      await click(`${box("portfolio")} .more`);
      await until("document.querySelector('.plan')");
    });

    it("completes a milestone, and says when the goal is reached", async () => {
      await load("screen=goals");
      await click(`${box("books")} .path > :nth-child(2) .step`);
      expect((await goal("books")).milestones.map((item) => item.done)).toEqual([true, true, false]);
      expect(await text(`${box("books")} .pct`)).toBe("67%");
      await click(`${box("books")} .path > :nth-child(3) .step`);
      expect(await toast()).toBe("Goal reachedUndo");
      expect(await evaluate(`!!(document.querySelector('.reached').compareDocumentPosition(document.querySelector('${box("books")}')) & Node.DOCUMENT_POSITION_FOLLOWING)`)).toBe(true);
      expect(await text(`${box("books")} .when`)).toBe("20 March");
      await click(".toast button");
      expect((await goal("books")).milestones.map((item) => item.done)).toEqual([true, true, false]);
      expect(await count(".reached")).toBe(0);
    });

    it("completes and reopens a goal without milestones or tasks", async () => {
      await load("screen=goals");
      await say("Mark complete");
      expect((await goal("typing-goal")).done).toBe(true);
      expect(await text(`${box("typing-goal")} .pct`)).toBe("100%");
      await say("Reopen goal");
      expect((await goal("typing-goal")).done).toBe(false);
      await pick("done");
      await click(`${box("typing-goal")} h2`, "right");
      expect((await goal("typing-goal")).done).toBe(true);
      expect(await evaluate("window.harness.asked.at(-1).map((item) => item.id)")).toEqual(["edit", "done"]);
    });

    it("lists more than five milestones, a late date and reached goals", async () => {
      await load("screen=goals&state=aims");
      expect(await count(`${box("portfolio")} .checks > *`)).toBe(8);
      expect(await count(`${box("portfolio")} .path`)).toBe(0);
      expect(await count(`${box("books")} .path > *`)).toBe(5);
      expect(await text(`${box("portfolio")} .late`)).toBe("3 days ago");
      expect(await text(`${box("won")} .when`)).toBe("20 December");
      expect(await count(".late")).toBe(1);
      expect(await evaluate("[...document.querySelectorAll('.goal')].at(-1).dataset.goal")).toBe("won");
    });

    it("opens the sheet from the prompt, the name and the menu", async () => {
      await load("screen=goals");
      await click(`${box("typing-goal")} .more`);
      await until("document.querySelector('.sheet')");
      await click(".sheet [name=milestone]");
      await type("Ten minutes a day");
      await click("[data-sheet-submit]");
      expect((await goal("typing-goal")).milestones).toMatchObject([{ title: "Ten minutes a day", done: false }]);
      await click(`${box("books")} h2 button`);
      expect(await evaluate("document.querySelector('.sheet textarea').value")).toBe("Read six books this winter");
      await press("Escape");
      await pick("edit");
      await click(`${box("portfolio")} > .ib`);
      await until("document.querySelector('.sheet')");
      await press("Escape");
      expect(await count(".sheet")).toBe(0);
    });

    it("says what to do without goals", async () => {
      await load("screen=goals&state=empty");
      await click(".none button");
      await ready();
      await type("Launch the shop 20 jan");
      await press("Enter");
      expect((await data()).goals[0]).toMatchObject({ title: "Launch the shop", due: "2027-01-20" });
    });
  });

  describe("Insights", () => {
    const sample = "screen=insights&state=insightsSample";
    const hero = () => evaluate<string[]>("[...document.querySelectorAll('.hero > div > :first-child')].map((item) => item.textContent)");
    const parts = () => evaluate<string[]>("[...document.querySelectorAll('.report [data-part]')].map((item) => item.getAttribute('aria-label') ?? item.textContent)");
    const sessions = () => evaluate<number>("Number(document.querySelector('.log .sec .sub').textContent)");
    const caption = (index: number) => text(`.report > :nth-child(${index}) .sec .cap`);
    const more = ".seg .choice .pick";
    const range = () => text(".bar h1 + span");

    it("adds up the week", async () => {
      await load(sample);
      expect(await text(".bar h1 + span")).toBe("27 December – 2 January");
      expect(await hero()).toEqual(["5h24min", "14", "4.2 / 5"]);
      expect(await evaluate("[...document.querySelectorAll('.cols:not(.hourly) button')].map((item) => item.getAttribute('aria-label').split(' · ')[1])")).toEqual(
        ["35 min", "1 h 35 min", "1 h 4 min", "1 h 50 min", "20 min", "0 min", "0 min"]);
      // Only the highest day and today carry a number.
      expect(await evaluate("[...document.querySelectorAll('.cols em')].map((item) => item.dataset.value)")).toEqual(["110", "20"]);
      expect(await parts()).toEqual(["Portfolio · 2 h 36 min · 48.1%", "Design · 1 h 32 min · 28.4%", "Learning · 52 min · 16%", "Admin · 24 min · 7.4%"]);
      expect(await caption(3)).toBe("Most focused around 9:00");
      expect(await evaluate("[...document.querySelectorAll('.checkin')].map((item) => item.textContent)")).toEqual(["Work on my portfolio3 days", "Read 10 pages4 days", "Take a walk2 days"]);
      expect(await count(".aside .goalrow")).toBe(3);
      expect(await text(".log .li")).toBe("Outline the portfolioToday, 09:20 – 09:4020 min");
      expect(await count(".cols i[style*='height']")).toBe(31);
    });

    it("covers every range", async () => {
      await load("screen=insights");
      const seen: Record<string, [string | undefined, string | undefined]> = {};
      for (const name of ["Today", "Yesterday", "Last week", "Last month", "This year", "Custom range"]) {
        await choose(more, name);
        seen[name] = [await range(), (await hero())[0]];
      }
      expect(seen).toEqual({
        Today: ["Thursday 31 December", "21min"], Yesterday: ["Wednesday 30 December", "1h50min"], "Last week": ["20 – 26 December", "2h19min"],
        "Last month": ["1 – 30 November", "0min"], "This year": ["2026", "7h40min"], "Custom range": ["2026", "7h40min"],
      });
      expect(await count(".between .pick")).toBe(2);
      await click(".seg button:nth-child(2)");
      expect([await range(), await count(".between"), await count(".month button")]).toEqual(["1 – 31 December", 0, 31]);
      await click(".bar .ib:nth-of-type(1)");
      expect(await range()).toBe("1 – 30 November");
      await click(".bar .ib:nth-of-type(1)");
      expect([await range(), await evaluate("document.querySelector('.seg button:nth-child(2)').ariaPressed"), await count(".between")]).toEqual(["1 – 31 October", "true", 0]);
      await click(".seg button:nth-child(1)");
      expect(await evaluate("[...document.querySelectorAll('.bar .ib')].map((item) => item.disabled)")).toEqual([false, true]);
    });

    it("refuses a range that ends before it starts", async () => {
      await load("screen=insights");
      await choose(more, "Custom range");
      await choose(".between .choice:nth-of-type(1) .pick", "Tomorrow");
      expect(await range()).toBe("1 – 2 January");
      await choose(".between .choice:last-child .pick", "Today");
      expect(await text(".body [role=alert]")).toBe("Choose a start and an end on or after that date.");
      expect(await count(".report")).toBe(0);
      await choose(".between .choice:nth-of-type(1) .pick", "Today");
      expect(await hero()).toEqual(["21min", "1", "4.0 / 5"]);
    });

    it("filters by category and says how many", async () => {
      await load("screen=insights&state=bycategory");
      const filter = ".bar > .choice .pick";
      await choose(filter, "Design");
      await press("Escape");
      expect([await text(filter), (await hero())[0], await sessions(), await parts()]).toEqual(["Design", "1h40min", 2, ["Design · 1 h 40 min · 100%"]]);
      await choose(filter, "Learning");
      await press("Escape");
      expect([await text(filter), (await hero())[0]]).toEqual(["2 categories", "2h35min"]);
      await choose(filter, "All categories");
      await press("Escape");
      expect([await text(filter), (await hero())[0]]).toEqual(["All categories", "5h21min"]);
    });

    it("groups, measures and draws in every way", async () => {
      await load(sample);
      const group = "section[aria-labelledby=where] .pick";
      const options = "section[aria-labelledby=where] .sec > .ib";
      await choose(group, "Task");
      expect((await data()).insightGroup).toBe("tasks");
      expect((await parts()).map((part) => part.split(" · ")[0])).toEqual(["Write the project introduction", "Choose images for the case study", "Unassigned", "Outline the portfolio", "Review this week’s notes"]);
      await pick("completed");
      await click(options);
      expect(await evaluate("window.harness.asked.at(-1).map((item) => [item.id, !!item.checked, item.enabled !== false])")).toEqual([
        ["metric", false, false], ["ms", true, true], ["completed", false, true], ["primary", false, true], ["", false, true],
        ["chart", false, false], ["bars", true, true], ["donut", false, true], ["table", false, true]]);
      expect(await parts()).toEqual(["Outline the portfolio · 1 · 100%"]);
      expect(await caption(2)).toBe("Completed tasks · 1");
      // Activities know no completed tasks, so the measure goes back to time.
      await choose(group, "Activity");
      expect(await parts()).toEqual(["No activity · 5 h 24 min · 100%"]);
      await pick("primary");
      await click(options);
      expect(await evaluate("window.harness.asked.at(-1).some((item) => item.id === 'completed')")).toBe(false);
      expect(await parts()).toEqual(["No activity · 14 · 100%"]);
      expect(await text(".foot-note")).toContain("Each session counts once");
      await choose(group, "Category");
      await pick("donut", "table");
      await click(options);
      expect((await data()).insightChart).toBe("donut");
      expect([await count(".round circle"), (await parts()).length]).toEqual([4, 4]);
      await click(options);
      expect((await data()).insightChart).toBe("table");
      expect(await count(".tbl th")).toBe(9);
      const names = () => evaluate<string[]>("[...document.querySelectorAll('.tbl tbody tr')].map((row) => row.cells[0].textContent)");
      expect(await names()).toEqual(["Portfolio", "Design", "Learning", "Admin"]);
      await click("[data-sort=name] button");
      await click("[data-sort=name] button");
      expect(await names()).toEqual(["Admin", "Design", "Learning", "Portfolio"]);
      expect(await evaluate("document.querySelector('[data-sort=name]').ariaSort")).toBe("ascending");
      expect(await evaluate("[...document.querySelector('.tbl tbody tr:last-child').cells].map((cell) => cell.textContent)")).toEqual(
        ["Portfolio", "2 h 36 min", "48.1%", "8", "8", "20 min", "1", "1", "45 min"]);
    });

    it("opens a row, then its task, and comes back", async () => {
      await load(sample);
      await click(".report [data-part]");
      expect(await text(".trail")).toBe("BackPortfolio");
      expect(await text(".facts")).toContain("Focused time2 h 36 min");
      expect(await parts()).toEqual(["Write the project introduction · 2 h 1 min · 77.6%", "Outline the portfolio · 35 min · 22.4%"]);
      expect(await sessions()).toBe(8);
      expect(await evaluate("document.activeElement.textContent")).toBe("Back");
      await click(".report [data-part]");
      expect(await text(".trail")).toBe("BackPortfolioWrite the project introduction");
      expect([await sessions(), await count(".report [data-part]"), await text(".only .line1")]).toEqual([6, 0, "Portfolio · Write the project introduction"]);
      // Changing the task elsewhere changes what is shown.
      await evaluate("window.harness.change({ tasks: window.harness.data().tasks.map((task) => task.id === 'intro' ? { ...task, title: 'New name' } : task) })");
      await commit();
      expect(await text(".trail")).toBe("BackPortfolioNew name");
      await click(".trail button");
      await click(".trail button");
      expect([await count(".trail"), (await parts()).length, await sessions()]).toEqual([0, 4, 14]);
    });

    it("walks the marks with the keyboard, reads their values and filters the sessions", async () => {
      await load(sample);
      expect(await evaluate("[...document.querySelectorAll('.report [role=group]')].map((group) => [...group.querySelectorAll('button')].filter((mark) => mark.tabIndex === 0 && !mark.disabled).length)")).toEqual([1, 1, 1]);
      await evaluate("document.querySelector('.cols button').focus()");
      await commit();
      expect(await caption(1)).toBe("Sun 27 Dec · 35 min");
      await press("ArrowRight", "ArrowRight", "ArrowRight");
      expect(await caption(1)).toBe("Wed 30 Dec · 1 h 50 min");
      await press("End");
      expect(await caption(1)).toBe("Thu 31 Dec · 20 min");
      await press("ArrowLeft", "Enter");
      expect([await sessions(), await text(".only .line1"), await focused(".cols [aria-pressed=true]")]).toEqual([3, "Yesterday", true]);
      await press("Enter");
      expect(await sessions()).toBe(14);
      await click(".hourly button:nth-child(15)");
      expect([await sessions(), await text(".only .line1"), await text(".log .took")]).toEqual([1, "14:00", "42 min"]);
      await click(".only");
      expect([await sessions(), await count(".only")]).toEqual([14, 0]);
    });

    it("maps a month, a year and ten years", async () => {
      await load("screen=insights&state=everyday");
      await click(".seg button:nth-child(2)");
      await evaluate("document.querySelector('.month button[data-at=\"26\"]').focus()");
      await press("ArrowUp");
      expect(await caption(1)).toMatch(/^Sun 20 Dec · /);
      await choose(more, "This year");
      expect(await count(".weeks button")).toBeGreaterThan(290);
      expect(await evaluate("(() => { const year = document.querySelector('.year'); return year.scrollWidth <= year.clientWidth + 1; })()")).toBe(true);
      await evaluate("document.querySelector('.weeks button').focus()");
      await press("End");
      expect(await caption(1)).toBe("Thu, 31 Dec 2026 · 21 min");
      await press("ArrowUp");
      expect(await caption(1)).toBe("Wed, 30 Dec 2026 · 1 h 50 min");
      await press("ArrowLeft");
      expect(await caption(1)).toMatch(/^Wed, 23 Dec 2026/);
      expect(await count(".log [data-row]")).toBe(50);
      await say("Show more");
      expect(await count(".log [data-row]")).toBe(100);
    });

    it("leaves no hole above a short list of sessions", async () => {
      // From the last thing in one part to the start of the part below it.
      const space = (upper: string, lower: string) => evaluate<number>(
        `document.querySelector(${JSON.stringify(lower)}).getBoundingClientRect().top - document.querySelector(${JSON.stringify(upper)}).lastElementChild.getBoundingClientRect().bottom`);
      const time = "[aria-labelledby=time-of-day]";
      for (const state of ["nohistory", "decade"]) {
        await load(`screen=insights&state=${state}`);
        for (const name of ["Today", "Last month", "This year"]) {
          await choose(more, name);
          expect([state, name, Math.round(await space(time, ".log"))]).toEqual([state, name, 22]);
        }
      }
      // The table takes both columns, which moves the review above the sessions.
      await load("screen=insights&state=nohistory");
      await evaluate("window.harness.change({ insightChart: 'table' })");
      await until("document.querySelector('.whole-row')");
      expect(Math.round(await space("[aria-labelledby=review]", ".log"))).toBe(22);
    });

    it("keeps the data in a table, days without focus included", async () => {
      await load("screen=insights");
      await evaluate("document.querySelector('.report .hov .ib').focus()");
      expect(await evaluate("document.querySelector('.report .hov .ib').getAttribute('aria-label')")).toBe("View data table");
      await press("Enter");
      await until("document.querySelector('.sheet table')");
      expect(await evaluate("[...document.querySelectorAll('.sheet tbody tr')].slice(3, 6).map((row) => row.textContent)")).toEqual(["Wed, 30 Dec 20261 h 50 min", "Thu, 31 Dec 202621 min", "Fri, 1 Jan 20270 min"]);
      await evaluate("document.querySelectorAll('.sheet tbody button')[0].click()");
      await commit();
      expect([await count(".sheet"), await text(".only .line1")]).toEqual([0, "Sun 27 Dec"]);
    });

    it("saves a review, and keeps one that changed elsewhere", async () => {
      await load("screen=insights");
      const answers = () => evaluate<string[]>("[...document.querySelectorAll('.answers textarea')].map((field) => field.value)");
      expect(await count(".report form button")).toBe(0);
      await click(".answers label:last-child textarea");
      await press("End");
      await type(" And rest.");
      await say("Save review");
      expect((await data()).reviews).toMatchObject({ "week-2026-12-27": "Starting before I open messages.", "week-2026-12-27-next": "Keep the first hour for the case study. And rest." });
      expect(await text(".report form [role=status]")).toBe("Review added");
      await click(".answers textarea");
      await type("Mine: ");
      await evaluate("window.harness.change({ reviews: { 'week-2026-12-27': 'Theirs' } })");
      await commit();
      expect((await answers())[0]).toContain("Mine: ");
      expect(await text(".report form .note")).toContain("changed on another device");
      expect(await evaluate("document.querySelector('.report form .btn').disabled")).toBe(true);
      await say("Reload latest version");
      expect(await answers()).toEqual(["Theirs", ""]);
      await evaluate("(() => { const field = document.querySelector('.answers textarea'); field.focus(); field.select(); })()");
      await press("Backspace");
      expect(await evaluate("document.querySelector('.report form .btn').disabled")).toBe(true);
      expect((await data()).reviews["week-2026-12-27"]).toBe("Theirs");
    });

    it("edits, removes and restores a session, and logs a new one", async () => {
      await load("screen=insights");
      await click(".log .li");
      expect(await text(".sheet .ttl")).toBe("Edit focus session");
      await press("Escape");
      await pick("remove");
      await click(".log .li", "right");
      expect(await evaluate("window.harness.asked.at(-1).map((item) => item.label)")).toEqual(["Edit focus session", "", "Remove session…"]);
      await say("Cancel", ".sheet");
      expect((await data()).history.length).toBe(14);
      await evaluate("document.querySelector('.log .li').focus()");
      await press("ArrowDown", "Delete");
      await until("document.querySelector('.sheet')");
      expect(await text(".sheet .ttl")).toBe("Write the project introduction");
      await say("Remove session", ".sheet");
      expect((await data()).history.map((entry) => entry.id)).not.toContain("s-wed-1");
      await click(".toast button");
      expect((await data()).history.length).toBe(14);
      await say("Log time");
      await ready();
      await type("Read the brief 8:00-8:25");
      await press("Enter");
      expect((await data()).history.length).toBe(15);
    });

    it("speaks Arabic and says what to do without history", async () => {
      await load("screen=insights&lang=ar&state=nohistory");
      expect(await hero()).toEqual(["٠د", "٠", "—"]);
      expect(await text("section[aria-labelledby=where] .none")).toBe("مفيش تركيز متسجّل في الاختيار ده.سجّل وقت");
      expect(await text(".log .none")).toBe("لسه مفيش جلسات تركيز.");
      await load("screen=insights&lang=ar");
      expect(await hero()).toEqual(["٥س٢١د", "٧", "٤.١ من ٥"]);
      expect(await text(".log .li")).toBe("جهّز خطة البورتفوليوالنهارده، ٠٩:٢٠ – ٠٩:٤١٢١ دقيقة");
      // The week runs from the right, so the left arrow goes on to the next day.
      await evaluate("document.querySelector('.cols button').focus()");
      await press("ArrowLeft");
      expect(await caption(1)).toContain("١ س ٣٥ د");
    });
  });

  describe("Garden", () => {
    const sample = "screen=garden&state=gardenSample";

    it("shows the level, records, achievements and today's challenge", async () => {
      await load(sample);
      expect(await text(".lv")).toBe("Level 5Olive grove240 of 500 XP to level 6");
      expect(await text(".coins")).toBe("10");
      expect(await evaluate("[...document.querySelectorAll('.record')].map((item) => item.textContent)")).toEqual(["9 daysLongest streak", "75 minLongest session"]);
      expect(await evaluate("[...document.querySelectorAll('.md > div')].map((item) => item.textContent)")).toEqual(
        ["First sproutCommonEarned", "Three days in a rowRareEarned", "Ten hours of focusEpicEarned", "Five goals reachedLegendaryLocked"]);
      expect(await text(".dare .cap")).toBe("Focus for 25 minutes in total · 24 done");
      await click(".dare .ib");
      expect([await count(".dare"), (await data()).dismissedDay]).toEqual([0, "2026-12-31"]);
    });

    it("says when the challenge is done", async () => {
      await load("screen=garden&state=finished");
      expect([await text(".dare .cap"), await count(".dare .ck.on")]).toEqual(["Focus for 25 minutes in total · Done", 1]);
    });

    it("uses a pot that is owned and buys one only with enough coins", async () => {
      await load(sample);
      const pots = () => evaluate("[...document.querySelectorAll('.pot')].map((pot) => [pot.getAttribute('aria-label'), pot.disabled])");
      expect(await pots()).toEqual([["Terracotta, In use", true], ["Sea blue, Use", false], ["Golden, 30 Coins", true]]);
      await click(".pot:nth-child(2)");
      expect((await data()).pot).toBe("ocean");
      await click(".pot:nth-child(3)");
      expect((await data()).inventory).toEqual(["clay", "ocean"]);
      await evaluate("window.harness.change({ inventory: ['clay'], pot: 'clay' })");
      await commit();
      expect(await text(".coins")).toBe("30");
      await click(".pot:nth-child(3)");
      expect(await data()).toMatchObject({ inventory: ["clay", "gold"], pot: "gold" });
      expect(await text(".coins")).toBe("0");
    });

    it("renames the plant in place", async () => {
      await load(sample);
      const rename = async (name: string, key?: string) => { await click(".says button"); await until("document.activeElement.matches('.says input')"); await press("Backspace"); if (name) await type(name); if (key) await press(key); };
      await rename("  Olga ", "Enter");
      expect([(await data()).companion, await text(".says b")]).toEqual(["Olga", "Olga"]);
      await until("document.activeElement.matches('.says button')");
      await rename("Nobody", "Escape");
      await rename("", "Enter");
      expect((await data()).companion).toBe("Olga");
      await rename("Zeytoun");
      await click(".lv");
      expect((await data()).companion).toBe("Zeytoun");
      await rename("A name that is much longer than thirty letters", "Enter");
      expect((await data()).companion).toBe("A name that is much longer tha");
    });

    it("lets the plant follow the timer and stay quiet on Minimal", async () => {
      for (const [state, says] of [["gardenSample", "I’m focusing with you."], ["break", "Time to stretch together."], ["paused", "Take the time you need."], ["star", "Look how we’ve grown!"], ["quiet", "Let’s grow together."]]) {
        await load(`screen=garden&state=${state}`);
        expect(await text(".says .sub")).toBe(says);
      }
      expect(await count(".pot")).toBe(3);
    });

    it("gives way to Settings without rewards", async () => {
      await load("screen=garden&state=rewardless");
      expect([await count(".garden"), await text("#page-title"), await evaluate("[...document.querySelectorAll('.nav')].some((item) => item.textContent === 'Garden')")]).toEqual([0, "Settings", false]);
    });

    it("keeps its title over the sky in Arabic and in a small window", async () => {
      await send("Emulation.setDeviceMetricsOverride", { width: 960, height: 620, deviceScaleFactor: 1, mobile: false });
      try {
        await load(`${sample}&lang=ar`);
        expect(await text(".lv")).toBe("مستوى ٥بستان زيتون٢٤٠ من ٥٠٠ XP لمستوى ٦");
        await evaluate("document.querySelector('.garden').scrollTo(0, 400)");
        await until("document.querySelector('.main').dataset.scrolled");
        expect(await evaluate("document.querySelector('.garden .bar').getBoundingClientRect().top")).toBe(0);
        expect(await evaluate("[...document.querySelectorAll('.md, .dare, .pots')].every((item) => item.scrollWidth <= item.clientWidth + 1)")).toBe(true);
      } finally {
        await send("Emulation.setDeviceMetricsOverride", { width: 1180, height: 760, deviceScaleFactor: 1, mobile: false });
      }
    });
  });

  describe("Settings", () => {
    const calls = () => evaluate<unknown[][]>("window.harness.calls");
    const last = async (kind: string) => (await calls()).filter(([name]) => name === kind).at(-1)?.slice(1);
    const tab = (name: string) => click(`[data-tab=${name}]`);
    const go = async (name = "general", state = "") => {
      await load(`screen=settings&state=${state}`);
      if (name !== "general") await tab(name);
      await commit();
    };
    // Each row by the words it starts with.
    const at = (label: string) => evaluate<number>(`[...document.querySelectorAll(".form .fr")].findIndex((row) => row.textContent.trim().startsWith(${JSON.stringify(label)}))`);
    const mark = async (label: string, selector: string) => {
      const index = await at(label);
      await evaluate(`(() => { document.querySelectorAll("[data-aim]").forEach((item) => delete item.dataset.aim); const row = document.querySelectorAll(".form .fr")[${index}]; row.scrollIntoView({ block: "center" }); row.querySelector(${JSON.stringify(selector)}).dataset.aim = "1"; })()`);
      return "[data-aim]";
    };
    const row = async (label: string) => evaluate<string>(`document.querySelectorAll(".form .fr")[${await at(label)}].innerText.replaceAll("\\n", " ")`);
    const flip = async (label: string) => { await click(await mark(label, "[role=switch]")); await commit(); };
    const on = async (label: string) => evaluate<string>(`document.querySelectorAll(".form .fr")[${await at(label)}].querySelector("[role=switch]").getAttribute("aria-checked")`);
    const set = async (label: string, option: string) => {
      await click(await mark(label, ".pick"));
      await until("document.querySelector('.pop [role=option]')");
      await evaluate(`[...document.querySelectorAll(".pop [role=option]")].find((item) => item.textContent.startsWith(${JSON.stringify(option)})).click()`);
      await commit();
    };
    const attach = (contents: string) => evaluate(`(() => {
      const files = new DataTransfer();
      files.items.add(new File([${JSON.stringify(contents)}], "backup.json", { type: "application/json" }));
      const input = document.querySelector(".form input[type=file]");
      input.files = files.files;
      input.dispatchEvent(new Event("change", { bubbles: true }));
    })()`);

    it("moves between its six tabs by keyboard, in both directions of writing", async () => {
      for (const [lang, ahead, back] of [["en", "ArrowRight", "ArrowLeft"], ["ar", "ArrowLeft", "ArrowRight"]]) {
        await load(`screen=settings&lang=${lang}`);
        await evaluate("document.querySelector('[role=tab]').focus()");
        await press(ahead!, ahead!);
        expect(await evaluate("[document.activeElement.dataset.tab, document.querySelector('[role=tab][aria-selected=true]').dataset.tab, document.querySelectorAll('[role=tab][tabindex=\"0\"]').length]")).toEqual(["appearance", "appearance", 1]);
        await press(back!, "End");
        expect(await evaluate("document.activeElement.dataset.tab")).toBe("account");
        await press(ahead!);
        expect(await evaluate("document.activeElement.dataset.tab")).toBe("general");
      }
    });

    it("applies the general choices at once", async () => {
      await go();
      await set("Open OlivePace to", "Focus");
      await set("Rewards", "Off");
      expect(await data()).toMatchObject({ home: "focus", rewards: "off" });
      expect(await evaluate("[...document.querySelectorAll('.nav')].some((item) => item.textContent === 'Garden')")).toBe(false);
      await set("Rewards", "Minimal");
      await set("Language", "العربية");
      expect((await data()).language).toBe("ar-EG");
      expect([await text("#page-title"), await evaluate("document.documentElement.dir")]).toEqual(["الإعدادات", "rtl"]);
    });

    it("takes a typed target on Return or when leaving, and puts back what makes no sense", async () => {
      await go();
      const field = await mark("Daily focus target", "input");
      const write = async (value: string, key?: string) => { await click(field); await until("document.activeElement.matches('.edit input') && getSelection().toString()"); await type(value); if (key) await press(key); else await click("#page-title"); await commit(); };
      await write("120", "Enter");
      expect([(await data()).daily, await evaluate("document.querySelector('.edit input').value")]).toEqual([120, "120 min"]);
      await click("#page-title");
      await write("1h 30");
      expect((await data()).daily).toBe(90);
      await write("٤٥");
      expect((await data()).daily).toBe(45);
      await write("0");
      expect((await data()).daily).toBe(0);
      await write("1440");
      expect((await data()).daily).toBe(1440);
      for (const wrong of ["1441", "a lot", "-5"]) {
        await write(wrong);
        expect([(await data()).daily, await evaluate("document.querySelector('.edit input').value"), await text(".form [role=alert]")])
          .toEqual([1440, "1440 min", "Type a length from 0 to 1440 minutes."]);
      }
      await write("30", "Escape");
      expect([(await data()).daily, await count(".form [role=alert]")]).toEqual([1440, 0]);
    });

    it("warns when a value changed on another device while it is being typed", async () => {
      await go();
      await click(await mark("Daily focus target", "input"));
      await type("50");
      await evaluate("window.harness.change({ daily: 200 })");
      await commit();
      expect(await text(".form [role=alert]")).toContain("This form changed on another device.");
      await press("Enter");
      expect((await data()).daily).toBe(200);
      await click(".form [role=alert] button");
      await commit();
      expect([await count(".form [role=alert]"), await evaluate("document.querySelector('.edit input').value")]).toEqual([0, "200 min"]);
    });

    it("keeps Panel style on this Mac and disables the choice when the item is hidden", async () => {
      await go();
      const record = await data();
      expect(await row("Panel style")).toContain("My day");
      for (const [label, panel] of [["Scenery", "scenery"], ["Dial", "dial"], ["Mini", "mini"], ["Calm", "calm"], ["My day", "day"]]) {
        await set("Panel style", label!);
        expect((await last("mac"))![0]).toMatchObject({ panel });
        expect(await row("Panel style")).toContain(label);
      }
      expect(await data()).toEqual(record);
      await flip("Show the timer");
      expect(await evaluate("document.querySelector('[aria-label=\"Panel style\"]').matches(':disabled')")).toBe(true);
    });

    it("keeps the Mac’s own switches with the native side", async () => {
      await go();
      expect([await on("Show the timer"), await on("Show the time while"), await on("Save memory"), await on("Launch")]).toEqual(["true", "true", "true", "false"]);
      await flip("Save memory");
      expect(await last("mac")).toEqual([{ panel: "day", saveMemory: false, menuTime: true, item: true, add: "" }]);
      await flip("Show the timer");
      expect(await last("mac")).toEqual([{ panel: "day", saveMemory: false, menuTime: true, item: false, add: "" }]);
      expect(await evaluate("document.querySelector('[role=switch][aria-label=\"Show the time while a session runs\"]').disabled")).toBe(true);
      await flip("Launch at login");
      expect((await last("configure"))![0]).toMatchObject({ startup: true, toggle: "Control+Alt+Command+P" });
      expect(await on("Launch")).toBe("true");
      await flip("Launch at login");
      expect([(await last("configure"))![0], await on("Launch")]).toMatchObject([{ startup: false }, "false"]);
      expect(await row("Version")).toMatch(/^Version \d+\.\d+\.\d+$/);
      await evaluate("window.harness.taken = 'Control+Alt+Command+P'");
      await flip("Launch at login");
      expect([await on("Launch"), await text(".form [role=alert]")]).toEqual(["false", "Shortcut in use or OS setting unavailable."]);
    });

    it("changes the profile for the next session and leaves the running one alone", async () => {
      await go("focus");
      const running = (await data()).clock!.settings;
      await set("Mode", "Flowtime");
      expect(await toast()).toBe("Applies from your next session");
      await set("Short break", "15 min");
      await set("Rounds before", "6");
      await flip("Start breaks");
      await flip("Restart focus");
      await click(await mark("Timer style", "button:nth-child(4)"));
      await click(await mark("Background", "button"));
      await until("document.querySelector('#picker:not([hidden])')");
      await click("#picker [data-id=evening]");
      await until("!document.querySelector('#picker')");
      await evaluate(`(() => { const input = document.querySelector(".form input[type=color]"); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, "#9d3b68"); input.dispatchEvent(new Event("input", { bubbles: true })); })()`);
      await commit();
      const saved = await data();
      expect(saved.profile).toMatchObject({ id: "default", mode: "flowtime", short: 15, rounds: 6, autoBreak: true, autoFocus: true, style: "bar", background: "evening", accent: "#9d3b68" });
      expect(saved.defaults).toEqual(saved.profile);
      expect(saved.clock!.settings).toEqual(running);
      await evaluate("[...document.querySelectorAll('.form .btn')].find((item) => item.textContent === 'Use theme color').click()");
      await commit();
      expect((await data()).profile.accent).toBe("");
    });

    it("creates, names and chooses profiles, and keeps an activity", async () => {
      await go("focus", "idle");
      await click(await mark("Current profile", ".pick"));
      await until("document.activeElement.matches('.pop input')");
      await type("Deep work");
      await press("Enter");
      await commit();
      const made = (await data()).profile;
      expect([made.title, (await data()).profiles.map((item) => item.id), await count(".toast")]).toEqual(["Deep work", [made.id], 0]);
      await click(await mark("Activity", "input"));
      await type("  Research ");
      await press("Enter");
      await commit();
      expect((await data()).profile.activity).toBe("Research");
      await click(await mark("Profile name", "input"));
      await until("getSelection().toString() === 'Deep work'");
      await press("Backspace", "Enter");
      await commit();
      expect([(await data()).profile.title, await text(".form [role=alert]")]).toEqual(["Deep work", "A profile needs a name."]);
      await until("document.activeElement.matches('.edit input')");
      await evaluate("document.activeElement.select()");
      await type("Studio");
      await press("Enter");
      await commit();
      expect((await data()).profiles.map((item) => [item.title, item.activity])).toEqual([["Studio", "Research"]]);
      await set("Current profile", "Default");
      expect((await data()).profile).toMatchObject({ id: "default", activity: "" });
      expect((await data()).profiles).toHaveLength(1);
    });

    it("changes the theme and the colour of the whole app", async () => {
      await go("appearance");
      await click(".th .dark");
      await click(".sws button:nth-child(3)");
      await commit();
      expect(await data()).toMatchObject({ theme: "dark", palette: "ocean" });
      expect(await evaluate("[document.documentElement.dataset.theme, document.documentElement.dataset.palette, document.querySelectorAll('.sws [aria-pressed=true]').length]")).toEqual(["dark", "ocean", 1]);
      await click(".th .system");
      await commit();
      expect((await data()).theme).toBe("system");
    });

    it("arranges Today for the Mac and the phone apart", async () => {
      await go("appearance");
      const order = async (size: "desktop" | "phone") => (await data()).layouts?.[size]?.map((item) => item.id);
      await evaluate("document.querySelector('[data-widget=tasks] .grip').focus()");
      await press("ArrowUp");
      await commit();
      expect(await order("desktop")).toEqual(["timer", "tasks", "daily", "habits", "goals"]);
      await until("document.activeElement.matches('[data-widget=tasks] .grip')");
      expect(await text(".form [role=status]")).toBe("Tasks, 2 of 5");
      expect(await drag("[data-widget=habits] .grip", "[data-widget=timer]", async () => { await until("document.querySelector('[data-widget=timer]').dataset.mark === 'above'"); })).toBe(true);
      await commit();
      expect(await order("desktop")).toEqual(["habits", "timer", "tasks", "daily", "goals"]);
      await set("Timer", "Wide");
      await flip("Goals");
      expect((await data()).layouts!.desktop!.find((item) => item.id === "timer")!.large).toBe(true);
      for (const name of ["Goals", "Tasks", "Timer", "Daily focus"]) await flip(name);
      expect(await evaluate("document.querySelector('[data-widget=habits] [role=switch]').disabled")).toBe(true);
      await click(".form h3 .seg button:nth-child(2)");
      await commit();
      expect([await order("phone"), await on("Goals")]).toEqual([undefined, "false"]);
      await set("Habits", "Compact");
      expect((await data()).layouts!.phone!.find((item) => item.id === "habits")!.large).toBe(true);
      expect((await data()).layouts!.desktop!.find((item) => item.id === "habits")!.large).toBe(false);
      await click(".form h3 .text-action");
      await commit();
      expect([(await data()).layouts!.phone, (await data()).layouts!.desktop?.length, await count(".form h3 .text-action")]).toEqual([undefined, 5, 0]);
    });

    it("sets the sounds, the volume and what plays while focusing", async () => {
      await go("sounds", "settingsSample");
      await set("Focus ends", "Crystal");
      await flip("Ticking");
      await set("Ambient sound", "Soft noise");
      await evaluate("document.querySelector('.range').focus()");
      await press("ArrowRight");
      await commit();
      const saved = await data();
      expect(saved.audio).toEqual({ focus: "crystal", short: "chime", long: "crystal", ticking: true, muted: false, volume: 61 });
      expect([saved.profile.sound, saved.clock!.settings!.sound]).toEqual(["rain", "off"]);
      await set("Short break ends", "Silent");
      expect(await evaluate("[...document.querySelectorAll('.form .ib')].map((item) => item.disabled)")).toEqual([false, true, false]);
      await flip("Mute all");
      expect(await evaluate("[...document.querySelectorAll('.form .ib')].every((item) => item.disabled)")).toBe(true);
    });

    it("chooses the one device that alerts and asks before notifying", async () => {
      await go("sounds", "settingsSample");
      const mine = (await data()).alertDevice;
      await flip("Play alerts");
      expect(await data()).toMatchObject({ notifications: false });
      expect((await data()).alertDevice).toBeUndefined();
      await evaluate("window.harness.permission = false");
      await flip("Show notifications");
      expect([(await data()).notifications, await text(".form [role=alert]")]).toEqual([false, "Notifications are unavailable. Your timer still works."]);
      await evaluate("window.harness.permission = true");
      await flip("Show notifications");
      expect(await data()).toMatchObject({ notifications: true, alertDevice: mine });
      await evaluate("window.harness.change({ alertDevice: '88888888-8888-4888-8888-888888888888' })");
      await commit();
      expect([await on("Play alerts"), await row("Play alerts")]).toEqual(["false", "Play alerts on this Mac Another device is selected. A change applies from the next phase."]);
      await flip("Play alerts");
      expect((await data()).alertDevice).toBe(mine);
    });

    const chord = (code: string, modifiers: number) => send("Input.dispatchKeyEvent", { type: "keyDown", key: code.slice(-1).toLowerCase(), code, modifiers, windowsVirtualKeyCode: code.charCodeAt(code.length - 1) });
    it("keeps the shortcuts quiet while a new one is recorded", async () => {
      await go("shortcuts");
      const order = () => evaluate<string[]>("window.harness.calls.filter(([name]) => ['record', 'configure', 'mac'].includes(name)).map(([name, value]) => name === 'record' ? `${name} ${value}` : name)");
      const record = async (label: string) => {
        await evaluate("window.harness.calls = []");
        await click(await mark(label, ".keys"));
        await until("document.activeElement.matches('.recording')");
        expect(await order()).toEqual(["record true"]);
      };
      const done = () => until("!document.querySelector('.recording')");
      // Given up with Escape, by clicking elsewhere, and by leaving the page.
      await record("Open Focus");
      await press("Escape");
      await done();
      expect(await order()).toEqual(["record true", "record false"]);
      await record("Open Focus");
      await click(".bar h1");
      await done();
      expect(await order()).toEqual(["record true", "record false"]);
      await record("Open Focus");
      await evaluate("location.hash = 'today'");
      await until("!document.querySelector('.recording')");
      expect(await order()).toEqual(["record true", "record false"]);
      // The old ones are back before the new one is tried, so nothing is lost when it is taken.
      await go("shortcuts");
      for (const [label, kind] of [["Open Focus", "configure"], ["Add from anywhere", "mac"]] as const) {
        await record(label);
        await chord("KeyJ", kind === "mac" ? 1 | 8 : 1 | 2);
        await done();
        await until("window.harness.calls.length === 3");
        expect(await order()).toEqual(["record true", "record false", kind]);
      }
    });

    it("records shortcuts and keeps the old one when the new one is taken", async () => {
      await go("shortcuts");
      expect(await row("Start, pause")).toBe("Start, pause or resume ⌃⌥⌘P");
      const record = async (label: string) => { await click(await mark(label, ".keys")); await until("document.activeElement.matches('.recording')"); };
      await record("Open Focus");
      expect(await sheet()).toBe(true);
      await chord("KeyF", 4);
      await chord("KeyF", 0);
      expect(await count(".recording")).toBe(1);
      await chord("KeyF", 1 | 2);
      await until("!document.querySelector('.recording')");
      await commit();
      expect([await row("Open Focus"), (await last("configure"))![0], await sheet()]).toMatchObject(["Open Focus ⌃⌥F", { focus: "Control+Alt+F" }, false]);
      await until("document.activeElement.matches('.keys')");
      await evaluate("window.harness.taken = 'Shift+Command+K'");
      for (const label of ["Open Focus", "Add from anywhere"]) {
        const before = await row(label);
        await record(label);
        await chord("KeyK", 4 | 8);
        await until("document.querySelector('.form [role=alert]')");
        expect([await text(".form [role=alert]"), (await row(label)).replace("That shortcut is taken, so nothing changed. ", "")]).toEqual(["That shortcut is taken, so nothing changed.", before]);
      }
      await record("Add from anywhere");
      await chord("Digit1", 1 | 8);
      await commit();
      expect([await row("Add from anywhere"), await last("mac")]).toEqual(["Add from anywhere ⌥⇧1", [{ panel: "day", saveMemory: true, menuTime: true, item: true, add: "Alt+Shift+1" }]]);
      // Used by another of our own shortcuts.
      await record("Show floating");
      await chord("KeyF", 1 | 2);
      await until("document.querySelector('.form [role=alert]')");
      expect(await row("Show floating")).toContain("Click to record");
      await record("Open Focus");
      await press("Escape");
      await commit();
      expect(await row("Open Focus")).toBe("Open Focus ⌃⌥F");
      await record("Open Focus");
      await press("Backspace");
      await commit();
      expect([await row("Open Focus"), (await last("configure"))![0]]).toMatchObject(["Open Focus Click to record", { focus: "" }]);
      await evaluate("localStorage.clear()");
    });

    it("exports through the Mac’s save panel", async () => {
      await go("account");
      const saves = [["CSV", "olivepace-2026-12-31.csv", "\ufeffsession,mode,"], ["JSON", "olivepace-2026-12-31.json", '{"version":2,']];
      for (const [name, file, start] of saves) {
        await evaluate(`[...document.querySelectorAll(".form .btn")].find((item) => item.textContent === "Export ${name}").click()`);
        await until("document.querySelector('.toast')?.textContent === 'Saved'");
        const [as, contents] = (await last("save")) as string[];
        expect([as, contents!.startsWith(start!)]).toEqual([file, true]);
      }
      await go("account");
      for (const [answer, says] of [["no", undefined], ["fail", "Couldn’t save the file. Try another folder."]]) {
        await evaluate(`window.harness.saves = "${answer}"`);
        await evaluate("[...document.querySelectorAll('.form .btn')].find((item) => item.textContent === 'Export JSON').click()");
        await commit();
        expect(await toast()).toBe(says);
      }
    });

    it("restores a backup only after it was reviewed", async () => {
      await go("account");
      expect([await row("Restore"), await evaluate("[...document.querySelectorAll('.form .btn')].find((item) => item.textContent === 'Choose file…').disabled")]).toEqual(["Restore from a backup Finish the timer before restoring. Choose file…", true]);
      await go("account", "idle");
      await evaluate("[...document.querySelectorAll('.form .btn')].find((item) => item.textContent === 'Export JSON').click()");
      await commit();
      const backup = JSON.parse((await last("save"))![1] as string) as { data: Data };
      backup.data.companion = "Olga";
      const contents = JSON.stringify(backup);
      const before = await data();
      await attach("not a backup");
      await until("document.querySelector('.form [role=alert]')");
      expect([await text(".form [role=alert]"), await count("dialog")]).toEqual(["Check the backup format, links and file size (20 MB maximum).", 0]);
      await attach(contents);
      await until("document.querySelector('dialog')");
      expect(await text("dialog p")).toMatch(/^5 tasks · 6 habits · \d+ goals · \d+ sessions · 4 categories$/);
      await press("Escape");
      await until("!document.querySelector('dialog')");
      expect(await data()).toEqual(before);
      await attach(contents);
      await until("document.querySelector('dialog')");
      await click("dialog .ft .btn:first-child");
      await commit();
      expect((await last("save"))![0]).toBe("olivepace-2026-12-31-before-restore.json");
      // Something from another device makes the review out of date.
      await evaluate("window.harness.change({ daily: 77 })");
      await commit();
      expect(await evaluate("document.querySelector('dialog .danger').disabled")).toBe(true);
      expect(await text("dialog [role=alert]")).toContain("Your workspace has changed.");
      await click("dialog .danger");
      expect((await data()).companion).toBe(before.companion);
      await press("Escape");
      await until("!document.querySelector('dialog')");
      await attach(contents);
      await until("document.querySelector('dialog')");
      await click("dialog .danger");
      await until("!document.querySelector('dialog')");
      expect([(await data()).companion, (await data()).daily, await toast()]).toEqual(["Olga", before.daily, "Backup restored"]);
    });

    it("passes leaving and deleting on to their confirmations", async () => {
      await go("account");
      expect(await row("name@")).toBe("name@example.com Synced just now Sign out");
      await click(await mark("name@", ".btn"));
      await click(await mark("Delete account", ".btn"));
      expect((await calls()).filter(([kind]) => kind === "exit")).toEqual([["exit", "signout"], ["exit", "delete"]]);
    });
  });

  // Against the stand-ins of design/fake-client.ts and design/fake-sync.ts. Nothing here reaches a server.
  describe("Sleeping", () => {
    const quiet = { hidden: true, companion: false, saveMemory: true };
    const may = (facts = {}) => evaluate<string | null>(`window.harness.sleep(${JSON.stringify({ ...quiet, ...facts })})`);
    const kept = () => evaluate<{ tasks: { title: string }[] } | null>("window.harness.idle");
    // The report and the answer have to agree.
    const asleep = async (page: string | null) => {
      await commit();
      expect([!!await kept(), await may()]).toEqual([!!page, page]);
    };

    it("leaves behind what the panel needs, and nothing more", async () => {
      await load("screen=plan&state=idle");
      await asleep("plan");
      expect(await kept()).toEqual({
        scene: "morning",
        day: {
          date: "2026-12-31", total: 4, done: 1, more: 0,
          tasks: [
            { id: "intro", title: "Write the project introduction", color: "#38866f", detail: "25 min", done: false },
            { id: "images", title: "Choose images for the case study", color: "#5476c4", detail: "15:00", done: false },
            { id: "notes", title: "Review this week’s notes", color: "#b77b33", detail: "18:00", done: false },
          ],
          habits: [
            { id: "practice", title: "Work on my portfolio", icon: 0, done: false, linked: false },
            { id: "read", title: "Read 10 pages", icon: 1, done: true, linked: false },
            { id: "walk", title: "Take a walk", icon: 2, done: false, linked: false },
          ],
          next: { title: "Project introduction", from: Date.parse("2026-12-31T10:00:00+02:00"), to: Date.parse("2026-12-31T10:55:00+02:00") },
        },
        locale: "en", theme: "light", palette: "classic", selected: "intro", mode: "pomodoro", minutes: 25,
        tasks: [{ id: "intro", title: "Write the project introduction" }, { id: "images", title: "Choose images for the case study" }, { id: "notes", title: "Review this week’s notes" }],
      });
      expect(await evaluate("window.harness.calls.filter(([name]) => name === 'ready').length")).toBe(1);
      for (const facts of [{ hidden: false }, { companion: true }, { saveMemory: false }]) expect(await may(facts)).toBeNull();
    });

    it("stays for a session, a pause and a break", async () => {
      for (const state of ["", "paused", "finished", "break", "breakover", "stopwatch", "overtime"]) {
        await load(`screen=today&state=${state}`);
        await asleep(null);
      }
    });

    it("stays while a sheet or the add panel is open, and for the text it leaves behind", async () => {
      await load("screen=plan&state=idle");
      await click(`${row("images")} .t`);
      await until("document.querySelector('.sheet')");
      await asleep(null);
      await press("Escape");
      await until("!document.querySelector('.sheet')");
      await asleep("plan");
      await menu("new");
      await ready();
      await asleep(null);
      await type("Call the printer");
      await press("Escape");
      await until("!document.querySelector('.adder')");
      await asleep(null);
      // It comes back, is cleared, and then there is nothing left to keep.
      await menu("new");
      await ready();
      expect(await typed()).toBe("Call the printer");
      await evaluate("document.querySelector('.adder .in input').select()");
      await press("Backspace", "Escape");
      await until("!document.querySelector('.adder')");
      await asleep("plan");
    });

    it("stays for text typed into any page", async () => {
      const fields = [
        ["today", ".li.add input", ""], ["plan", ".li.add input", ""],
        ["focus", ".qa input", ""], ["insights", ".answers textarea", ""], ["garden", "button[title=Rename]", ".garden input"], ["settings", ".edit input", ""],
      ] as const;
      for (const [page, field, then] of fields) {
        await load(`screen=${page}&state=idle`);
        await asleep(page);
        await click(field);
        if (then) await until(`document.querySelector(${JSON.stringify(then)})`);
        await type("7");
        await commit();
        expect([page, await kept(), await may()]).toEqual([page, null, null]);
      }
    });

    it("stays while tasks are picked", async () => {
      await load("screen=plan&state=idle");
      await pick("select");
      await click(".bar [aria-label=More]");
      await until("document.querySelector('[data-picking]')");
      await asleep("plan");
      await click(`${row("images")} .bx`);
      await asleep(null);
    });

    it("stays unless everything is synced", async () => {
      const at = async (state: string) => {
        await send("Page.navigate", { url: "about:blank" });
        await send("Page.navigate", { url: `${pathToFileURL(join(out, "index.html")).href}#screen=today&account=&state=${state}` });
        await until("document.documentElement.dataset.ready");
      };
      await at("idle");
      await asleep("today");
      // Sent while it was being asked, before the screen heard of it.
      await evaluate("void (window.harness.unsent = true)");
      expect(await may()).toBeNull();
      await evaluate("void (window.harness.unsent = false)");
      await evaluate("window.harness.sync({ status: 'syncing', pending: true })");
      await asleep(null);
      await evaluate("window.harness.sync({ status: 'synced', pending: false })");
      await asleep("today");
      for (const state of ["idle,syncing", "idle,offline", "idle,migration", "idle,error", "idle,storage", "idle,invalid", "idle,rejected", "idle,waiting", "expired", "loading,blank", "pastClash"]) {
        await at(state);
        await commit();
        expect([state, await kept(), await may()]).toEqual([state, null, null]);
      }
    });
  });

  describe("Waking the Mac", () => {
    // While a Mac sleeps its clock goes on, but no timer of the page does.
    const run = () => evaluate("{ const from = Date.now(); const begun = performance.now(); window.skipped = 0; Date.now = () => from + performance.now() - begun + window.skipped; }");
    const sleep = (ms: number) => evaluate(`void (window.skipped += ${ms})`);
    const second = () => new Promise((done) => setTimeout(done, 1000));
    const minute = 60_000;

    it("shows the right time within a second and still sounds the end", async () => {
      await load("screen=focus&state=evening");
      await run();
      const device = "99999999-9999-4999-8999-999999999999";
      await evaluate(`{ const { clock } = window.harness.data(); window.harness.change({ notifications: true, alertDevice: "${device}", clock: { ...clock, id: crypto.randomUUID(), alertDevice: "${device}" } }); }`);
      await commit();
      await sleep(10 * minute);
      await second();
      expect(await text("[role=timer]")).toMatch(/^11:(30|29|28)$/);
      // Two seconds are left on waking. The timer set before the sleep knew nothing of that.
      await sleep(11 * minute + 27_000);
      await until("window.harness.calls.some(([name]) => name === 'notify')");
      expect(await evaluate("window.harness.calls.filter(([name]) => name === 'notify')")).toEqual([["notify", "Focus time is up."]]);
      await until("document.querySelector('[role=timer]').textContent === '00:00'");
    });

    it("moves on to the new day within a second", async () => {
      await load("screen=today&state=idle");
      await run();
      expect(await text(".bar h1 + span")).toBe("Thursday, 31 December");
      await sleep(24 * 60 * minute);
      await second();
      expect(await text(".bar h1 + span")).toBe("Friday, 1 January");
    });
  });

  describe("Sign-in and sync", () => {
    const calls = (kind?: string) => evaluate<unknown[][]>("window.harness.calls").then((all) => all.filter(([name]) => !kind || name === kind));
    // What the client was asked, kept while the page moves on after a sign-in.
    const asked = () => evaluate<unknown[][]>("JSON.parse(localStorage.getItem('asked') ?? '[]')");
    const at = async (query: string, found: string) => {
      await send("Page.navigate", { url: "about:blank" });
      await send("Page.navigate", { url: `${pathToFileURL(join(out, "index.html")).href}#${query}` });
      await until(`document.documentElement.dataset.ready && document.querySelector(${JSON.stringify(found)})`);
    };
    const clean = async (query: string, found: string) => {
      await at(query, found);
      await evaluate("localStorage.clear()");
      await at(query, found);
    };
    const answer = (value: string) => evaluate(`void (window.harness.answer = ${JSON.stringify(value)})`);
    const tap = async (words: string, within = "body") => {
      await evaluate(`(() => {
        document.querySelectorAll("[data-aim]").forEach((item) => delete item.dataset.aim);
        const button = [...document.querySelector(${JSON.stringify(within)}).querySelectorAll("button")].find((item) => (item.ariaLabel ?? item.textContent).trim().startsWith(${JSON.stringify(words)}));
        button.scrollIntoView({ block: "center" });
        button.dataset.aim = "1";
      })()`);
      await click("[data-aim]");
      await commit();
    };
    const alert = () => text("[role=alert]");

    describe("signing in", () => {
      const go = (query = "screen=signin&state=") => clean(query, ".entry");
      const code = async () => {
        await click(".entry .field input");
        await type(" me@example.com ");
        await press("Enter");
        await until("document.querySelector('.code input') === document.activeElement");
      };

      it("mails a code, takes six digits of either script and signs in", async () => {
        await go();
        expect(await focused(".entry .field input")).toBe(false);
        await tap("Email me a code");
        expect(await asked()).toEqual([]);
        await code();
        expect([await text("h1"), await text(".to")]).toEqual(["Check your email", "me@example.com"]);
        expect(await evaluate("document.querySelector('.btn.p').disabled")).toBe(true);
        await type("12٣٤ x5678");
        expect(await evaluate("document.querySelector('.code input').value")).toBe("123456");
        await press("Enter");
        await until("!document.querySelector('.entry')");
        await at("screen=signin&state=", ".entry");
        expect(await asked()).toEqual([["otp", "me@example.com"], ["verify", { type: "email", email: "me@example.com", token: "123456" }]]);
      });

      it("explains a wrong code and lets the address be changed, without a second mail too soon", async () => {
        await go();
        await code();
        expect(await evaluate("[...document.querySelectorAll('.again button')].map((item) => item.disabled)")).toEqual([false, true]);
        expect(await text(".again button:last-child")).toMatch(/^Resend \(\d\d\)$/);
        await answer("wrong");
        await type("000000");
        await press("Enter");
        await until("document.querySelector('[role=alert]')");
        expect([await alert(), await count(".code input")]).toEqual(["That code is incorrect or expired. Try again or request another.", 1]);
        await tap("Change email");
        expect([await text("h1"), await alert(), await evaluate("document.querySelector('.field input').value")]).toEqual(["Welcome to OlivePace", undefined, "me@example.com"]);
        expect(await evaluate("document.querySelector('.btn.p').disabled")).toBe(true);
      });

      it.each([
        ["failed", "We couldn’t send the code. Check your email address and retry.", false],
        ["limit", "Please wait before requesting another code.", true],
        ["unplugged", "Check your connection and try again.", false],
      ])("stays on the address when the mail is %s", async (kind, says, blocked) => {
        await go();
        await answer(kind);
        await click(".entry .field input");
        await type("me@example.com");
        await press("Enter");
        await until("document.querySelector('[role=alert]')");
        expect([await alert(), await count(".code"), await evaluate("document.querySelector('.btn.p').disabled")]).toEqual([says, 0, blocked]);
      });

      it("locks the form while it sends", async () => {
        await go();
        await answer("sending");
        await click(".entry .field input");
        await type("me@example.com");
        await press("Enter");
        await until("document.querySelector('fieldset').disabled");
        expect(await text(".btn.p")).toBe("Sending…");
      });

      it("continues with Google in the browser, and says so when that was cancelled", async () => {
        await go();
        await answer("cancelled");
        await tap("Continue with Google");
        await until("document.querySelector('[role=alert]')");
        expect(await alert()).toBe("Google sign-in didn’t complete. Try again.");
        await answer("");
        await evaluate("localStorage.clear()");
        await tap("Continue with Google");
        await until("!document.querySelector('.entry')");
        await at("screen=signin&state=", ".entry");
        expect(await asked()).toEqual([["google"], ["exchange", "code-from-google"]]);
      });

      describe("with a password", () => {
        const password = async (...then: string[]) => {
          await go();
          await tap("Use a password");
          for (const words of then) await tap(words);
        };
        const fill = async (secret = "olive-tree-9") => {
          await click(".entry [type=email]");
          await type(" me@example.com ");
          await click(".entry [autocomplete$=password]");
          await type(secret);
        };

        it("signs in, and keeps the password out of sight until asked", async () => {
          await password();
          expect([await text("h1"), await focused(".entry [type=email]"), await text(".btn.p")]).toEqual(["Sign in", true, "Sign in"]);
          await fill();
          const kind = () => evaluate("document.querySelector('.entry [autocomplete=current-password]').type");
          expect(await kind()).toBe("password");
          await tap("Show password");
          expect(await kind()).toBe("text");
          await tap("Hide password");
          expect([await kind(), await asked()]).toEqual(["password", []]);
          await tap("Sign in", ".entry form");
          await until("!document.querySelector('.entry')");
          await at("screen=signin&state=", ".entry");
          expect(await asked()).toEqual([["password", "me@example.com", "olive-tree-9"]]);
        });

        it("creates an account and signs in at once when the server asks for no confirmation", async () => {
          await password("New here?");
          expect([await text("h1"), await count("[autocomplete=new-password][minlength='8']")]).toEqual(["Create your account", 1]);
          await answer("trusting");
          await fill();
          await press("Enter");
          await until("!document.querySelector('.entry')");
          await at("screen=signin&state=", ".entry");
          expect(await asked()).toEqual([["register", "me@example.com", "olive-tree-9"]]);
        });

        it("refuses a short new password before asking the server", async () => {
          await password("New here?");
          await fill("olive");
          await press("Enter");
          await commit();
          expect([await asked(), await text("h1")]).toEqual([[], "Create your account"]);
        });

        it("confirms a new account with the code from the mail", async () => {
          await password("New here?");
          await fill();
          await press("Enter");
          await until("document.querySelector('.code input') === document.activeElement");
          expect([await text("h1"), await text(".to")]).toEqual(["Check your email", "me@example.com"]);
          expect(await evaluate("[...document.querySelectorAll('.again button')].map((item) => item.disabled)")).toEqual([false, true]);
          await answer("wrong");
          await type("000000");
          await press("Enter");
          await until("document.querySelector('[role=alert]')");
          expect(await alert()).toBe("That code is incorrect or expired. Try again or request another.");
          await answer("");
          await click(".code input");
          for (let digit = 0; digit < 6; digit++) await press("Backspace");
          await type("12٣٤56");
          await press("Enter");
          await until("!document.querySelector('.entry')");
          await at("screen=signin&state=", ".entry");
          expect((await asked()).at(-1)).toEqual(["verify", { type: "email", email: "me@example.com", token: "123456" }]);
        });

        it("goes on after the link in the mail was opened, and says so when it was not", async () => {
          await password("New here?");
          await fill();
          await press("Enter");
          await until("document.querySelector('.code')");
          await answer("unconfirmed");
          await tap("I opened the link");
          await until("document.querySelector('[role=alert]')");
          expect([await alert(), await count(".code")]).toEqual(["Your email isn’t confirmed yet. Open the link or type the code first.", 1]);
          await answer("");
          await tap("I opened the link");
          await until("!document.querySelector('.entry')");
          await at("screen=signin&state=", ".entry");
          expect((await asked()).at(-1)).toEqual(["password", "me@example.com", "olive-tree-9"]);
        });

        it("asks to confirm the mail, and sends it again, when signing in to an unconfirmed account", async () => {
          await password();
          await answer("unconfirmed");
          await fill();
          await press("Enter");
          await until("document.querySelector('.code')");
          await tap("Resend");
          await until("document.querySelector('.again button:last-child').disabled");
          expect((await asked()).at(-1)).toEqual(["resend", { type: "signup", email: "me@example.com" }]);
        });

        it.each([
          ["denied", "", "That email or password is wrong. If you joined with a code or Google, use that instead."],
          ["unplugged", "", "Check your connection and try again."],
          ["limit", "", "Too many tries. Please wait a little and try again."],
          ["taken", "New here?", "This email already has an account. Sign in instead."],
          ["weak", "New here?", "That password is too easy to guess. Choose a stronger one."],
          ["closed", "New here?", "This server doesn’t accept new accounts with a password."],
          ["unmailable", "New here?", "This server can’t send mail to that address."],
          ["failed", "New here?", "We couldn’t create the account. Check the details and try again."],
        ])("explains a %s answer", async (kind, side, says) => {
          await password(...(side ? [side] : []));
          await answer(kind);
          await fill();
          await press("Enter");
          await until("document.querySelector('[role=alert]')");
          expect([await alert(), await count(".code"), await evaluate("document.querySelector('fieldset').disabled")]).toEqual([says, 0, false]);
        });

        it("goes back to the code and speaks Arabic", async () => {
          await password("New here?");
          await tap("العربية");
          expect([await text("h1"), await text(".btn.p")]).toEqual(["اعمل حسابك", "اعمل حساب"]);
          await tap("English");
          await tap("Email me a code");
          expect(await text("h1")).toBe("Welcome to OlivePace");
          await evaluate("localStorage.clear()");
        });
      });

      it("changes the language of the whole window", async () => {
        await go();
        await tap("العربية");
        expect([await evaluate("document.dir"), await text("h1"), await text(".btn.p")]).toEqual(["rtl", "أهلًا بيك في أوليف بيس", "ابعتلي كود"]);
        await tap("English");
        expect([await evaluate("document.dir"), await text("h1")]).toEqual(["ltr", "Welcome to OlivePace"]);
        await evaluate("localStorage.clear()");
      });

      it("connects a person’s own server only when it answers", async () => {
        await go();
        await tap("Use my own server");
        expect([await text("h1"), await focused("[name=url]")]).toEqual(["Connect your workspace", true]);
        await answer("refused");
        await type("https://abcdefghijklmnopqrst.supabase.co/");
        await click("[name=key]");
        await type("sb_publishable_harness_only_key");
        await press("Enter");
        await until("document.querySelector('[role=alert]')");
        expect([await alert(), await asked()]).toEqual(["Check the project details and network connection.", [["connect", "https://abcdefghijklmnopqrst.supabase.co", "sb_publishable_harness_only_key"]]]);
        await tap("Back to sign in");
        expect(await text("h1")).toBe("Welcome to OlivePace");
        // A build without a server has nothing to go back to.
        await go("screen=setup&state=");
        expect(await evaluate("[...document.querySelectorAll('.ways button')].map((item) => item.textContent)")).toEqual(["العربية"]);
      });
    });

    describe("the footer", () => {
      const go = (query: string) => load(`screen=today&account=&state=${query}`);
      const foot = ".foot .state";

      it.each([["synced", "Synced"], ["syncing", "Syncing…"]])("only tells that it is %s", async (kind, says) => {
        await go(kind);
        expect([await text(foot), await count("button.state")]).toEqual([says, 0]);
      });

      it.each([
        ["offline", "Offline", "Offline", ["Retry"]],
        ["offline,waiting", "Offline", "Offline. Changes are waiting to sync.", ["Retry"]],
        ["error", "Needs attention", "Couldn’t sync.", ["Retry"]],
        ["storage", "Needs attention", "Couldn’t save on this Mac. Keep OlivePace open or export a backup.", ["Retry"]],
        ["migration", "Needs attention", "The server needs the planning update before this version can sync. Pending edits stay on this device.", ["Retry"]],
        ["invalid", "Needs attention", "This change is invalid. Your previous version was kept.", []],
        ["rejected", "Needs attention", "The server rejected this draft. Download it or correct it before syncing again.", ["Retry", "Download draft"]],
      ])("explains %s on request", async (kind, label, says, buttons) => {
        await go(kind);
        expect(await text(foot)).toBe(label);
        // Attention has its own icon next to the words.
        expect(await count(`${foot} svg`)).toBe(label === "Offline" ? 0 : 1);
        await evaluate("document.querySelector('.foot button.state').focus()");
        await press("Enter");
        await until("document.querySelector('.sync:popover-open')");
        expect([await text(".sync p"), await evaluate("[...document.querySelectorAll('.sync button')].map((item) => item.textContent)")]).toEqual([says, buttons]);
        await press("Escape");
        await until("!document.querySelector('.sync:popover-open')");
        expect(await focused(".foot button.state")).toBe(true);
        expect(await calls("retry")).toEqual([]);
        if (!buttons.length) return;
        await press("Enter");
        await until("document.querySelector('.sync:popover-open')");
        await tap("Retry", ".sync");
        expect([(await calls("retry")).length, await count(".sync:popover-open")]).toEqual([1, 0]);
      });

      it("saves the refused draft into a file", async () => {
        await go("rejected");
        await click(".foot button.state");
        await tap("Download draft", ".sync");
        const [[, name, contents]] = await calls("save") as [[string, string, string]];
        expect([name, (JSON.parse(contents) as { data: Data }).data.tasks.length]).toEqual(["olivepace-draft.json", (await data()).tasks.length]);
      });

      it("follows the state while the window is open", async () => {
        await go("offline");
        await click(".foot button.state");
        await evaluate("window.harness.sync({ status: 'synced', pending: false })");
        await commit();
        expect([await text(foot), await count(".sync")]).toEqual(["Synced", 0]);
      });
    });

    describe("without a workspace", () => {
      it("shows that it opens, and offers another try when it cannot", async () => {
        await clean("screen=today&account=&state=loading,blank", ".entry");
        expect([await text(".opening"), await count(".entry button")]).toEqual(["Opening your workspace…", 0]);
        await evaluate("window.harness.sync({ status: 'error' })");
        await until("document.querySelector('.retry')");
        expect(await alert()).toBe("Couldn’t sync.");
        await click(".retry");
        expect((await calls("retry")).length).toBe(1);
      });

      it("asks to sign in again when the session ended", async () => {
        await clean("screen=today&account=&state=expired", ".entry");
        expect([await text("h1"), await text(".entry .warn"), await count(".rail")]).toEqual(["Welcome to OlivePace", "Sign in again to reconnect.", 0]);
      });
    });

    describe("a conflict", () => {
      const go = () => load("screen=today&state=pastClash&account=");
      const side = (index: number) => `.version:nth-of-type(${index})`;

      it("tells what each version did and cannot be passed by", async () => {
        await go();
        await until("document.querySelector('dialog')?.textContent.includes('renamed')");
        expect(await evaluate("[...document.querySelectorAll('.version')].map((item) => [...item.querySelectorAll('li')].map((line) => line.textContent))")).toEqual([
          ["Draft the cover layout, added", "Review this week’s notes, renamed"],
          ["Outline the portfolio, done", "1 more session"],
        ]);
        // Enter must not choose a side by accident.
        expect(await evaluate("document.activeElement.tagName")).toBe("DIALOG");
        const before = await data();
        await press("Enter", "Escape", "Escape");
        await commit();
        expect([await count("dialog[open]"), await count("dialog .btn.p"), await calls("resolve"), await data()]).toEqual([1, 0, [], before]);
      });

      it("downloads each version and changes nothing by it", async () => {
        await go();
        await click(`${side(1)} .ib`);
        await click(`${side(2)} .ib`);
        const saved = (await calls("save")).map(([, name, contents]) => [name, (JSON.parse(contents as string) as { data: Data }).data.tasks.length]);
        expect(saved).toEqual([["olivepace-local.json", 5], ["olivepace-server.json", 4]]);
        expect([await calls("resolve"), await count("dialog")]).toEqual([[], 1]);
        await evaluate("window.harness.saves = 'fail'");
        await click(`${side(1)} .ib`);
        await commit();
        expect(await text(".versions [role=status]")).toBe("Couldn’t save the file. Try another folder.");
      });

      it.each([[1, "local", 5], [2, "server", 4]])("goes on with version %i", async (index, choice, tasks) => {
        await go();
        await click(`${side(index)} .btn`);
        await until("!document.querySelector('dialog')");
        expect([await calls("resolve"), (await data()).tasks.length]).toEqual([[["resolve", choice]], tasks]);
      });
    });

    describe("leaving", () => {
      const go = async (kind: "Sign out" | "Delete account", more = "") => {
        await clean(`screen=settings&account=&state=${more}`, ".rail");
        await click("[data-tab=account]");
        await tap(kind === "Sign out" ? kind : "Delete…", ".form");
        await until("document.querySelector('dialog')");
      };
      const forgot = () => evaluate<string | null>("localStorage.getItem('forgot')");
      const confirm = (words: string) => tap(words, "dialog");

      it.each(["Sign out", "Delete account"] as const)("changes nothing when %s is cancelled", async (kind) => {
        for (const leave of [() => confirm("Cancel"), () => press("Escape")]) {
          await go(kind);
          const before = await data();
          if (kind === "Delete account") { await click("dialog input"); await type("OlivePace"); }
          await leave();
          await until("!document.querySelector('dialog')");
          expect([await asked(), await calls("stop"), await forgot(), await data()]).toEqual([[], [], null, before]);
        }
      });

      it("signs out of this Mac and clears it", async () => {
        await go("Sign out");
        expect(await text("dialog p")).toBe("Sign out and clear your data from this Mac? It stays in your account.");
        await confirm("Sign out");
        await until("!document.querySelector('.rail')");
        await at("screen=signin&state=", ".entry");
        expect([await asked(), await forgot()]).toEqual([[["signout", { scope: "local" }]], "1"]);
      });

      it("warns once more when edits were never sent", async () => {
        await go("Sign out");
        await evaluate("void (window.harness.unsent = true)");
        await confirm("Sign out");
        await until("document.querySelector('dialog p').textContent.startsWith('Unsent')");
        expect(await asked()).toEqual([]);
        await confirm("Sign out");
        await until("!document.querySelector('.rail')");
        await at("screen=signin&state=", ".entry");
        expect((await asked()).length).toBe(1);
      });

      it("deletes only after the word was typed exactly", async () => {
        await go("Delete account");
        const locked = () => evaluate("document.querySelector('dialog .danger').disabled");
        expect(await locked()).toBe(true);
        await click("dialog input");
        await type("olivepace");
        await press("Enter");
        expect([await locked(), await asked()]).toEqual([true, []]);
        await evaluate("document.querySelector('dialog input').select()");
        await type("OlivePace");
        expect(await locked()).toBe(false);
        await confirm("Delete account");
        await until("!document.querySelector('.rail')");
        await at("screen=signin&state=", ".entry");
        expect([(await asked()).map(([name]) => name), (await asked())[0]![1], await forgot()]).toEqual([
          ["olive_delete_account", "signout"], { p_owner: "77777777-7777-4777-8777-777777777777", p_confirmation: "OlivePace" }, "1"]);
      });

      it("does not delete while edits wait, and keeps everything when it fails", async () => {
        await go("Delete account");
        await evaluate("void (window.harness.unsent = true)");
        await click("dialog input");
        await type("OlivePace");
        await confirm("Delete account");
        await until("document.querySelector('dialog [role=alert]')");
        expect([await text("dialog [role=alert]"), await asked()]).toEqual(["Wait until your changes have synced, then delete the account.", []]);
        await go("Delete account");
        await answer("stuck");
        await click("dialog input");
        await type("OlivePace");
        await confirm("Delete account");
        await until("document.querySelector('dialog [role=alert]')");
        expect([await text("dialog [role=alert]"), (await asked()).length, await forgot(), await count(".rail")]).toEqual(["Couldn’t finish. Check your connection and retry.", 1, null, 1]);
      });

      it("cannot delete before everything is synced", async () => {
        await clean("screen=settings&account=&state=offline", ".rail");
        await click("[data-tab=account]");
        expect(await evaluate("[...document.querySelectorAll('.form button')].find((item) => item.textContent.startsWith('Delete…')).disabled")).toBe(true);
      });

      it("says so when the data could not be cleared, and tries again", async () => {
        await go("Sign out");
        await answer("keeps");
        await confirm("Sign out");
        await until("document.querySelector('.entry')");
        expect(await alert()).toContain("its data couldn’t be cleared here");
        await click(".retry");
        expect([await forgot(), await count(".entry")]).toEqual([null, 1]);
        await answer("");
        await click(".retry");
        await until("!document.querySelector('.entry')");
        await at("screen=signin&state=", ".entry");
        expect(await forgot()).toBe("1");
        await evaluate("localStorage.clear()");
      });
    });

    it("colours raised controls by the palette in the dark", async () => {
      await load("screen=settings&theme=dark");
      await click("[data-tab=appearance]");
      const raised = () => evaluate<string>("getComputedStyle(document.querySelector('.seg [aria-pressed=true]')).backgroundColor");
      expect(await raised()).toBe("rgb(74, 88, 83)");
      await evaluate("window.harness.change({ palette: 'sakura' })");
      await commit();
      const [red, green] = (await raised()).match(/[\d.]+/g)!.map(Number);
      expect(red).toBeGreaterThan(green!);
    });

    it("follows the Mac while the theme is System", async () => {
      const paper = () => evaluate<string>("getComputedStyle(document.body).color");
      await load("screen=today");
      const light = await paper();
      await evaluate("window.harness.change({ theme: 'system' })");
      try {
        await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "dark" }] });
        await commit();
        const dark = await paper();
        await load("screen=today&theme=dark");
        expect([dark === light, await paper()]).toEqual([false, dark]);
      } finally {
        await send("Emulation.setEmulatedMedia", { features: [] });
      }
    });
  });
});
