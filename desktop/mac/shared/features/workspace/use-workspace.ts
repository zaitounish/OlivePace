import { useEffect, useLayoutEffect, useState } from "react";
import { defaultPalette, type Preferences } from "@/lib/preferences";
import { applyAppearance } from "@/lib/appearance";
import { useFloating } from "@/features/focus/floating";
import { migrateCategories } from "@/features/planning/categories";
import { recurring } from "@/features/planning/planning";
import { currentTime } from "@/features/sync/clock-source";
import { localDay, pages, type Data, type Page, type Screen } from "@/features/workspace/model";

function locationPage(home: Page) {
  return pages.find((key) => key === location.hash.slice(1)) ?? home;
}

export function useWorkspace({
  device,
  preferences,
  autoUpdates = true,
  data,
  onChange,
}: {
  device: string;
  preferences: Preferences;
  autoUpdates?: boolean;
  data: Data;
  onChange: (patch: Partial<Data>, replace?: boolean) => void;
}) {
  const [now, setNow] = useState(currentTime);
  const [page, setPage] = useState<Page>(() => locationPage(data.home));
  const locale = data.language ?? preferences.locale;
  const theme = data.theme ?? preferences.theme;
  const palette = data.palette ?? preferences.palette ?? defaultPalette;
  const t = (en: string, ar: string) => (locale === "en" ? en : ar);
  const day = localDay(now);
  const home = data.home;
  const running = data.clock?.since != null;
  useLayoutEffect(() => applyAppearance({ locale, theme, palette }), [locale, theme, palette]);

  useEffect(() => {
    if (!autoUpdates) return;
    const upgraded = migrateCategories(data, currentTime());
    const tasks = recurring(upgraded.tasks, day);
    const patch: Partial<Data> = {};
    if (upgraded.categories !== data.categories) patch.categories = upgraded.categories;
    if (upgraded.history !== data.history) patch.history = upgraded.history;
    if (upgraded.clock !== data.clock) patch.clock = upgraded.clock;
    if (tasks !== data.tasks) patch.tasks = tasks;
    if (!data.zone) patch.zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (!data.weekLocale) patch.weekLocale = locale;
    if (!data.theme) patch.theme = theme;
    if (!data.palette) patch.palette = palette;
    if (!data.language) patch.language = locale;
    if (data.notifications && !data.alertDevice) patch.alertDevice = device;
    if (Object.keys(patch).length) onChange(patch);
  }, [autoUpdates, data, day, palette, device, locale, theme, onChange]);

  useEffect(() => {
    const tick = () => setNow(currentTime());
    const change = () => {
      setPage(locationPage(home));
      window.scrollTo(0, 0);
      document.getElementById("page-title")?.focus({ preventScroll: true });
    };
    // Drawn every ten seconds, and right after the Mac wakes with a clock that moved on.
    const look = () => setNow((shown) => Math.abs(currentTime() - shown) < 10_000 ? shown : currentTime());
    const id = running ? setInterval(tick, 350) : setInterval(look, 1000);
    document.addEventListener("visibilitychange", tick);
    window.addEventListener("hashchange", change);
    return () => {
      clearInterval(id);
      window.removeEventListener("hashchange", change);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [running, home]);

  const update = (patch: Partial<Data>) => {
    setNow(currentTime());
    onChange(patch);
  };
  const go = (next: Page) => {
    location.hash = next;
  };
  const context = { device, data, update, now, t, go, locale, theme, palette };
  const floating = useFloating(context, setNow);
  const screen: Screen = { ...context, floatTimer: floating.open, detached: floating.detached };
  const titles = {
    today: t("Today", "النهارده"),
    focus: t("Focus", "التركيز"),
    plan: t("Plan", "الخطة"),
    habits: t("Habits", "العادات"),
    goals: t("Goals", "الأهداف"),
    insights: t("Insights", "التقارير"),
    garden: t("Garden", "الجنينة"),
    settings: t("Settings", "الإعدادات"),
  };
  return { page, screen, theme, titles, floating: floating.content };
}
