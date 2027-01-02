import { useLayoutEffect, useMemo, useRef } from "react";
import { Leaf, PictureInPicture2, Plus, TriangleAlert } from "lucide-react";
import type { TimerCommand, TaskChoice, TimerView } from "./shared/features/focus/companion-window";
import type { CompanionMessage } from "./shared/features/focus/native-timer";
import { emptyData } from "@/features/workspace/model";
import type { Locale } from "@/lib/preferences";
import { Calm, Head } from "./panels/calm";
import { Scenery } from "./panels/scenery";
import { DialPanel } from "./panels/dial";
import { Mini } from "./panels/mini";
import { MyDay } from "./panels/my-day";
import { Keep } from "./panels/controls";
import type { DayCheck } from "./panels/day";
import { macHost } from "./host";
import type { PanelStyle } from "./host";
import { desktopShortcutText } from "./keys";
import { Recognised } from "./smart/chips";
import { Line } from "./smart/line";
import { problemText, useEntry, type Draft } from "./smart/use-entry";
import { words } from "./text";

export type Today = Extract<CompanionMessage, { type: "today" }>;
export type Add = Omit<Extract<CompanionMessage, { type: "add" }>, "id">;
type Act = (value: TimerCommand | TaskChoice) => void;

export function shortcutText(keys: string) {
  const signs: Record<string, string> = { Control: "⌃", Alt: "⌥", Shift: "⇧", Command: "⌘" };
  return keys.split("+").map((key) => signs[key] ?? key).join("");
}

// The same rules as every other add row, without All details and pasted lists.
function AddField({ record, initial, remember, now, locale, send, waiting }: {
  waiting?: boolean;
  initial?: Draft; remember?: (draft: Draft) => void; record: Today["record"]; now: number; locale: Locale; send: (value: Add) => Promise<boolean> | void }) {
  const t = words(locale);
  const data = useMemo(() => ({ ...emptyData(), ...record }), [record]);
  const entry = useEntry({ data, now, locale, draft: initial ?? { kind: "task", text: "" } });
  const field = useRef<HTMLInputElement>(null);
  const pending = useRef<Draft | null>(null);
  const previous = useRef(entry.draft);
  useLayoutEffect(() => {
    if (previous.current !== entry.draft) remember?.(entry.draft);
    previous.current = entry.draft;
  }, [entry.draft, remember]);
  const hint = t("Add a task for today", "ضيف مهمة للنهارده");
  const add = async () => {
    const { draft } = entry;
    const { text, ignored, overrides } = draft;
    if (pending.current || !entry.submit(now, false)) return;
    pending.current = draft;
    const release = () => { if (pending.current === draft) pending.current = null; };
    // No reply comes while the app's page is not loaded. The text stays, to be sent again.
    const id = setTimeout(release, waiting ? 12_000 : 2000);
    if (await send({ type: "add", text, ignored, overrides })) entry.clearIf(draft);
    clearTimeout(id);
    release();
  };
  return (
    <>
      <div className="qa" onMouseDown={(event) => {
        if (event.target === field.current) return;
        event.preventDefault();
        field.current?.focus();
      }}>
        <Plus className="i" />
        <Line entry={entry} field={field} className="line sp" label={hint} placeholder={hint} enter={add} pasted={() => false} />
      </div>
      <Recognised entry={entry} field={field} />
      {entry.problem ? <div className="note w" role="alert"><TriangleAlert className="i" />{problemText(entry.problem, locale)}</div> : null}
    </>
  );
}

export function Panel({ style = "day", showAdd, check, openToday, view, today, added, signedOut, failed, waiting, locale, act, add, remember, open, onFloat }: {
  style?: PanelStyle;
  showAdd?: boolean;
  check?: (value: DayCheck) => void;
  openToday?: () => void;
  view: TimerView | null;
  today: Today | null;
  added?: string;
  signedOut?: boolean;
  // A held action was not done.
  failed?: boolean;
  // The page is still loading.
  waiting?: boolean;
  locale: Locale;
  act: Act;
  add: (value: Add) => Promise<boolean> | void;
  remember?: (draft: Draft) => void;
  open: () => void;
  onFloat?: () => void;
}) {
  const t = words(locale);
  const main = t("Open OlivePace", "افتح أوليف بيس");
  const problem = failed ? <div className="note w" role="alert"><TriangleAlert className="i" />{t("Couldn’t start. Try again.", "مقدرناش نبدأ. جرّب تاني.")}</div> : null;
  if (!view) return (
    <main className="pn">
      <Head icon={<Leaf className="i" />} title={t("OlivePace", "أوليف بيس")} />
      {signedOut ? <div className="done">{t("Sign in to start", "سجّل الدخول عشان تبدأ")}</div> : null}
      <div className="row acts"><button type="button" className="btn p wide" onClick={open}>{main}</button></div>
      {problem}
    </main>
  );
  const isMac = !!macHost() || (typeof navigator !== "undefined" && /Mac/.test(navigator.userAgent));
  const keys = today?.shortcut ? (isMac ? shortcutText : desktopShortcutText)(today.shortcut) : "";
  const part = { view, today, act };
  const compact = style === "mini" || style === "dial";
  const popOut = onFloat ? (
    <button type="button" className="ib panel-float" title={t("Pop out floating timer", "افتح المؤقت العايم")} aria-label={t("Pop out floating timer", "افتح المؤقت العايم")} onClick={onFloat}>
      <PictureInPicture2 className="i" />
    </button>
  ) : null;
  const footer = <>
      {problem}
      {today && (!compact || showAdd || today.draft?.text) ? <AddField key={locale} initial={today.draft} remember={remember} record={today.record} now={view.at} locale={locale} send={add} waiting={waiting} /> : null}
      <div className="cap added" role="status" dir="auto">{added}</div>
      {style !== "mini" ? <div className="row cap end">
        <button type="button" onClick={open}>{main}</button>
        <span className="sp" />
        {popOut}
        {keys ? <kbd dir="ltr" title={t("Start, pause or resume", "ابدأ أو وقّف أو كمّل")}>{keys}</kbd> : null}
      </div> : popOut ? <div className="row cap end mini-end"><span className="sp" />{popOut}</div> : null}
    </>;
  return <main className="pn" data-style={style}>
    {style === "calm" && <Calm {...part}/>}
    {style === "scenery" && <Scenery {...part}/>}
    {style === "dial" && <DialPanel {...part}/>}
    {style === "day" && <MyDay {...part} waiting={waiting} check={check} openToday={openToday}/>}
    {style === "mini" && <Mini {...part} open={open}/>}
    {style === "scenery" ? <div className="scene-footer"><Keep {...part}/>{footer}</div> : footer}
  </main>;
}
