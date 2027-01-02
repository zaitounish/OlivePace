import { useState } from "react";
import { configureDesktop, desktopOptions, desktopSettingsUnavailable, shortcuts } from "@/lib/desktop";
import type { Screen } from "./model";

export function DesktopSettings({ screen }: { screen: Screen }) {
  const { t, locale } = screen;
  const [draft, set] = useState(desktopOptions);
  const [status, report] = useState<"editing" | "busy" | "error" | "saved">(
    () => desktopSettingsUnavailable() ? "error" : "editing",
  );
  const labels = {
    toggle: t("Start, pause or resume", "ابدأ أو وقّف مؤقتًا أو كمّل"),
    focus: t("Show Focus", "افتح التركيز"),
    floating: t("Show floating timer", "افتح المؤقت العايم"),
    add: t("Add from anywhere", "ضيف من أي مكان"),
    tray: t("Minimize to tray", "صغّر التطبيق جنب الساعة"),
    startup: t("Launch at login", "شغّل مع بداية النظام"),
  };
  return (
    <section className="op-panel">
      <h2>{t("Desktop", "تطبيق الكمبيوتر")}</h2>
      <form className="op-form" onSubmit={async (event) => {
        event.preventDefault();
        report("busy");
        try {
          await configureDesktop(locale, draft);
          set(desktopOptions());
          report("saved");
        } catch { report("error"); }
      }}>
        {(["tray", "startup"] as const).map((field) => (
          <label className="inline-check" key={field}>
            <input type="checkbox" disabled={status === "busy"} checked={draft[field]}
              onChange={(event) => {
                set({ ...draft, [field]: event.target.checked });
                report("editing");
              }} />
            {labels[field]}
          </label>
        ))}
        <p className="subtle">
          {t("Global shortcuts work outside the app. Press two of Ctrl, Alt and Shift with a letter or number. Backspace clears.",
            "الاختصارات دي بتشتغل برّه التطبيق. اضغط زرّين من Ctrl وAlt وShift مع حرف أو رقم. للمسح اضغط Backspace.")}
        </p>
        {shortcuts.map((name) => (
          <label key={name}>
            {labels[name]}
            <input dir="ltr" readOnly disabled={status === "busy"} value={draft[name]}
              placeholder={t("Off", "مقفول")} onKeyDown={(event) => {
                if (event.key === "Tab" || event.key === "Escape") return;
                event.preventDefault();
                const modifiers = [event.ctrlKey && "Control", event.altKey && "Alt", event.shiftKey && "Shift"].filter(Boolean);
                const letter = /^(?:Key|Digit)([A-Z0-9])$/.exec(event.code)?.[1];
                const clear = event.key === "Backspace" || event.key === "Delete";
                if (!clear && (!letter || modifiers.length !== 2 || event.metaKey)) return;
                set({ ...draft, [name]: clear ? "" : [...modifiers, letter].join("+") });
                report("editing");
              }} />
          </label>
        ))}
        <div className="op-actions">
          <button className="op-primary" disabled={status === "busy"}>{t("Apply", "طبّق")}</button>
          {status === "saved" && <span role="status">{t("Applied", "اتطبّقت")}</span>}
          {status === "error" && <span role="alert">{t("Shortcut in use or OS setting unavailable.",
            "الاختصار مستخدم أو إعداد النظام مش متاح.")}</span>}
        </div>
      </form>
    </section>
  );
}
