"use client";

import { useEffect, useRef, useState, type ComponentProps, type ComponentType } from "react";
import { browserClient } from "@/lib/supabase/browser";
import { desktopHost, navigate } from "@/lib/desktop";
import { localPreferences } from "@/lib/appearance";
import type { Locale, Preferences } from "@/lib/preferences";
import type { Workspace } from "@/features/workspace/workspace";
import { encodeBackup } from "@/features/data/backup";
import type { Data, Translate } from "@/features/workspace/model";
import { AccountSync, type Status, type View } from "@/features/sync/controller";
import { cachedAccount, forgetAccount, loadCache } from "@/features/sync/cache";
import { canReplaceWorkspace } from "@/lib/update-safety";
import { bindUpdateGuard } from "@/features/sync/web-updates";
import { hasUnfinishedInput } from "../../../sheets/open";
import { exportFile } from "../../../export";

export type SyncInfo = { status: Status; pending: boolean; message: string; retry: () => void; settled?: () => Promise<boolean>; draft?: (tell: (text: string) => void) => void };
export type WorkspaceProps = Omit<ComponentProps<typeof Workspace>, "status" | "accountActions"> & { sync: SyncInfo; exit: (kind: "signout" | "delete") => void; canDelete: boolean; email?: string };
export type AccountViews = {
  Workspace: ComponentType<WorkspaceProps>;
  Conflict: ComponentType<{ t: Translate; base?: Data; local: Data; remote: Data; resolve: (choice: "local" | "server") => void }>;
  Exit: ComponentType<{ t: Translate; kind: "signout" | "delete"; pending: boolean; sharedDraft: boolean; busy: boolean; failure: boolean; confirm: (confirmation: string | null) => void; close: () => void }>;
  Notice: ComponentType<{ sync: SyncInfo; locale: Locale }>;
};

