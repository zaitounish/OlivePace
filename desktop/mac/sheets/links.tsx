import { useState } from "react";
import { ListChecks, Plus, TriangleAlert, X } from "lucide-react";
import { categoryLabel } from "../shared/features/planning/category-symbols";
import { nameOf, type Data } from "@/features/workspace/model";
import type { Locale } from "@/lib/preferences";
import { Segmented } from "../parts/segmented";
import { CategoriesChoice, TasksChoice } from "../smart/choices";
import { words } from "../text";

export function LinkSection({ kind, data, locale, taskIds, categoryIds, staleCategories, onTasks, onCategories }: {
  kind: "habits" | "goals";
  data: Data;
  locale: Locale;
  taskIds: string[];
  categoryIds: string[];
  staleCategories: boolean;
  onTasks: (ids: string[]) => void;
  onCategories: (ids: string[]) => void;
}) {
  const t = words(locale);
  const [tab, setTab] = useState<"tasks" | "categories">("tasks");
  const title = t("Linked tasks & categories", "المهام والتصنيفات المرتبطة");
  const visibleTasks = data.tasks.filter((task) => taskIds.includes(task.id) && !task.archived);
  const chips = [
    ...visibleTasks.map((task) => ({
      key: `t:${task.id}`,
      text: nameOf(task, locale),
      dot: undefined as string | undefined,
      remove: () => onTasks(taskIds.filter((id) => id !== task.id)),
    })),
    ...categoryIds.map((id) => {
      const cat = data.categories?.find((item) => item.id === id);
      return {
        key: `c:${id}`,
        text: categoryLabel(t, cat),
        dot: cat?.color ?? "var(--quiet)",
        remove: () => onCategories(categoryIds.filter((item) => item !== id)),
      };
    }),
  ];
  return (
    <div className="fr stack link-section">
      <div className="row link-head">
        <span className="sub">{title}</span>
        <span className="sp" />
        <Segmented
          label={title}
          value={tab}
          onChange={setTab}
          options={[
            { value: "tasks", label: t("Tasks", "المهام") },
            { value: "categories", label: t("Categories", "التصنيفات") },
          ]}
        />
      </div>
      {chips.length ? (
        <div className="selection-chips">
          {chips.map((chip) => (
            <button
              key={chip.key}
              type="button"
              className="chip set"
              title={chip.text}
              aria-label={`${t("Unlink ", "شيل الربط من ")}${chip.text}`}
              onClick={chip.remove}
            >
              {chip.dot ? <i className="c" style={{ ["--c" as string]: chip.dot }} /> : <ListChecks className="i" />}
              <span className="name" dir="auto">{chip.text}</span>
              <span className="x" aria-hidden="true"><X className="i" /></span>
            </button>
          ))}
        </div>
      ) : null}
      <div className="row link-add">
        {tab === "tasks" ? (
          <TasksChoice
            locale={locale}
            align="start"
            data={data}
            values={taskIds}
            onChange={onTasks}
            button={<span className="btn g"><Plus className="i" />{t("Add tasks", "ضيف مهام")}</span>}
          />
        ) : (
          <CategoriesChoice
            locale={locale}
            align="start"
            data={data}
            values={categoryIds}
            onChange={onCategories}
            button={<span className="btn g"><Plus className="i" />{t("Add categories", "ضيف تصنيفات")}</span>}
          />
        )}
      </div>
      <p className="cap link-hint">
        {kind === "habits"
          ? t("Focus on a linked task to check in. Categories include future tasks too; each match counts once.",
            "ركّز على مهمة مرتبطة عشان تسجّل العادة. التصنيفات بتشمل المهام الجديدة كمان، وكل مهمة بتتحسب مرة واحدة.")
          : t("Linked tasks count when completed. Categories include future tasks too; each match counts once.",
            "المهام المرتبطة بتتحسب لما تخلصها. التصنيفات بتشمل المهام الجديدة كمان، وكل مهمة بتتحسب مرة واحدة.")}
      </p>
      {staleCategories ? (
        <div className="note w link-stale" role="alert">
          <TriangleAlert className="i" />
          {t("A linked category changed. Remove it or reopen to review.",
            "تصنيف مرتبط اتغيّر. شيل الربط أو افتح تاني للمراجعة.")}
        </div>
      ) : null}
    </div>
  );
}
