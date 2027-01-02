import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { applyAppearance } from "@/lib/appearance";
import type { Display, TimerView } from "./mac/shared/features/focus/companion-window";
import { floatingChannel, type CompanionMessage } from "./mac/shared/features/focus/native-timer";
import { Floating } from "./mac/floating";

const channel = new BroadcastChannel(floatingChannel);
const send = (message: CompanionMessage) => channel.postMessage(message);
const companion = window.oliveCompanion ?? { close: () => send({ type: "close" }) };

function FloatingHost() {
  const [snapshot, setSnapshot] = useState<{ view: TimerView; display: Display } | null>(null);
  const [pinned, setPinned] = useState(() => window.floatingPinned ?? true);

  useEffect(() => {
    let previous = "";
    channel.onmessage = ({ data }: MessageEvent<CompanionMessage>) => {
      if (data.type !== "snapshot") return;
      const { view, display } = data;
      const appearance = [view.locale, view.theme, view.palette].join("/");
      if (appearance !== previous) {
        applyAppearance(view)?.();
        previous = appearance;
      }
      setSnapshot({ view, display });
    };
    const onPin = (event: Event) => {
      const next = (event as CustomEvent<boolean>).detail;
      if (typeof next === "boolean") setPinned(next);
    };
    window.addEventListener("floating-pin", onPin);
    send({ type: "ready" });
    return () => {
      window.removeEventListener("floating-pin", onPin);
    };
  }, []);

  if (!snapshot) return null;
  const togglePin = companion.pin ? () => {
    void companion.pin!(!pinned).then((next) => { if (typeof next === "boolean") setPinned(next); });
  } : undefined;

  return (
    <Floating
      view={snapshot.view}
      display={snapshot.display}
      companion={companion}
      pinned={pinned}
      onTogglePin={togglePin}
      act={(value) => send({ type: "command", revision: snapshot.view.revision, value })}
      change={(value) => send({ type: "display", display: value })}
    />
  );
}

createRoot(document.getElementById("root")!).render(<FloatingHost />);
window.addEventListener("pagehide", () => channel.close());
