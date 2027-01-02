import { useId, useRef, useState } from "react";
import { TriangleAlert } from "lucide-react";
import type { SyncInfo } from "../shared/features/sync/account";
import type { Translate } from "@/features/workspace/model";
import { canRetry, railSync } from "../rail-sync";

export function SyncFoot({ sync, t, tell }: { sync: SyncInfo; t: Translate; tell: (text: string) => void }) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const state = railSync(sync.status);
  const label = {
    synced: t("Synced", "متزامن"),
    syncing: t("Syncing…", "بيتزامن…"),
    offline: t("Offline", "غير متصل"),
    attention: t("Needs attention", "محتاج مراجعة"),
  }[state];
  const shown = (
    <>
      {state === "attention" ? <TriangleAlert className="i" /> : <span className={`dot ${state}`} />}
      <span role="status">{label}</span>
    </>
  );
  // Nothing to tell or do while it works.
  if (state === "synced" || state === "syncing") return <span className="state">{shown}</span>;
  const act = (todo: () => void) => () => { panel.current?.hidePopover(); todo(); };
  return (
    <>
      <button ref={button} type="button" className="state" popoverTarget={id} aria-expanded={open} aria-haspopup="dialog">{shown}</button>
      <div ref={panel} id={id} popover="auto" role="dialog" aria-label={label} className="menu sync"
        onBeforeToggle={(event) => {
          if (event.newState !== "open" || !button.current) return;
          const box = button.current.getBoundingClientRect();
          const { style } = event.currentTarget;
          style.bottom = `${innerHeight - box.top + 6}px`;
          const left = document.dir === "rtl" ? box.right - 264 : box.left;
          style.left = Math.max(6, Math.min(left, innerWidth - 270)) + "px";
        }}
        onToggle={(event) => setOpen(event.newState === "open")}>
        <p>{sync.message}</p>
        {canRetry(sync.status) || sync.draft ? (
          <div className="row">
            {canRetry(sync.status) ? <button type="button" className="btn" onClick={act(sync.retry)}>{t("Retry", "جرّب تاني")}</button> : null}
            {sync.draft ? <button type="button" className="btn" onClick={act(() => sync.draft?.(tell))}>{t("Download draft", "نزّل نسخة")}</button> : null}
          </div>
        ) : null}
      </div>
    </>
  );
}
