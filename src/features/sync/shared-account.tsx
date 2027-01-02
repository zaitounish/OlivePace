"use client";

import type { ComponentProps } from "react";
import type { Preferences } from "@/lib/preferences";
import { navigate } from "@/lib/desktop";
import { Account as ConnectedAccount, type AccountViews } from "../../../desktop/mac/shared/features/sync/account";
import { MacWorkspace } from "../../../desktop/mac/shell";
import { Entry } from "../../../desktop/mac/entry";
import { Conflict } from "../../../desktop/mac/sheets/conflict";
import { Exit } from "../../../desktop/mac/sheets/exit";
import { canRetry, railSync } from "../../../desktop/mac/rail-sync";

function Notice({ sync, locale }: ComponentProps<AccountViews["Notice"]>) {
  const waiting = railSync(sync.status) === "syncing";
  return (
    <Entry locale={locale}>
      <p className="opening" role={waiting ? "status" : "alert"}>{waiting && <span className="dot syncing" />}{sync.message}</p>
      {sync.status === "expired" ?
        <button type="button" className="btn retry" onClick={() => navigate("/sign-in")}>{locale === "en" ? "Sign in" : "تسجيل الدخول"}</button>
        : canRetry(sync.status) && <button type="button" className="btn retry" onClick={sync.retry}>{locale === "en" ? "Retry" : "جرّب تاني"}</button>}
    </Entry>
  );
}

const views = { Workspace: MacWorkspace, Conflict, Exit, Notice };

export function Account(props: { owner?: string; preferences: Preferences; email?: string }) {
  return <ConnectedAccount {...props} views={views} />;
}
