import { useState } from "react";
import { reorder } from "@/features/planning/planning";
import { equivalent } from "@/features/workspace/changes";
import { defaultLayout } from "@/features/workspace/layout";
import type { Screen, Widget } from "@/features/workspace/model";

export type Size = "phone" | "desktop";

export function useLayout({ data, t, update }: Screen) {
  const [size, choose] = useState<Size>("desktop");
  const names: Record<Widget["id"], string> = {
    timer: t("Timer", "المؤقت"),
    daily: t("Daily focus", "التركيز اليومي"),
    tasks: t("Tasks", "المهام"),
    habits: t("Habits", "العادات"),
    goals: t("Goals", "الأهداف"),
  };
  const widgets = data.layouts?.[size] ?? defaultLayout;
  const save = (items?: Widget[]) => update({ layouts: { ...data.layouts, [size]: items } });
  const visible = widgets.filter((item) => !item.hidden).length;
  return {
    size, choose, names, widgets,
    changed: !!data.layouts?.[size] && !equivalent(widgets, defaultLayout),
    // Something always stays on the page.
    fixed: (widget: Widget) => !widget.hidden && visible === 1,
    set: (id: Widget["id"], change: Partial<Widget>) => save(widgets.map((item) => item.id === id ? { ...item, ...change } : item)),
    move: (id: Widget["id"], by: -1 | 1) => save(reorder(widgets, id, by)),
    // Puts one in the place of another, as dropping it there does.
    place: (id: Widget["id"], over: Widget["id"]) => {
      const rest = widgets.filter((item) => item.id !== id);
      const [from, to] = [id, over].map((key) => widgets.findIndex((item) => item.id === key));
      save([...rest.slice(0, to), widgets[from!]!, ...rest.slice(to)]);
    },
    restore: () => save(),
  };
}
