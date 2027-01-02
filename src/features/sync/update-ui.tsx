import { useEffect, useId, useState } from "react";
import { RefreshCw } from "lucide-react";
import { desktopHost } from "@/lib/desktop";
import type { UpdateState } from "@/lib/update-types";
import type { Translate } from "../workspace/model";
import { Switch } from "../../../desktop/mac/parts/switch";
import { checkWebUpdate, listenForUpdates } from "./web-updates";

function useUpdates() {
  const [state, set] = useState<UpdateState | null>(null);
  useEffect(() => {
    const host = desktopHost();
    if (!host && process.env.NODE_ENV === "production") return listenForUpdates(set);
    const updates = host?.updates;
    if (!updates) return;
    let live = true;
    const stop = updates.subscribe(value => {
      live = false;
      set(value);
    });
    void updates.read().then(value => { if (live) set(value); }).catch(() => {});
    return () => { live = false; stop(); };
  }, []);
  return state;
}

export function UpdateNotice({ t }: { t: Translate }) {
  const state = useUpdates();
  if (!state || !["ready", "manual"].includes(state.phase)) return null;
  return (
    <span role="status" className="subtle">
      {state.phase === "manual" ? t("Update downloaded. Open Settings to install.", "التحديث نزل. افتح الإعدادات عشان تثبّته.")
        : state.next ? t("Update ready for your next quit.", "التحديث جاهز لما تقفل التطبيق.")
          : t("Update ready. Waiting for all tabs to be idle.", "التحديث جاهز لما تخلص شغلك في كل التبويبات.")}
    </span>
  );
}

export function UpdateSettings({ t }: { t: Translate }) {
  const id = useId();
  const state = useUpdates();
  const [failed, fail] = useState(false);
  if (!state) return null;
  const host = desktopHost()?.updates;
  const pending = state.phase === "checking" || state.phase === "downloading";
  const label = {
    idle: state.systemInstaller ? t("Updates download here. Open the package to finish installation.",
      "التحديث هينزل هنا. افتح الحزمة عشان تكمّل التثبيت.")
      : host ? t("Verified updates install on quit after your work is synced and your timer ends.",
      "التحديثات المتحقّق منها بتتثبّت لما تقفل التطبيق بعد المزامنة وانتهاء المؤقت.")
      : t("Updates apply automatically when all tabs are idle and your work is synced.",
        "التحديثات بتشتغل لوحدها بعد المزامنة لما تخلص شغلك في كل التبويبات."),
    current: t("You’re up to date.", "عندك آخر إصدار."),
    checking: t("Checking for updates…", "بندوّر على تحديثات…"),
    downloading: t("Downloading update…", "بننزّل التحديث…"),
    ready: host ? t("Ready. Finish your timer, sync and quit to update.",
      "جاهز. خلّص المؤقت واستنى المزامنة واقفل التطبيق عشان يتحدّث.")
      : t("Ready. Finish your timer and save edits in all open tabs.", "جاهز. خلّص المؤقت واحفظ التعديلات في كل التبويبات."),
    manual: t("Open the verified .deb file with your system package installer.",
      "افتح ملف ‎.deb‎ المتحقّق منه ببرنامج تثبيت الحزم."),
    error: t("Couldn’t verify an update. Try again later.", "ماقدرناش نتحقّق من التحديث. جرّب تاني بعدين."),
    unsupported: t("Automatic updates are unavailable here.", "التحديث التلقائي مش متاح هنا."),
  };
  function request(action: Promise<void>) {
    fail(false);
    void action.catch(() => fail(true));
  }
  const autoLabel = t("Automatic updates on this device", "تحديث تلقائي على الجهاز ده");
  return (
    <section aria-labelledby={id}>
      <h3 id={id}>{t("App updates", "تحديثات التطبيق")}</h3>
      <div className="box">
        <div className="fr">
          <div>
            <span>
              <bdi dir="ltr">OlivePace {state.version}</bdi>
              {state.next ? <bdi dir="ltr"> · v{state.next}</bdi> : null}
            </span>
            <div className={failed || state.phase === "error" ? "cap warn" : "cap"} role="status">
              {failed ? label.error : label[state.phase]}
            </div>
          </div>
          {state.phase !== "unsupported" && (
            <div className="row">
              {host && state.phase === "manual" && (
                <button type="button" className="btn p" onClick={() => request(host.showPackage())}>
                  {t("Show package", "افتح مكان الحزمة")}
                </button>
              )}
              <button type="button" className="btn" disabled={pending}
                onClick={() => host ? request(host.check()) : checkWebUpdate()}>
                <RefreshCw className="i" />
                {host ? t("Check and download", "دوّر ونزّل التحديث") : t("Check for updates", "دوّر على تحديثات")}
              </button>
            </div>
          )}
        </div>
        {host && state.phase !== "unsupported" && (
          <div className="fr">
            <div>{autoLabel}</div>
            <Switch label={autoLabel} on={state.automatic} onChange={(on) => request(host.enable(on))} />
          </div>
        )}
      </div>
    </section>
  );
}
