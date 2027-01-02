import { popup } from "./popup";
import type { MouseEvent, PointerEvent } from "react";
import { Ellipsis, Pin, PinOff, X } from "lucide-react";
import type { Display, TimerCommand, TimerView } from "./shared/features/focus/companion-window";
import type { Companion } from "./companion";
import { Actions, mainAction } from "./companion-parts";
import { Dial } from "./parts/dial";
import { Meter } from "./parts/meter";
import { clockText, words } from "./text";
import { timerItems, timerState } from "./timer-items";

export function Floating({ view, display, act, change, companion, pinned, onTogglePin }: {
  view: TimerView;
  display: Display;
  act: (value: TimerCommand) => void;
  change: (value: Display) => void;
  companion?: Pick<Companion, "close"> & Partial<Pick<Companion, "open" | "drag" | "dragStart" | "dragMove" | "dragEnd" | "resizeStart" | "resizeMove" | "resizeEnd" | "popup">>;
  pinned?: boolean;
  onTogglePin?: () => void;
}) {
  const { locale, status, timed } = view;
  const t = words(locale);
  const rest = view.phase === "break";
  const reached = status === "reached";
  const state = timerState(view);
  const task = view.task || (rest ? t("Take a breath", "خد نَفَس") : t("Focus without a task", "ركّز من غير مهمة"));
  const main = mainAction(view);
  const shut = t("Close floating timer", "اقفل المؤقت العايم");
  const pinLabel = pinned ? t("Unpin from top", "شيل التثبيت من فوق") : t("Keep on top", "ثبّت فوق الكل");
  const options = t("Timer options", "اختيارات المؤقت");
  const menu = async (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    const line = { id: "", label: "", separator: true };
    const sizes = [["minimal", t("Minimal", "بسيط")], ["compact", t("Compact", "مصغّر")], ["expanded", t("Expanded", "موسّع")]] as const;
    const doc = event.currentTarget.ownerDocument;
    const show = companion?.popup ?? ((items: Parameters<Companion["popup"]>[0]) =>
      popup(items, event.detail || event.clientX || event.clientY ? { x: event.clientX, y: event.clientY } : undefined, doc));
    const id = await show([
      ...timerItems(view),
      line,
      ...sizes.map(([size, label]) => ({ id: size, label, checked: size === display })),
      ...(onTogglePin ? [line, { id: "pin", label: t("Keep on top", "ثبّت فوق الكل"), checked: !!pinned }] : []),
      line,
      ...(companion?.open ? [{ id: "open", label: t("Open OlivePace", "افتح أوليف بيس") }] : []),
      { id: "close", label: shut },
    ]).catch(() => null);
    if (!id) return;
    const size = sizes.find(([name]) => name === id);
    if (size) change(size[0]);
    else if (id === "pin") onTogglePin?.();
    else if (id === "open") companion?.open?.();
    else if (id === "close") companion?.close();
    else act(id as TimerCommand);
  };
  // Electron uses pointer-driven IPC drag so right-click contextmenu and edge resizing stay intact.
  const startDrag = (event: PointerEvent<HTMLElement>) => {
    if (event.button !== 0 || event.ctrlKey || !(event.target instanceof Element) || event.target.closest("button,.fl-resize")) return;
    if (companion?.dragStart && companion.dragMove && companion.dragEnd) {
      const target = event.currentTarget;
      target.setPointerCapture(event.pointerId);
      companion.dragStart();
      const move = () => companion.dragMove?.();
      const stop = () => {
        target.removeEventListener("pointermove", move);
        target.removeEventListener("pointerup", stop);
        target.removeEventListener("pointercancel", stop);
        target.removeEventListener("lostpointercapture", stop);
        companion.dragEnd?.();
      };
      target.addEventListener("pointermove", move);
      target.addEventListener("pointerup", stop);
      target.addEventListener("pointercancel", stop);
      target.addEventListener("lostpointercapture", stop);
    } else if (event.pointerType === "mouse") {
      companion?.drag?.();
    }
  };
  const startResize = (event: PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0 || !companion?.resizeStart || !companion.resizeMove || !companion.resizeEnd) return;
    event.preventDefault();
    event.stopPropagation();
    const target = event.currentTarget;
    target.setPointerCapture(event.pointerId);
    companion.resizeStart();
    const move = () => companion.resizeMove?.();
    const stop = () => {
      target.removeEventListener("pointermove", move);
      target.removeEventListener("pointerup", stop);
      target.removeEventListener("pointercancel", stop);
      target.removeEventListener("lostpointercapture", stop);
      companion.resizeEnd?.();
    };
    target.addEventListener("pointermove", move);
    target.addEventListener("pointerup", stop);
    target.addEventListener("pointercancel", stop);
    target.addEventListener("lostpointercapture", stop);
  };
  const dial = (size: number) => (
    <Dial size={size} stroke={4} fraction={status === "idle" ? null : reached ? 1 : timed ? 1 - view.progress : view.progress} paused={status === "paused"}
      turn={timed ? undefined : Math.floor(view.ms / 60_000)} />
  );
  const time = (
    <span className="big" dir="ltr" role="timer" data-long={view.ms >= 3_600_000 || undefined} style={{ color: view.accent || undefined }}>{view.time}</span>
  );
  // On the browser fallback digits remain a menu button; on Electron the explicit Options button handles taps.
  const digits = companion?.popup ? time : (
    <button type="button" className="time-menu" aria-haspopup="dialog" title={options}
      aria-label={options + " · " + view.time} onClick={(event) => { void menu(event); }}>{time}</button>
  );
  return (
    <main className="fl" data-display={display} aria-label={t("Floating timer", "المؤقت العايم")}
      onPointerDown={startDrag} onContextMenu={(event) => { void menu(event); }}>
      {display === "minimal" ? <>{dial(34)}{digits}<span className="spoken" role="status">{state}</span></> : null}
      {display === "compact" ? (
        <>
          {dial(60)}
          <div className="tx">
            {digits}
            <div className="cap line1" dir="auto" role="status">{status === "running" || status === "idle" ? task : state}</div>
          </div>
          <button type="button" className="rd" title={main.label} aria-label={main.label} onClick={() => act(main.value)}>{main.icon}</button>
        </>
      ) : null}
      {display === "expanded" ? (
        <>
          <div className="row cap fl-top-row">
            <span role="status">{state}</span>
            <span className="sp" />
            {view.ends === null ? null : <span>{t("Ends at", "هيخلص")} {clockText(view.ends, locale)}</span>}
          </div>
          {digits}
          <div className="name line1" dir="auto">{task}</div>
          <Meter value={reached ? 1 : view.progress} max={1} label={timed ? t("Session progress", "تقدّم الجلسة") : t("Current minute", "الدقيقة الحالية")} />
          <div className="row"><Actions view={view} act={act} /></div>
        </>
      ) : null}
      {/* Always reachable: a window behind another app does not notice pointer hover. */}
      <button type="button" className="shut" title={shut} aria-label={shut} onClick={() => companion?.close()}><X className="i" /></button>
      {onTogglePin || companion?.popup ? (
        <div className="fl-tools">
          {onTogglePin ? (
            <button type="button" className={`fl-act${pinned ? " on" : ""}`} aria-pressed={!!pinned} title={pinLabel} aria-label={pinLabel}
              onClick={onTogglePin}>{pinned ? <Pin className="i" /> : <PinOff className="i" />}</button>
          ) : null}
          <button type="button" className="fl-act" aria-haspopup="menu" title={options} aria-label={options}
            onClick={(event) => { void menu(event); }}><Ellipsis className="i" /></button>
        </div>
      ) : null}
      {companion?.resizeStart ? (
        <button type="button" className="fl-resize" tabIndex={-1} aria-label={t("Resize timer", "غيّر حجم المؤقت")}
          title={t("Drag to resize", "اسحب لتغيير الحجم")} onPointerDown={startResize} />
      ) : null}
    </main>
  );
}
