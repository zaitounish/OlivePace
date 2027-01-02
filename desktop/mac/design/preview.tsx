import "./environment";
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { dataSchema } from "@/features/data/schema";
import { applyAppearance } from "@/lib/appearance";
import type { DesktopHost } from "@/lib/desktop";
import type { Locale } from "@/lib/preferences";
import { Account } from "@/features/sync/account";
import type { View } from "@/features/sync/controller";
import type { Data, Page } from "@/features/workspace/model";
import type { MacHost, MacSettings } from "../host";
import { Notice } from "../notice";
import { Conflict } from "../sheets/conflict";
import { Exit } from "../sheets/exit";
import { MacWorkspace } from "../shell";
import { restoreShortcuts } from "../shortcut";
import { SignIn } from "../sign-in";
import { fixture, FIXTURE_NOW } from "./fixture";
import { panelStyles } from "../host";
import { CompanionBoard, MenubarBoard, PanelFor } from "./companions";
import { MenusBoard } from "./menus";
import { withState } from "./states";

const query = new URLSearchParams(location.hash.slice(1));
const name = query.get("screen") || "today";
const theme = query.get("theme") === "dark" ? "dark" : "light";
const locale: Locale = query.get("lang") === "ar" ? "ar-EG" : "en";
const states = query.get("state")?.split(",").filter(Boolean) ?? [];
// What the panel shows without a timer is not a state of the data.
const outside = ["signedout", "starting", "added", "chips", "nomail"].find((state) => states.includes(state)) ?? "";
const initial = withState({ ...fixture(locale), theme }, query.has("account") || ["signin", "setup"].includes(name) ? [] : states.filter((state) => state !== outside));
const boards = ["menus", "menubar", "companion", "panelstyle"];
applyAppearance({ locale, theme, palette: "classic" });
if (!boards.includes(name)) history.replaceState(null, "", `#${name}`);

// Stands in for the native side. Tests answer the right-click menus through it.
type Item = { id: string; label: string; enabled?: boolean; checked?: boolean; separator?: boolean };
declare global {
  interface Window {
    harness: { menu: (id: string) => void; answers: (string | null)[]; asked: Item[][]; state: unknown; data: () => unknown; broken: string; change: (patch: Partial<Data>) => void;
      calls: unknown[][]; taken: string; permission: boolean; saves: "yes" | "no" | "fail";
      // What the fake server and sync answer, when it is not the state in the address.
      answer: string; unsent: boolean; view?: View; sync: (change: Partial<View>) => void;
      // What the page would leave behind, its answer to "may I unload you?", and a global shortcut.
      idle: unknown; sleep: (facts: { hidden: boolean; companion: boolean; saveMemory: boolean }) => Promise<Page | null>; shortcut: (name: string) => void };
    // What the native side held for this page, set before it loads.
    waiting?: Awaited<ReturnType<MacHost["ready"]>>;
  }
}
let current = initial;
let choose: (id: string) => void = () => undefined;
window.harness = { menu: (id) => choose(id), answers: [], asked: [], state: null, data: () => current, broken: "", change: () => undefined, calls: [], taken: "", permission: true, saves: "yes", answer: "", unsent: false, sync: () => undefined, idle: null, sleep: async () => null, shortcut: () => undefined };
let settings: MacSettings = { panel: "day", saveMemory: true, menuTime: true, item: true, add: "" };
const none = () => undefined;
const device = "99999999-9999-4999-8999-999999999999";
window.oliveDesktop = {
  configure: async (options: { startup: boolean } & Record<string, unknown>) => {
    if (window.harness.taken && Object.values(options).includes(window.harness.taken)) throw new Error("Shortcut unavailable");
    window.harness.calls.push(["configure", options]);
    return options.startup;
  },
  permission: async () => window.harness.permission,
  callback: async () => "http://127.0.0.1:4321/callback",
  authorize: async () => "code-from-google", openTimer: async () => undefined, closeTimer: none, status: none, onShortcut: (handle: (name: string) => void) => { window.harness.shortcut = handle; return none; }, notify: async (message: string) => { window.harness.calls.push(["notify", message]); }, onQuit: () => none,
} as unknown as DesktopHost;
window.oliveMac = {
  timer: none, theme: none, menu: (state: unknown) => { window.harness.state = state; },
  popup: async (items: Item[]) => { window.harness.asked.push(items); return window.harness.answers.shift() ?? null; },
  save: async (file: string, contents: string) => {
    window.harness.calls.push(["save", file, contents]);
    const { saves } = window.harness;
    if (saves === "fail") throw new Error("Not saved");
    return saves === "yes";
  },
  idle: (keep: unknown) => { window.harness.idle = keep; },
  onSleep: (answer: typeof window.harness.sleep) => { window.harness.sleep = answer; return none; },
  ready: async () => { window.harness.calls.push(["ready"]); return window.parent.waiting ?? { held: null, draft: null }; },
  replay: ({ event, value }: { event: string; value: string }) => event === "menu" ? choose(value) : window.harness.shortcut(value),
  refused: () => { window.harness.calls.push(["refused"]); },
  record: async (on: boolean) => { window.harness.calls.push(["record", on]); },
  settings: async () => settings,
  configure: async (next: MacSettings) => {
    if (next.add && next.add === window.harness.taken) throw new Error("Shortcut unavailable");
    window.harness.calls.push(["mac", next]);
    settings = next;
    return next;
  },
  onMenu: (handle: (id: string) => void) => { choose = handle; return none; },
} as unknown as MacHost;

