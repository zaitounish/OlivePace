import { ArrowDown, ArrowUp, Check, Pencil, Plus, TriangleAlert } from "lucide-react";
import { activeCategories, archiveCategory, categoryColors, moveCategory } from "@/features/planning/categories";
import { categoryLabel, symbols } from "../shared/features/planning/category-symbols";
import { useCategoryDraft, type CategoryMode } from "../shared/features/planning/use-category-draft";
import { currentTime } from "@/features/sync/clock-source";
import { categoryIcons, type Category } from "@/features/workspace/model";
import { FormRow } from "../parts/form-row";
import { IconButton } from "../parts/icon-button";
import type { MacScreen } from "../shell";
import { CategoryChoice } from "../smart/choices";
import { countText, numerals, taskCount } from "../text";
import { Sheet } from "./sheet";
import { TitleField } from "./title-field";

export function CategoryMark({ category }: { category?: Category }) {
  const [Icon] = symbols[category?.icon ?? "folder"];
  return <span className="gm" aria-hidden="true" style={{ ["--c" as string]: category?.color ?? "var(--secondary)" }}><Icon className="i" /></span>;
}

export function CategorySheet({ screen, item, mode: start, close, saved }: {
  screen: MacScreen; item?: Category; mode?: CategoryMode; close: () => void; saved: () => void;
}) {
  const { data, t, locale, now } = screen;
  const { draft, set, mode, setMode, destination, setDestination, error, stale, lost, tasks, archived, ...act } = useCategoryDraft(screen, item, start);
  const finish = (patch: ReturnType<typeof act.archive>, message: string) => {
    if (!patch) return;
    screen.commit(patch, message);
    close();
  };
  const note = stale || error ? (
    <div className="note w" role="alert">
      <TriangleAlert className="i" />
      {stale ? t("This category changed. Reopen it to review.", "التصنيف اتغيّر. افتحه تاني للمراجعة.")
        : t("Choose a unique name, including archived categories. Uncategorized is built in.", "اختار اسم مختلف حتى عن التصنيفات المؤرشفة. «من غير تصنيف» موجود تلقائي.")}
    </div>
  ) : null;
  const cancel = <button type="button" className="btn" onClick={close}>{t("Cancel", "إلغاء")}</button>;
  if (mode !== "edit" && item) return (
    <Sheet
      key={mode}
      title={mode === "remove" ? t("Remove category", "امسح التصنيف") : t("Archive category", "أرشف التصنيف")}
      close={close}
      footer={(
        <>
          {mode === "remove" && tasks.length && !archived ? (
            <button type="button" className="btn" disabled={stale} onClick={() => setMode("archive")}>{t("Archive with tasks", "أرشف مع المهام")}</button>
          ) : null}
          <span className="sp" />
          {cancel}
          <button type="button" className="btn danger" data-sheet-submit disabled={stale || lost} onClick={() => mode === "archive"
            ? finish(act.archive(), t("Category archived", "التصنيف اتأرشف"))
            : finish(act.remove(), t("Category removed", "التصنيف اتمسح"))}>
            {mode === "archive" ? t("Confirm archive", "أكّد الأرشفة") : t("Confirm removal", "أكّد المسح")}
          </button>
        </>
      )}
    >
      <div className="form-body">
        <div className="fr">
          <div className="row"><CategoryMark category={item} /><span className="line2" dir="auto">{item.name}</span></div>
          <span className="cap num">{tasks.length ? taskCount(tasks.length, locale) : t("No tasks", "مفيش مهام")}</span>
        </div>
        {mode === "remove" && tasks.length ? (
          <FormRow label={t("Move tasks to", "انقل المهام لـ")}>
            <CategoryChoice locale={locale} align="end" data={data} now={now} none without={item.id} value={destination} onChange={setDestination} />
          </FormRow>
        ) : null}
        <div className="sub about">
          {mode === "archive"
            ? t("Tasks will be hidden with this category. Restore it to bring them back. Focus history stays intact.",
              "المهام هتستخبى مع التصنيف وهترجع لما ترجّعه. سجل التركيز محفوظ.")
            : t("Focus history stays under the original category. Archived tasks stay archived.",
              "سجل التركيز هيفضل في التصنيف الأصلي والمهام المؤرشفة هتفضل في الأرشيف.")}
        </div>
      </div>
      {note}
    </Sheet>
  );
  const color = t("Color", "اللون");
  return (
    <Sheet
      key="edit"
      label={item ? t("Edit category", "عدّل التصنيف") : t("New category", "تصنيف جديد")}
      title={<TitleField label={t("Category name", "اسم التصنيف")} most={60} value={draft.name} onChange={(name) => set({ name })} />}
      close={close}
      footer={(
        <>
          {!item ? null : archived ? (
            <button type="button" className="btn" disabled={stale} onClick={() => finish(act.restore(), t("Category restored", "التصنيف رجع"))}>{t("Restore", "رجّع")}</button>
          ) : (
            <button type="button" className="btn" disabled={stale} onClick={() => setMode("archive")}>{t("Archive", "أرشفة")}…</button>
          )}
          {item ? <button type="button" className="btn" disabled={stale} onClick={() => setMode("remove")}>{t("Remove", "امسح")}…</button> : null}
          <span className="sp" />
          {cancel}
          <button type="button" className="btn p" data-sheet-submit disabled={stale} onClick={() => {
            const patch = act.save();
            if (!patch) return;
            if (item) screen.update(patch);
            else screen.commit({ ...patch, planView: "categories" }, `${t("Added", "اتضافت")}: ${draft.name.trim()}`);
            saved();
          }}>{t("Save", "احفظ")}</button>
        </>
      )}
    >
      <div className="form-body">
        <FormRow label={t("Icon", "الأيقونة")}>
          <div className="picks" role="group" aria-label={t("Icon", "الأيقونة")} style={{ ["--c" as string]: draft.color }}>
            {categoryIcons.map((key) => {
              const [Icon, en, ar] = symbols[key];
              return (
                <button key={key} type="button" className="ib" aria-pressed={draft.icon === key} aria-label={t(en, ar)} title={t(en, ar)} onClick={() => set({ icon: key })}>
                  <Icon className="i" />
                </button>
              );
            })}
          </div>
        </FormRow>
        <FormRow label={color}>
          <div className="picks colors" role="group" aria-label={color}>
            {categoryColors.map((value) => (
              <button key={value} type="button" aria-pressed={draft.color === value} aria-label={`${color} ${value}`} style={{ ["--c" as string]: value }} onClick={() => set({ color: value })}>
                {draft.color === value ? <Check className="i" /> : null}
              </button>
            ))}
            <input type="color" aria-label={t("Custom color", "لون مخصص")} title={t("Custom color", "لون مخصص")} value={draft.color} onChange={(event) => set({ color: event.target.value })} />
          </div>
        </FormRow>
        <label className="fr stack">
          <span className="sub">{t("Description (optional)", "الوصف (اختياري)")}</span>
          <textarea className="pu" rows={2} maxLength={400} dir="auto" value={draft.description ?? ""} onChange={(event) => set({ description: event.target.value })} />
        </label>
      </div>
      {note}
    </Sheet>
  );
}

