import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { timerView, type Display, type TaskChoice, type TimerCommand, type TimerView } from "./shared/features/focus/companion-window";
import { floatingChannel, type CompanionMessage } from "./shared/features/focus/native-timer";
import { emptyData } from "@/features/workspace/model";
import { applyAppearance, localPreferences } from "@/lib/appearance";
import { Floating } from "./floating";
import type { PanelSnapshot } from "./host";
import { Panel, type Today } from "./panel";
import { options } from "./shortcut";

// The panel as an unloaded page left it, until the page that is loading answers.
function fromKept({ locale, theme, palette, selected, mode, minutes, tasks, scene, day }: PanelSnapshot) {
  const empty = emptyData();
  const data = { ...empty, selected, profile: { ...empty.profile, mode, duration: minutes } };
  const today: Today = { type: "today", scene, day, tasks, selected, shortcut: options().toggle, record: { tasks: [], categories: [], weekLocale: locale } };
  return { shown: { view: timerView(data, Date.now(), { locale, theme, palette }), display: "compact" as Display }, today };
}

// The page behind both small windows. It holds nothing of its own: it draws what the
// app's page sends and sends back what was pressed.
function Companion({ floating }: { floating: boolean }) {
  const [shown, setShown] = useState<{ view: TimerView; display: Display } | null>(null);
  const [today, setToday] = useState<Today | null>(null);
  const [signedOut, setSignedOut] = useState(false);
  const [waited, setWaited] = useState(false);
  const [showAdd, setShowAdd] = useState(!!window.panelAdd);
  const [added, setAdded] = useState("");
  const channel = useRef<BroadcastChannel | null>(null);
  // Adds still waiting for their own reply.
  const adds = useRef({ last: 0, waiting: new Map<number, (saved: boolean) => void>() });
  const root = useRef<HTMLDivElement>(null);
  const [live, setLive] = useState(false);
  const [failed, setFailed] = useState(false);
  // What waits for the page: one start or one new task with the native side, later ones here.
  const held = useRef<{ start: boolean; add?: number; later: CompanionMessage[] } | null>(null);
  const typed = useRef<CompanionMessage | null>(null);
  const send = (message: CompanionMessage) => channel.current?.postMessage(message);
  const receive = useEffectEvent((message: CompanionMessage) => {
    if (message.type === "snapshot") {
      setShown(message);
      if (live) return;
      setLive(true);
      // The page was not there for what was said before.
      if (!floating) send({ type: "ready" });
      if (typed.current) send(typed.current);
      held.current?.later.forEach(send);
      held.current = null;
    } else if (message.type === "today") setToday(message);
    else if (message.type === "signedOut") {
      setSignedOut(true);
      setShown(null);
      setToday(null);
    }
    else if (message.type === "added") {
      setAdded(message.message);
      adds.current.waiting.get(message.id)?.(!!message.saved);
      adds.current.waiting.delete(message.id);
    }
  });
  // The page did not come in time, or could not do it any more.
  const giveUp = useEffectEvent(() => {
    setFailed(true);
    if (live) return;
    held.current = null;
    adds.current.waiting.forEach((resolve) => resolve(false));
    adds.current.waiting.clear();
  });
  useEffect(() => {
    if (floating) return;
    const late = () => giveUp();
    window.addEventListener("panel-failed", late);
    void window.oliveCompanion?.start().then(({ kept, failed }) => {
      if (failed) setFailed(true);
      if (!kept) return;
      const drawn = fromKept(kept);
      setShown((now) => now ?? drawn.shown);
      setToday((now) => now ?? drawn.today);
    });
    return () => window.removeEventListener("panel-failed", late);
  }, [floating]);
  useEffect(() => {
    const port = new BroadcastChannel(floatingChannel);
    channel.current = port;
    port.onmessage = ({ data }: MessageEvent<CompanionMessage>) => receive(data);
    if (!floating) send({ type: "panelOpened" });
    send({ type: "ready" });
    // The app may still be starting. After a moment the way into it is shown.
    const id = setTimeout(() => setWaited(true), 600);
    return () => {
      clearTimeout(id);
      port.close();
    };
  }, [floating]);
  useEffect(() => {
    if (!added) return;
    const id = setTimeout(() => setAdded(""), 5000);
    return () => clearTimeout(id);
  }, [added]);
  const { locale, theme, palette } = shown?.view ?? localPreferences();
  useEffect(() => applyAppearance({ locale, theme, palette }), [locale, theme, palette]);

  const visible = !!(shown && today) || signedOut || waited;
  useEffect(() => {
    if (floating || !visible || !root.current) return;
    const box = root.current;
    // A calendar or list opened from a chip needs more room than the panel itself.
    const fit = () => {
      const popup = box.querySelector<HTMLElement>(":popover-open");
      const trigger = box.querySelector('[aria-haspopup][aria-expanded="true"]');
      const top = trigger?.getBoundingClientRect().bottom ?? box.offsetHeight;
      const height = popup ? Math.min(640, Math.ceil(top + 6 + popup.scrollHeight + 8)) : 0;
      window.oliveCompanion?.size(Math.max(box.offsetHeight, height));
    };
    const sizes = new ResizeObserver(fit);
    const parts = new MutationObserver(fit);
    sizes.observe(box);
    parts.observe(box, { childList: true, subtree: true });
    const keys = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented && !event.isComposing) window.oliveCompanion?.close();
    };
    window.addEventListener("keydown", keys);
    document.addEventListener("toggle", fit, true);
    return () => {
      sizes.disconnect();
      parts.disconnect();
      window.removeEventListener("keydown", keys);
      document.removeEventListener("toggle", fit, true);
    };
  }, [floating, visible]);
  const ready = !floating && !!today;
  useEffect(() => {
    if (floating) return;
    const field = () => {
      setShowAdd(true);
      window.panelAdd = false;
      document.querySelector<HTMLInputElement>(".qa input")?.focus();
    };
    if (window.panelAdd) field();
    window.addEventListener("panel-add", field);
    return () => window.removeEventListener("panel-add", field);
  }, [floating]);
  const draft = !!today?.draft?.text;
  useLayoutEffect(() => {
    if (ready && (showAdd || draft)) document.querySelector<HTMLInputElement>(".qa input")?.focus();
  }, [ready, showAdd, draft]);

  if (!visible && !(floating && shown)) return null;
  const hold = (message: CompanionMessage, instead?: () => void) => {
    void window.oliveCompanion?.hold(JSON.stringify(message)).then((kept) => kept ? instead?.() : send(message));
  };
  const act = (value: TimerCommand | TaskChoice) => {
    if (!shown) return;
    setFailed(false);
    if (live) return send({ type: "command", revision: shown.view.revision, value });
    if (!today || (typeof value === "string" && value !== "start")) return;
    const taskId = typeof value === "string" ? today.selected : value.taskId;
    const start = typeof value === "string" || !!held.current?.start;
    const { add } = held.current ?? {};
    held.current = { start, later: held.current?.later ?? [] };
    setToday({ ...today, selected: taskId });
    hold({ type: "begin", revision: shown.view.revision, taskId, start },
      // It took the place of a new task that was waiting, whose text is still in the field.
      () => { if (add) adds.current.waiting.get(add)?.(false); });
  };
  const companion = window.oliveCompanion;
  if (floating) return shown ? (
    <Floating view={shown.view} display={shown.display} act={act} companion={companion} change={(display) => send({ type: "display", display })} />
  ) : null;
  return (
    <div ref={root}>
      <Panel style={window.panelStyle ?? "day"} showAdd={showAdd} check={value => { if (live) send({ type: "check", ...value }); }}
        openToday={() => { send({ type: "openToday" }); companion?.open(); }} view={shown?.view ?? null} today={today} added={added} signedOut={signedOut} locale={locale} act={act}
        failed={failed} waiting={!live}
        remember={(draft) => {
          typed.current = { type: "panelDraft", draft };
          send(typed.current);
          if (!live) window.oliveCompanion?.draft(JSON.stringify(typed.current));
        }}
        add={(message) => new Promise<boolean>((resolve) => {
          const id = ++adds.current.last;
          adds.current.waiting.set(id, resolve);
          setFailed(false);
          const full: CompanionMessage = { ...message, id };
          if (live) return send(full);
          if (held.current) return void held.current.later.push(full);
          held.current = { start: false, add: id, later: [] };
          hold(full);
        })} open={() => companion?.open()} />
    </div>
  );
}

document.addEventListener("contextmenu", (event) => {
  if (!(event.target instanceof HTMLInputElement)) event.preventDefault();
});
createRoot(document.getElementById("root")!).render(<Companion floating={document.body.dataset.view === "floating"} />);
