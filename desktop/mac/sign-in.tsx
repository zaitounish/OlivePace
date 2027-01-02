import { useEffect, useLayoutEffect, useState } from "react";
import { answerSignedOut } from "./shared/features/focus/native-timer";
import type { Translate } from "@/features/workspace/model";
import { applyAppearance, localPreferences } from "@/lib/appearance";
import { macHost } from "./host";
import { Password } from "./password";
import { leaveOwnServer, usesOwnServer } from "./server";
import { Setup } from "./setup";
import { Entry, Form } from "./entry";

export function SignIn({ server, notice }: { server?: boolean; notice?: (t: Translate) => string }) {
  const [prefs, setPrefs] = useState(localPreferences);
  const [own, setOwn] = useState(!!server);
  const [password, setPassword] = useState(false);
  const { locale } = prefs;
  const t: Translate = (en, ar) => (locale === "en" ? en : ar);
  const other = locale === "en" ? "ar-EG" : "en";
  useLayoutEffect(() => applyAppearance(prefs), [prefs]);
  useEffect(() => { macHost()?.menu({ locale, page: "today", clock: "idle", sheet: true }); }, [locale]);
  useEffect(answerSignedOut, []);
  return (
    <Entry locale={locale}>
      {own ? <Setup t={t} /> : password ? <Password locale={locale} t={t} back={() => setPassword(false)} />
        : <Form locale={locale} t={t} notice={notice?.(t)} onPassword={() => setPassword(true)} />}
      <div className="row cap ways">
        <button type="button" lang={other} onClick={() => setPrefs({ ...prefs, locale: other })}>{other === "en" ? "English" : "العربية"}</button>
        {own ? null : <button type="button" onClick={() => setOwn(true)}>{t("Use my own server", "استخدم السيرفر بتاعي")}</button>}
        {own && usesOwnServer() ? <button type="button" onClick={leaveOwnServer}>{t("Use the OlivePace server", "استخدم سيرفر أوليف بيس")}</button> : null}
        {own && !server ? <button type="button" onClick={() => setOwn(false)}>{t("Back to sign in", "ارجع لتسجيل الدخول")}</button> : null}
      </div>
    </Entry>
  );
}