export function CategoriesSheet({ screen, close }: { screen: MacScreen; close: () => void }) {
  const { data, t, locale } = screen;
  const active = activeCategories(data);
  const rows = [...active, ...(data.categories ?? []).filter((category) => category.status === "archived")];
  return (
    <Sheet
      title={t("Manage categories", "نظّم التصنيفات")}
      close={close}
      footer={(
        <>
          <button type="button" className="btn" onClick={() => screen.open({ kind: "category" })}><Plus className="i" />{t("New category", "تصنيف جديد")}</button>
          <span className="sp" />
          <button type="button" className="btn p" data-sheet-submit onClick={close}>{t("Done", "تمام")}</button>
        </>
      )}
    >
      <div className="form-body many cats" role="list">
        {rows.length ? null : <p className="sub none">{t("No categories yet.", "لسه مفيش تصنيفات.")}</p>}
        {rows.map((category) => {
          const open = data.tasks.filter((task) => task.categoryId === category.id && !task.archived && !task.done).length;
          const at = active.indexOf(category);
          const step = (by: number) => {
            const target = active[at + by];
            const label = by < 0 ? t("Move category up", "طلّع التصنيف لفوق") : t("Move category down", "نزّل التصنيف لتحت");
            return (
              <button type="button" className="ib" disabled={!target} aria-label={`${label} · ${category.name}`} title={label}
                onClick={() => screen.update(moveCategory(data, category.id, target!.id, currentTime()))}>
                {by < 0 ? <ArrowUp className="i" /> : <ArrowDown className="i" />}
              </button>
            );
          };
          return (
            <div key={category.id} role="listitem" className="li" data-category={category.id}>
              <CategoryMark category={category} />
              <span className="t line1" dir="auto" title={[category.name, category.description].filter(Boolean).join("\n")}>{categoryLabel(t, category)}</span>
              <span className="cap num">{open ? numerals(countText(open, locale, ["open", "open"], ["مهمة مفتوحة", "مهمتين مفتوحتين", "مفتوحة", "مفتوحة"]), locale) : null}</span>
              {at >= 0 ? <>{step(-1)}{step(1)}</> : (
                <button type="button" className="btn g" onClick={() => screen.commit(archiveCategory(data, category.id, false, currentTime()), t("Category restored", "التصنيف رجع"))}>
                  {t("Restore", "رجّع")}
                </button>
              )}
              <IconButton label={`${t("Edit category", "عدّل التصنيف")} · ${category.name}`} onClick={() => screen.open({ kind: "category", item: category })}><Pencil className="i" /></IconButton>
            </div>
          );
        })}
      </div>
    </Sheet>
  );
}
