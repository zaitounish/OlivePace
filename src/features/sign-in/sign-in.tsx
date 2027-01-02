"use client";

import { useLayoutEffect, useState } from "react";
import type { Preferences } from "@/lib/preferences";
import { applyAppearance } from "@/lib/appearance";
import { Entry, Form } from "../../../desktop/mac/entry";
import { copy } from "./copy";

export function SignIn({ initialPreferences, connected, callbackFailed, pageTitles }: {
  initialPreferences: Preferences; connected: boolean; callbackFailed: boolean;
  pageTitles?: Record<Preferences["locale"], string>;
}) {
  const [prefs, set] = useState(initialPreferences);
  const { locale, theme } = prefs;
  const other = locale === "en" ? "ar-EG" : "en";
  const t = (en: string, ar: string) => locale === "en" ? en : ar;
  const text = copy[locale];
  useLayoutEffect(() => applyAppearance(prefs), [prefs]);
  // Next owns the web title. Update it in place when switching languages.
  useLayoutEffect(() => {
    if (pageTitles) document.title = pageTitles[locale];
  }, [locale, pageTitles]);
  return (
    <Entry locale={locale}>
      {!pageTitles && <title>{text.heading + " · OlivePace"}</title>}
      <Form locale={locale} t={t} disabled={!connected} notice={!connected ? text.unavailable : callbackFailed
        ? t("Google sign-in didn’t complete. Try again.", "تسجيل الدخول بجوجل ماكملش. جرّب تاني.") : undefined} />
      <div className="row cap ways">
        <button type="button" lang={other} onClick={() => set({ ...prefs, locale: other })}>{other === "en" ? "English" : "العربية"}</button>
        <select aria-label={text.themeLabel} value={theme} onChange={e => set({ ...prefs, theme: e.target.value as Preferences["theme"] })}>
          {Object.entries(text.themes).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </div>
    </Entry>
  );
}
