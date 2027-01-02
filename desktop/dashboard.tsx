import { createRoot } from "react-dom/client";
import { Account } from "@/features/sync/shared-account";
import { SignIn } from "@/features/sign-in/sign-in";
import { localPreferences } from "@/lib/appearance";
import { desktopHost, restoreDesktop } from "@/lib/desktop";
import { browserClient, publicConfig } from "./client";
import { Entry } from "./mac/entry";
import { Setup } from "./mac/setup";

const initial = localPreferences();
const root = createRoot(document.getElementById("root")!);
const t = (en: string, ar: string) => initial.locale === "en" ? en : ar;

async function start() {
  const host = desktopHost();
  if (!host) throw new Error("Native host unavailable");
  const html = document.documentElement;
  html.dataset.desktopHost = "electron";
  if (host.platform) html.dataset.desktopPlatform = host.platform;
  if (host.backdrop === "mica") html.dataset.backdrop = "mica";
  else delete html.dataset.backdrop;
  await restoreDesktop(initial.locale);
  if (!publicConfig()) return root.render(<Entry locale={initial.locale}><Setup t={t} /></Entry>);
  if (!navigator.onLine) return root.render(<Account preferences={initial} />);
  const { data, error } = await browserClient().auth.getUser();
  if (error && (!error.status || error.status >= 500) && error.name !== "AuthSessionMissingError") throw error;
  if (!data.user?.email_confirmed_at)
    return root.render(<SignIn initialPreferences={initial} connected callbackFailed={false} />);
  root.render(<Account owner={data.user.id} email={data.user.email} preferences={initial} />);
}

void start().catch(() => root.render(
  <Entry locale={initial.locale}>
    <p role="alert">{t("Couldn’t verify this account. Check your connection and unlock your system key store.",
      "مقدرناش نتأكد من الحساب. راجع اتصالك وافتح مخزن مفاتيح النظام.")}</p>
    <button className="btn retry" onClick={() => location.reload()}>{t("Retry", "جرّب تاني")}</button>
  </Entry>,
));