void restoreShortcuts(locale);

const Lights = () => <span className="lights"><i /><i /><i /></span>;

function Screen() {
  const [data, setData] = useState(initial);
  useEffect(() => {
    // Something arriving from another device.
    window.harness.change = (patch) => setData((before) => ({ ...before, ...patch }));
    current = data;
    // Whatever the screens save has to be data every other device can read.
    const { error } = dataSchema.safeParse(data);
    if (error) window.harness.broken ||= error.message;
  }, [data]);
  if (name === "panelstyle") {
    const style = panelStyles.find(value => value === query.get("style")) ?? "day";
    return <div className="pane" style={{ width: 312, position: "absolute", top: 16, left: 16 }}><PanelFor data={data}
      now={FIXTURE_NOW} look={{ locale, theme }} style={style}/></div>;
  }
  if (name === "menus") return <MenusBoard data={data} now={FIXTURE_NOW} />;
  if (name === "menubar") return <MenubarBoard data={data} now={FIXTURE_NOW} look={{ locale, theme }} />;
  if (name === "companion") return <CompanionBoard data={data} now={FIXTURE_NOW} look={{ locale, theme }} state={outside} />;
  if (name === "signin" || name === "setup") return <><Lights /><SignIn server={name === "setup"} /></>;
  if (query.has("account")) return <><Lights /><Account owner="77777777-7777-4777-8777-777777777777" email="name@example.com" preferences={{ locale, theme, palette: "classic" }} views={{ Workspace: MacWorkspace, Conflict, Exit, Notice }} /></>;
  return (
    <>
      <Lights />
      <MacWorkspace
        device={device}
        data={data}
        preferences={{ locale, theme, palette: "classic" }}
        autoUpdates={false}
        onChange={(patch, replace) => setData((before) => replace ? patch as typeof before : { ...before, ...patch })}
        sync={{ status: "synced", pending: false, message: "", retry: none }}
        exit={(kind) => window.harness.calls.push(["exit", kind])}
        canDelete
        email={states.includes("nomail") ? undefined : "name@example.com"}
      />
    </>
  );
}

const wait = () => new Promise((done) => setTimeout(done, 60));
function type(text: string, selector = ".adder .in input") {
  const input = document.querySelector<HTMLInputElement>(selector)!;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, text);
  if (input.type === "text") input.setSelectionRange(text.length, text.length);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

// The add panel is opened, switched and typed into the way a person would.
async function add() {
  const kind = query.get("kind");
  await wait();
  choose("new");
  await wait();
  if (kind) {
    document.querySelector<HTMLElement>(".chip.kind button")!.click();
    await wait();
    document.querySelectorAll<HTMLElement>(".pop [role=option]")[["task", "idea", "habit", "goal", "block", "session"].indexOf(kind)]!.click();
    await wait();
  }
  type(query.get("text") ?? "");
  await wait();
  const lines = query.get("paste") ?? query.get("steps");
  if (lines) {
    const clipboardData = new DataTransfer();
    clipboardData.setData("text", lines);
    document.querySelector(".adder .in input")!.dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }));
  }
  await wait();
  const open = query.get("open");
  if (open) document.querySelector<HTMLElement>(open === "kind" ? ".chip.kind button" : `[data-chip=${open}] button`)!.click();
  await wait();
}

async function press(selectors: string[]) {
  await wait();
  for (const selector of selectors) {
    document.querySelector<HTMLElement>(selector)!.click();
    await wait();
  }
}

createRoot(document.getElementById("root")!).render(<Screen />);
async function say() {
  await wait();
  type("Call the printer tomorrow 3pm 30m #Design !high", ".qa input");
  await wait();
}

// Signs in up to the step the address asks for.
async function sign() {
  const asked = ["code", "wrong", "failed", "limit", "unplugged", "sending"].some((state) => states.includes(state));
  await wait();
  if (["password", "join", "confirm"].some((state) => states.includes(state))) {
    document.querySelector<HTMLElement>(".also")!.click();
    await wait();
    if (!states.includes("password")) document.querySelector<HTMLElement>(".again button")!.click();
    await wait();
    if (states.includes("confirm")) {
      type("you@example.com", "[type=email]");
      type("olive-tree-9", ".secret input");
      await wait();
      document.querySelector<HTMLElement>(".btn.p")!.click();
      await wait();
    }
  }
  if (["browser", "cancelled"].some((state) => states.includes(state))) document.querySelector<HTMLElement>(".or + .btn")!.click();
  if (states.includes("refused") || states.includes("checking")) {
    type("https://abcdefghijklmnopqrst.supabase.co", "[name=url]");
    type("sb_publishable_harness_only_key", "[name=key]");
    document.querySelector<HTMLElement>(".btn.p")!.click();
  }
  if (asked) {
    type("you@example.com", ".field input");
    await wait();
    document.querySelector<HTMLElement>(".btn.p")!.click();
  }
  await wait();
  if (states.includes("wrong")) {
    type("123456", ".code input");
    await wait();
    document.querySelector<HTMLElement>(".btn.p")!.click();
    await wait();
  }
  if (!asked) (document.activeElement as HTMLElement | null)?.blur();
}

void (name === "signin" || name === "setup" ? sign() : query.has("add") ? add() : outside === "chips" ? say() : press(query.get("press")?.split("|") ?? [])).then(() => { document.documentElement.dataset.ready = "1"; });
