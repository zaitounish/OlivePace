import { useState, type ComponentProps } from "react";
import type { AccountViews } from "../shared/features/sync/account";
import { Sheet } from "./sheet";

const word = "OlivePace";

export function Exit({ t, kind, pending, sharedDraft, busy, failure, confirm, close }: ComponentProps<AccountViews["Exit"]>) {
  const [typed, setTyped] = useState("");
  const deleting = kind === "delete";
  const ready = !busy && (!deleting || (typed === word && !pending));
  return (
    <Sheet
      title={deleting ? t("Delete account", "امسح الحساب") : t("Sign out", "تسجيل الخروج")}
      width={400}
      dismissible={!busy}
      close={close}
      footer={(
        <>
          <span className="sp" />
          <button type="button" className="btn" disabled={busy} onClick={close}>{t("Cancel", "إلغاء")}</button>
          <button type="button" className="btn danger" data-sheet-submit disabled={!ready} onClick={() => confirm(deleting ? typed : null)}>
            {deleting ? busy ? t("Deleting…", "بنمسح…") : t("Delete account", "امسح الحساب") : busy ? t("Signing out…", "بنخرج…") : t("Sign out", "خروج")}
          </button>
        </>
      )}
    >
      <div className="backup">
        {deleting ? (
          <label>
            {t("This permanently deletes your account and records. Type OlivePace to confirm.", "ده هيمسح حسابك وبياناتك نهائي. اكتب OlivePace للتأكيد.")}
            <span className="field"><input dir="ltr" autoComplete="off" spellCheck={false} maxLength={20} disabled={busy} value={typed} onChange={(event) => setTyped(event.target.value)} /></span>
          </label>
        ) : (
          <p className="sub">
            {pending || sharedDraft
              ? t("Unsent edits on this device will be lost. Sign out anyway?", "أي تعديلات على الجهاز ده لسه ماتبعتتش هتضيع. تخرج برضه؟")
              : t("Sign out and clear your data from this device? It stays in your account.", "تخرج وتمسح بياناتك من الجهاز ده؟ هتفضل موجودة في حسابك.")}
          </p>
        )}
        {deleting && (sharedDraft || pending) ? <p className="warn" role="alert">{t("Wait until your changes have synced, then delete the account.", "استنى لحد ما تعديلاتك تتزامن، وبعدها امسح الحساب.")}</p> : null}
        {failure ? <p className="warn" role="alert">{t("Couldn’t finish. Check your connection and retry.", "ماكملتش. راجع الإنترنت وحاول تاني.")}</p> : null}
      </div>
    </Sheet>
  );
}