export function Account({ owner, email, preferences, views }: { owner?: string; email?: string; preferences: Preferences; views: AccountViews }) {
  const [view, setView] = useState<View>({ status: "loading", pending: false });
  const [confirm, setConfirm] = useState<"signout" | "delete" | null>(null);
  const [sharedDraft, setSharedDraft] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState(false);
  const [clearFailure, setClearFailure] = useState(false);
  // What both sides had before they went apart, so that each change is shown where it was made.
  const [base, setBase] = useState<Data>();
  const sync = useRef<AccountSync | null>(null);
  const uid = useRef(owner);
  useEffect(() => {
    const idle = () => canReplaceWorkspace(view, busy || !!confirm || hasUnfinishedInput()) && !!sync.current?.canUpdate();
    const desktop = desktopHost();
    if (desktop) return desktop.onQuit(async () => {
      await sync.current?.flush();
      return idle();
    });
    return bindUpdateGuard(() => idle() || (
      !owner && view.status === "expired" && !view.pending && !view.data && !busy
    ));
  }, [view, busy, confirm, owner]);

  useEffect(() => {
    let disposed = false;
    const connect = async () => {
      if (!owner && navigator.onLine) {
        setView({ status: "expired", pending: false });
        return;
      }
      const id = owner ?? (await cachedAccount());
      if (disposed) return;
      if (!id) {
        setView({ status: "expired", pending: false });
        return;
      }
      uid.current = id;
      sync.current = new AccountSync(id, setView);
      await sync.current.start(!!owner);
    };
    void connect().catch(() => {
      if (!disposed) setView({ status: "error", pending: false });
    });
    const reconnect = () => {
      if (!owner && !uid.current) navigate("/today");
    };
    window.addEventListener("online", reconnect);
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) location.reload();
    };
    window.addEventListener("pageshow", restore);
    return () => {
      disposed = true;
      void sync.current?.stop();
      sync.current = null;
      window.removeEventListener("online", reconnect);
      window.removeEventListener("pageshow", restore);
    };
  }, [owner]);

  const apart = !!view.remote;
  useEffect(() => {
    if (apart && uid.current) void loadCache(uid.current).then((cache) => setBase(cache?.base)).catch(() => setBase(undefined));
  }, [apart]);

  const locale = view.data?.language ?? preferences.locale;
  const t: Translate = (en, ar) => (locale === "en" ? en : ar);
  const WorkspaceView = views.Workspace;
  const ConflictView = views.Conflict;
  const ExitView = views.Exit;
  const NoticeView = views.Notice;
  const labels = {
    loading: t("Opening your workspace…", "بنفتح مساحتك…"),
    syncing: t("Syncing…", "بنزامن دلوقتي…"),
    synced: t("Synced", "تمّت المزامنة"),
    offline: view.pending
      ? t("Offline. Changes are waiting to sync.", "من غير إنترنت. مستنيين نزامن التغييرات.")
      : t("Offline", "من غير إنترنت"),
    storage: t(
      "Couldn’t save on this device. Keep OlivePace open or export a backup.",
      "ماقدرناش نحفظ على الجهاز ده. سيب أوليف بيس مفتوح أو صدّر نسخة احتياطية.",
    ),
    expired: t("Sign in again to reconnect.", "سجّل دخولك تاني عشان نرجع الاتصال."),
    error: t("Couldn’t sync.", "المزامنة ما تمّتش."),
    migration: t(
      "The server needs the planning update before this version can sync. Pending edits stay on this device.",
      "السيرفر محتاج تحديث التخطيط قبل المزامنة. التعديلات المستنية هتفضل على الجهاز ده.",
    ),
    invalid: t(
      "This change is invalid. Your previous version was kept.",
      "التعديل ده فيه مشكلة. احتفظنا بالنسخة اللي فاتت.",
    ),
    rejected: t(
      "The server rejected this draft. Download it or correct it before syncing again.",
      "السيرفر ماقبلش التغييرات. نزّل نسخة أو عدّلها قبل ما تزامن تاني.",
    ),
    conflict: t("Another device changed your workspace.", "جهاز تاني عدّل بياناتك."),
  };
  const retry = () => (sync.current ? void sync.current.retry() : location.reload());
  const info: SyncInfo = {
    status: view.status,
    pending: view.pending,
    message: labels[view.status],
    retry,
    // True once every change is written here and accepted by the server.
    settled: async () => {
      await sync.current?.flush();
      return !busy && !confirm && !!sync.current?.canUpdate();
    },
    draft: view.status === "rejected" && view.data
      ? (tell) => void exportFile("olivepace-draft.json", encodeBackup(view.data!), t, tell)
      : undefined,
  };
  if (clearFailure)
    return <NoticeView locale={locale} sync={{
      status: "storage", pending: false,
      message: t("Your account is closed on this device, but its data couldn’t be cleared here. Try again before sharing the device.",
        "حسابك اتقفل على الجهاز ده، بس ماقدرناش نمسح بياناته من هنا. جرّب تاني قبل ما تدي الجهاز لحد."),
      retry: () => { if (uid.current) void forgetAccount(uid.current).then(() => navigate("/sign-in"), () => undefined); },
    }} />;
  if (!view.data || view.status === "expired") return <NoticeView sync={info} locale={locale} />;
  const local = view.data;
  const remote = view.remote?.record;
  const exit = async (confirmation: string | null) => {
    if (!uid.current || !confirm || busy) return;
    setBusy(true);
    setFailure(false);
    try {
      const pending = await loadCache(uid.current)
        .then((cache) => !!cache?.queue.length)
        .catch(() => true);
      if (pending && ((!sharedDraft && !view.pending) || confirm === "delete")) {
        setSharedDraft(true);
        setBusy(false);
        return;
      }
      const client = browserClient();
      if (confirm === "delete") {
        const { data, error } = await client.rpc("olive_delete_account", {
          p_owner: uid.current,
          p_confirmation: confirmation,
        });
        if (error || data !== true) throw new Error();
      }
      const { error } = await client.auth.signOut({ scope: "local" });
      if (error && confirm !== "delete") throw error;
      await sync.current?.stop(true);
      try {
        await forgetAccount(uid.current);
      } catch {
        setClearFailure(true);
        return;
      }
      navigate("/sign-in");
    } catch {
      setBusy(false);
      setFailure(true);
    }
  };
  const closeExit = () => {
    if (!busy) {
      setConfirm(null);
      setSharedDraft(false);
      setFailure(false);
    }
  };
  return (
    <>
      <WorkspaceView
        preferences={owner ? preferences : localPreferences()}
        data={local}
        device={view.device!}
        autoUpdates={["synced", "offline", "storage", "error"].includes(view.status)}
        onChange={(patch, replace) => sync.current?.update(patch, replace)}
        sync={info}
        email={email}
        exit={setConfirm}
        canDelete={view.status === "synced" && !view.pending}
      />
      {confirm && (
        <ExitView
          t={t}
          kind={confirm}
          pending={view.pending}
          sharedDraft={sharedDraft}
          busy={busy}
          failure={failure}
          confirm={(confirmation) => { void exit(confirmation); }}
          close={closeExit}
        />
      )}
      {remote && <ConflictView t={t} base={base} local={local} remote={remote} resolve={(choice) => sync.current?.resolve(choice)} />}
    </>
  );
}
