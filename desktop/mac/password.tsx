import { useState } from "react";
import { Eye, EyeOff, Lock, Mail } from "lucide-react";
import { copy } from "@/features/sign-in/copy";
import type { Translate } from "@/features/workspace/model";
import type { Locale } from "@/lib/preferences";
import { numerals } from "./text";
import { usePassword } from "./use-password";

// Sign in or join with a password, for servers that mail no codes and people who prefer one.
export function Password({ locale, t, back }: { locale: Locale; t: Translate; back: () => void }) {
  const form = usePassword(t);
  const [shown, setShown] = useState(false);
  const { busy, confirming, cooldown, joining } = form;
  const alert = form.message ? <p role="alert" className="warn">{form.message}</p> : null;
  if (confirming) return (
    <>
      <h1>{t("Check your email", "شوف الإيميل")}</h1>
      <p className="sub">
        {t("Type the six-digit code, or open the link in the mail.", "اكتب الكود اللي من ٦ أرقام، أو افتح اللينك اللي في الإيميل.")} <bdi className="to">{form.email.trim()}</bdi>
      </p>
      <form onSubmit={(event) => { event.preventDefault(); form.submit(); }}>
        <fieldset disabled={!!busy}>
          <span className="field code">
            <input aria-label={t("Email code", "كود الإيميل")} autoFocus dir="ltr" autoComplete="one-time-code" inputMode="numeric" required pattern="[0-9]{6}"
              placeholder="······" value={form.code} onChange={(event) => form.setCode(event.target.value)} />
          </span>
          {alert}
          <button className="btn p" disabled={form.code.length !== 6}>{busy === "code" ? t("Checking…", "بنتأكد…") : t("Verify code", "أكّد الكود")}</button>
          <div className="row again">
            <button type="button" className="text-action" onClick={form.change}>{t("Change email", "غيّر الإيميل")}</button>
            <span className="sp" />
            <button type="button" className="text-action" disabled={!!cooldown} onClick={form.resend}>
              {t("Resend", "ابعت تاني")}{cooldown ? numerals(` (${cooldown})`, locale) : ""}
            </button>
          </div>
          <div className="row cap or"><span className="sp" />{copy[locale].or}<span className="sp" /></div>
          <button type="button" className="btn" onClick={form.opened}>{busy === "link" ? t("Checking…", "بنتأكد…") : t("I opened the link", "فتحت اللينك")}</button>
        </fieldset>
      </form>
    </>
  );
  const Look = shown ? EyeOff : Eye;
  return (
    <>
      <h1>{joining ? t("Create your account", "اعمل حسابك") : t("Sign in", "سجّل دخولك")}</h1>
      <p className="sub">
        {joining ? t("Choose a password of 8 characters or more.", "اختار كلمة سر من ٨ حروف أو أكتر.")
          : t("Use your email and password.", "اكتب إيميلك وكلمة السر.")}
      </p>
      <form onSubmit={(event) => { event.preventDefault(); form.submit(); }}>
        <fieldset disabled={!!busy}>
          <label className="field" dir="ltr">
            <Mail className="i" />
            <input aria-label={copy[locale].email} type="email" autoFocus autoComplete="email" required maxLength={254} placeholder="you@example.com"
              value={form.email} onChange={(event) => form.setEmail(event.target.value)} />
          </label>
          <div className="field secret" dir="ltr">
            <Lock className="i" />
            <input key={joining ? "new" : "current"} aria-label={t("Password", "كلمة السر")} type={shown ? "text" : "password"} autoComplete={joining ? "new-password" : "current-password"}
              required minLength={joining ? 8 : undefined} maxLength={72} autoCapitalize="none" spellCheck={false} placeholder={t("Password", "كلمة السر")}
              value={form.password} onChange={(event) => form.setPassword(event.target.value)} />
            <button type="button" className="ib" aria-label={shown ? t("Hide password", "اخفي كلمة السر") : t("Show password", "اظهر كلمة السر")} onClick={() => setShown(!shown)}><Look /></button>
          </div>
          {alert}
          <button className="btn p">
            {busy === "register" ? t("Creating…", "بنعمل الحساب…") : busy ? t("Signing in…", "بندخّلك…") : joining ? t("Create account", "اعمل حساب") : t("Sign in", "ادخل")}
          </button>
          <div className="row again">
            <button type="button" className="text-action" onClick={form.turn}>
              {joining ? t("Already have an account? Sign in", "عندك حساب؟ سجّل دخولك") : t("New here? Create an account", "أول مرة؟ اعمل حساب")}
            </button>
          </div>
          <div className="row cap or"><span className="sp" />{copy[locale].or}<span className="sp" /></div>
          <button type="button" className="btn" onClick={back}><Mail />{t("Email me a code", "ابعتلي كود")}</button>
        </fieldset>
      </form>
    </>
  );
}
