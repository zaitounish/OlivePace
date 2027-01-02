import type { ReactNode } from "react";
import Image from "next/image";
import { Lock, Mail } from "lucide-react";
import { copy } from "@/features/sign-in/copy";
import type { Translate } from "@/features/workspace/model";
import type { Locale } from "@/lib/preferences";
import { useAuthForm } from "./shared/features/sign-in/use-auth-form";
import { numerals } from "./text";

export function Form({ locale, t, notice, disabled, onPassword }: { disabled?: boolean; locale: Locale; t: Translate; notice?: string; onPassword?: () => void }) {
  const form = useAuthForm(locale);
  const { busy, sent, cooldown } = form;
  const wait = cooldown ? numerals(` (${cooldown})`, locale) : "";
  const send = t("Email me a code", "ابعتلي كود");
  return (
    <>
      <h1>{sent ? t("Check your email", "شوف الإيميل") : t("Welcome to OlivePace", "أهلًا بيك في أوليف بيس")}</h1>
      {notice && !sent ? <p role="status" className="warn">{notice}</p> : null}
      <p className="sub">
        {sent ? <>{t("Check your inbox for a six-digit code.", "شوف الإيميل وهتلاقي كود من ٦ أرقام.")} <bdi className="to">{form.email.trim()}</bdi></>
          : t("We’ll email you a six-digit code. No password needed.", "هنبعتلك كود من ٦ أرقام على الإيميل. من غير كلمة سر.")}
      </p>
      <form onSubmit={(event) => { event.preventDefault(); if (!disabled) form.submit(); }}>
        <fieldset disabled={disabled || !!busy}>
          {sent ? (
            <span className="field code">
              <input key="code" aria-label={t("Email code", "كود الإيميل")} autoFocus dir="ltr" autoComplete="one-time-code" inputMode="numeric" required pattern="[0-9]{6}"
                placeholder="······" value={form.code} onChange={(event) => form.setCode(event.target.value)} />
            </span>
          ) : (
            <label className="field" dir="ltr">
              <Mail className="i" />
              <input key="email" aria-label={copy[locale].email} type="email" autoFocus autoComplete="email" required maxLength={254} placeholder="you@example.com"
                value={form.email} onChange={(event) => form.setEmail(event.target.value)} />
            </label>
          )}
          {form.message ? <p role="alert" className="warn">{form.message}</p> : null}
          <button className="btn p" disabled={sent ? form.code.length !== 6 : cooldown > 0}>
            {busy === "code" ? t("Checking…", "بنتأكد…") : sent ? t("Verify code", "أكّد الكود") : busy === "email" ? t("Sending…", "بنبعت…") : send + wait}
          </button>
          {sent ? (
            <div className="row again">
              <button type="button" className="text-action" onClick={form.change}>{t("Change email", "غيّر الإيميل")}</button>
              <span className="sp" />
              <button type="button" className="text-action" disabled={!!cooldown} onClick={form.resend}>{t("Resend", "ابعت تاني")}{wait}</button>
            </div>
          ) : null}
          <div className="row cap or"><span className="sp" />{copy[locale].or}<span className="sp" /></div>
          <button type="button" className="btn" onClick={form.google}>
            <Image unoptimized src="/google.png" width={16} height={16} alt="" />
            {busy === "google" ? t("Continue in your browser…", "كمّل في المتصفح…") : copy[locale].google}
          </button>
          {sent || !onPassword ? null : <button type="button" className="btn also" onClick={onPassword}><Lock />{t("Use a password", "استخدم كلمة سر")}</button>}
        </fieldset>
      </form>
    </>
  );
}

// The window before there is a workspace to show.
export function Entry({ locale, children }: { locale: Locale; children: ReactNode }) {
  const t: Translate = (en, ar) => (locale === "en" ? en : ar);
  return (
    <div className="win entry">
      <div className="grove" data-tauri-drag-region="deep">
        <p>{t("Grow at", "اتطوّر")}<br />{t("your own pace.", "على مهلك.")}</p>
      </div>
      <main data-tauri-drag-region>
        <Image src="/olivepace.svg" width={48} height={48} alt="" />
        {children}
      </main>
    </div>
  );
}
