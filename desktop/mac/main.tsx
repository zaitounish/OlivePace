import { createRoot } from "react-dom/client";
import { Account } from "./shared/features/sync/account";
import { localPreferences } from "@/lib/appearance";
import { desktopHost } from "@/lib/desktop";
import { browserClient, publicConfig } from "../client";
import { quiet, unlockSound } from "@/features/focus/sounds";
import { macHost } from "./host";
import { restoreShortcuts } from "./shortcut";
import { SampleApp, sampleData } from "./sample";
import { MacWorkspace } from "./shell";
import { Notice } from "./notice";
import { Conflict } from "./sheets/conflict";
import { Exit } from "./sheets/exit";
import { SignIn } from "./sign-in";

const initial = localPreferences();
const root = createRoot(document.getElementById("root")!);
const views = { Workspace: MacWorkspace, Conflict, Exit, Notice };

declare const OLIVEPACE_SAMPLE: boolean;

async function start() {
  if (!desktopHost()) throw new Error("Native host unavailable");
  void unlockSound(quiet);
  macHost()?.theme(initial.theme);
  await restoreShortcuts(initial.locale);
  macHost()?.menu({ locale: initial.locale, page: "today", clock: "idle", sheet: true });
  if (OLIVEPACE_SAMPLE) return root.render(<SampleApp data={await sampleData(initial.locale)} preferences={initial} />);
  if (!publicConfig()) return root.render(<SignIn server />);
  if (!navigator.onLine) return root.render(<Account preferences={initial} views={views} />);
  const { data, error } = await browserClient().auth.getUser();
  if (error && (!error.status || error.status >= 500) && error.name !== "AuthSessionMissingError") throw error;
  if (!data.user?.email_confirmed_at)
    return root.render(<SignIn />);
  root.render(<Account owner={data.user.id} email={data.user.email} preferences={initial} views={views} />);
}

void start().catch(() => root.render(
  <Notice locale={initial.locale} sync={{
    status: "error", pending: false, retry: () => location.reload(),
    message: initial.locale === "en" ? "Couldn’t start OlivePace." : "ماقدرناش نشغّل أوليف بيس.",
  }} />,
));
