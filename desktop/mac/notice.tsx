import type { ComponentProps } from "react";
import type { AccountViews } from "./shared/features/sync/account";
import { canRetry, railSync } from "./rail-sync";
import { Entry } from "./entry";
import { SignIn } from "./sign-in";

// Stands in while there is no workspace: it is opening, could not be read, or needs a sign-in.
export function Notice({ sync, locale }: ComponentProps<AccountViews["Notice"]>) {
  const { status, message } = sync;
  if (status === "expired") return <SignIn notice={(t) => t("Sign in again to reconnect.", "سجّل دخولك تاني عشان نرجع الاتصال.")} />;
  const waiting = railSync(status) === "syncing";
  return (
    <Entry locale={locale}>
      <p className="opening" role={waiting ? "status" : "alert"}>{waiting ? <span className="dot syncing" /> : null}{message}</p>
      {canRetry(status) ? <button type="button" className="btn retry" onClick={sync.retry}>{locale === "en" ? "Retry" : "جرّب تاني"}</button> : null}
    </Entry>
  );
}
