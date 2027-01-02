import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { applyAppearance, localPreferences } from "@/lib/appearance";
import type { TaskChoice, TimerCommand, TimerView } from "./mac/shared/features/focus/companion-window";
import { floatingChannel, type CompanionMessage } from "./mac/shared/features/focus/native-timer";
import type { PanelStyle } from "./mac/host";
import { Panel, type Today } from "./mac/panel";

function TrayPanel() {
  const [view, setView] = useState<TimerView | null>(null);
  const [today, setToday] = useState<Today | null>(null);
  const [style, setStyle] = useState<PanelStyle>(() => window.panelStyle ?? "day");
  const [showAdd, setShowAdd] = useState(() => !!window.panelAdd);
  const [added, setAdded] = useState("");
  const [signedOut, setSignedOut] = useState(false);
  const [waited, setWaited] = useState(false);
  const channel = useRef<BroadcastChannel | null>(null);
  const adds = useRef({ last: 0, waiting: new Map<number, (saved: boolean) => void>() });
  const root = useRef<HTMLDivElement>(null);

  const send = (message: CompanionMessage) => channel.current?.postMessage(message);

  const receive = useEffectEvent((message: CompanionMessage) => {
    if (message.type === "snapshot") {
      setSignedOut(false);
      setView(message.view);
    } else if (message.type === "today") {
      setToday(message);
    } else if (message.type === "signedOut") {
      setSignedOut(true);
      setView(null);
      setToday(null);
    } else if (message.type === "added") {
      setAdded(message.message);
      adds.current.waiting.get(message.id)?.(!!message.saved);
      adds.current.waiting.delete(message.id);
    }
  });

  useEffect(() => {
    const port = new BroadcastChannel(floatingChannel);
    channel.current = port;
    port.onmessage = ({ data }: MessageEvent<CompanionMessage>) => receive(data);
    send({ type: "panelOpened" });
    send({ type: "ready" });
    const id = setTimeout(() => setWaited(true), 600);
    return () => {
      clearTimeout(id);
      port.close();
    };
  }, []);

  useEffect(() => {
    const onAdd = () => {
      setShowAdd(true);
      window.panelAdd = false;
      requestAnimationFrame(() => document.querySelector<HTMLInputElement>(".qa input")?.focus());
    };
    const onStyle = (event: Event) => {
      const next = (event as CustomEvent<PanelStyle>).detail;
      if (next) setStyle(next);
    };
    window.addEventListener("panel-add", onAdd);
    window.addEventListener("panel-style", onStyle);
    return () => {
      window.removeEventListener("panel-add", onAdd);
      window.removeEventListener("panel-style", onStyle);
    };
  }, []);

  useEffect(() => {
    if (!added) return;
    const id = setTimeout(() => setAdded(""), 5000);
    return () => clearTimeout(id);
  }, [added]);

  const { locale, theme, palette } = view ?? localPreferences();
  useEffect(() => applyAppearance({ locale, theme, palette }), [locale, theme, palette]);

  const visible = !!(view && today) || signedOut || waited;

  useEffect(() => {
    if (!visible || !root.current) return;
    const box = root.current;
    const fit = () => {
      const popup = box.querySelector<HTMLElement>(":popover-open");
      const trigger = box.querySelector('[aria-haspopup][aria-expanded="true"]');
      const top = trigger?.getBoundingClientRect().bottom ?? box.offsetHeight;
      const height = popup ? Math.min(640, Math.ceil(top + 6 + popup.scrollHeight + 8)) : 0;
      window.oliveCompanion?.size(Math.min(640, Math.max(54, box.offsetHeight, height)));
    };
    fit();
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
  }, [visible, style]);

  const ready = !!today;
  const draft = !!today?.draft?.text;
  useLayoutEffect(() => {
    if (ready && (showAdd || draft)) document.querySelector<HTMLInputElement>(".qa input")?.focus();
  }, [ready, showAdd, draft]);

  if (!visible) return null;

  const act = (value: TimerCommand | TaskChoice) => {
    if (view) send({ type: "command", revision: view.revision, value });
  };

  return (
    <div ref={root}>
      <Panel
        style={style}
        showAdd={showAdd}
        view={view}
        today={today}
        added={added}
        signedOut={signedOut}
        locale={locale}
        act={act}
        check={(value) => send({ type: "check", ...value })}
        openToday={() => {
          send({ type: "openToday" });
          window.oliveCompanion?.open();
        }}
        remember={(next) => send({ type: "panelDraft", draft: next })}
        add={(message) => new Promise<boolean>((resolve) => {
          const id = ++adds.current.last;
          adds.current.waiting.set(id, resolve);
          send({ ...message, id });
        })}
        open={() => window.oliveCompanion?.open()}
        onFloat={window.oliveCompanion?.float ? () => window.oliveCompanion?.float?.() : undefined}
      />
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<TrayPanel />);
