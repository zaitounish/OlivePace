import { useState } from "react";
import { Check, Target, TriangleAlert, X } from "lucide-react";
import { categoryColors } from "@/features/planning/categories";
import { symbols } from "../shared/features/planning/category-symbols";
import { useTaskDraft } from "../shared/features/planning/use-task-draft";
import { categoryIcons, localDay, nameOf, shiftDay, type Task } from "@/features/workspace/model";
import { FormRow } from "../parts/form-row";
import { Segmented } from "../parts/segmented";
import { Switch } from "../parts/switch";
import type { MacScreen } from "../shell";
import { CategoryChoice, DateChoice, habitIcons, LengthChoice, LinksChoice, ParentChoice, RepeatChoice, TimeChoice } from "../smart/choices";
import { problemText } from "../smart/use-entry";
import { numerals } from "../text";
import { Sheet } from "./sheet";
import { TitleField } from "./title-field";

export function TaskSheet({ screen, item, idea, close, saved }: { screen: MacScreen; item: Task; idea?: string; close: () => void; saved: () => void }) {
  const { data, t, locale, now } = screen;
  const { fields, set, problem, existing, conflict, category, isNewCategory, inheritedLinks, parents, focused, save, archive } = useTaskDraft(screen, item, idea);
  const [confirm, setConfirm] = useState(false);
  const shared = { locale, align: "end" as const };
  const today = localDay(now);
  const tomorrow = shiftDay(today, 1);
  const names = { queue: t("In focus queue", "في طابور التركيز"), priority: t("Priority", "الأولوية") };
  const links = [...data.goals, ...data.habits].filter((link) => fields.links.includes(link.id));
  const inheritedCount = new Set([...inheritedLinks.goals, ...inheritedLinks.habits]).size;
  const colorLabel = t("Color", "اللون");
  return (
    <Sheet
      label={existing ? t("Edit task", "عدّل المهمة") : t("Add a task", "ضيف مهمة")}
      title={<TitleField label={t("Task name", "اسم المهمة")} most={180} value={fields.title} onChange={(title) => set({ title })} />}
      close={close}
      footer={(
        <>
          {existing ? (
            <button type="button" className={`btn${confirm ? " danger" : ""}`} onClick={() => {
              if (!confirm) return setConfirm(true);
              const patch = archive();
              if (!patch) return;
              screen.commit(patch, t("Task archived", "المهمة اتأرشفت"));
              close();
            }}>{confirm ? t("Confirm archive", "أكّد الأرشفة") : t("Archive", "أرشفة") + "…"}</button>
          ) : null}
          <span className="sp" />
          <button type="button" className="btn" onClick={close}>{t("Cancel", "إلغاء")}</button>
          <button type="button" className="btn p" data-sheet-submit onClick={() => {
            const patch = save();
            if (!patch) return;
            if (existing) screen.update(patch);
            else screen.commit(patch, `${t("Added", "اتضافت")}: ${fields.title.trim()}`);
            saved();
          }}>{t("Save", "احفظ")}</button>
        </>
      )}
    >
      <div className="form-body">
        <FormRow label={t("Category", "التصنيف")}>
          <CategoryChoice {...shared} data={data} now={now} none value={category?.id ?? (fields.category ? undefined : "")}
            pending={category ? undefined : fields.category || undefined}
            onChange={(id) => set({ category: data.categories?.find((other) => other.id === id)?.name ?? "" })} create={(name) => set({ category: name })} />
        </FormRow>
        {isNewCategory ? (
          <div className="fr stack new-cat-style">
            <span className="cap">{t("New category · color and icon", "تصنيف جديد · اللون والأيقونة")}</span>
            <div className="row wrap" style={{ gap: 10 }}>
              <div className="picks" role="group" aria-label={t("Icon", "الأيقونة")} style={{ ["--c" as string]: fields.categoryStyle.color }}>
                {categoryIcons.map((key) => {
                  const [Glyph, en, ar] = symbols[key];
                  return (
                    <button key={key} type="button" className="ib" aria-pressed={fields.categoryStyle.icon === key} aria-label={t(en, ar)} title={t(en, ar)}
                      onClick={() => set({ categoryStyle: { ...fields.categoryStyle, icon: key } })}>
                      <Glyph className="i" />
                    </button>
                  );
                })}
              </div>
              <div className="picks colors" role="group" aria-label={colorLabel}>
                {categoryColors.map((value) => (
                  <button key={value} type="button" aria-pressed={fields.categoryStyle.color === value} aria-label={`${colorLabel} ${value}`}
                    style={{ ["--c" as string]: value }} onClick={() => set({ categoryStyle: { ...fields.categoryStyle, color: value } })}>
                    {fields.categoryStyle.color === value ? <Check className="i" /> : null}
                  </button>
                ))}
                <input type="color" aria-label={t("Custom color", "لون مخصص")} title={t("Custom color", "لون مخصص")}
                  value={fields.categoryStyle.color} onChange={(event) => set({ categoryStyle: { ...fields.categoryStyle, color: event.target.value } })} />
              </div>
            </div>
          </div>
        ) : null}
        <FormRow label={t("Due", "ميعاد")}>
          <div className="quick-dates" role="group" aria-label={t("Due", "ميعاد")}>
            <button type="button" className="chip" aria-pressed={fields.date === today} onClick={() => set({ date: today })}>{t("Today", "النهارده")}</button>
            <button type="button" className="chip" aria-pressed={fields.date === tomorrow} onClick={() => set({ date: tomorrow })}>{t("Tomorrow", "بكرة")}</button>
            <button type="button" className="chip" disabled={!!fields.repeat} aria-pressed={!fields.date} onClick={() => set({ date: "", dueTime: "" })}>{t("No date", "من غير تاريخ")}</button>
            <DateChoice {...shared} data={data} now={now} value={fields.date}
              onChange={(date, time) => set({ date, dueTime: date ? time ?? fields.dueTime : "" })} />
            {fields.date || fields.dueTime ? (
              <TimeChoice {...shared} label={t("Due time", "الوقت")} now={now} none value={fields.dueTime}
                onChange={(dueTime) => set({ dueTime, date: fields.date || localDay(now) })} />
            ) : null}
          </div>
        </FormRow>
        <FormRow label={t("Estimate", "المدة")}>
          <LengthChoice {...shared} label={t("Estimate", "المدة")} data={data} title={fields.title} none most={100_000} value={fields.minutes} onChange={(minutes) => set({ minutes })} />
          {focused ? <span className="cap">{numerals(t(`${focused} min focused`, `${focused} د تركيز`), locale)}</span> : null}
        </FormRow>
        <FormRow label={names.priority}>
          <Segmented label={names.priority} value={String(fields.priority)}
            options={[t("Low", "قليلة"), t("Medium", "متوسطة"), t("High", "عالية")].map((label, value) => ({ value: String(value), label }))}
            onChange={(value) => set({ priority: Number(value) })} />
        </FormRow>
        {item.template ? null : (
          <FormRow label={t("Repeat", "التكرار")}>
            <RepeatChoice {...shared} value={fields.repeat ?? null}
              onChange={(repeat) => set({ repeat: repeat ?? undefined, date: fields.date || (repeat ? localDay(now) : "") })} />
          </FormRow>
        )}
        <FormRow label={names.queue}><Switch label={names.queue} on={fields.queued} onChange={(queued) => set({ queued })} /></FormRow>
        {parents.length ? (
          <FormRow label={t("Parent task", "المهمة الأساسية")}>
            <ParentChoice {...shared} tasks={parents} value={fields.parent} onChange={(parent) => set({ parent })} />
          </FormRow>
        ) : null}
        <div className="fr stack link-section">
          <div className="row">
            <span className="sub">{t("Part of", "جزء من")}</span>
            <span className="sp" />
            <LinksChoice {...shared} data={data} values={fields.links} inherited={inheritedLinks} onChange={(ids) => set({ links: ids })}
              button={<span className="btn g">{t("Edit links", "عدّل الروابط")}</span>} />
          </div>
          {links.length ? (
            <div className="selection-chips">
              {links.map((link) => {
                const isGoal = data.goals.some((goal) => goal.id === link.id);
                const Glyph = isGoal ? Target : habitIcons[data.habits.findIndex((habit) => habit.id === link.id) % habitIcons.length]!;
                const via = isGoal ? inheritedLinks.goals.includes(link.id) : inheritedLinks.habits.includes(link.id);
                const text = nameOf(link, locale);
                return (
                  <button key={link.id} type="button" className="chip set" aria-label={`${t("Unlink ", "شيل الربط من ")}${text}`} title={text}
                    onClick={() => set({ links: fields.links.filter((id) => id !== link.id) })}>
                    <Glyph className="i" />
                    <span className="name" dir="auto">{text}</span>
                    {via ? <span className="via">{t("Via category", "من التصنيف")}</span> : null}
                    <span className="x" aria-hidden="true"><X className="i" /></span>
                  </button>
                );
              })}
            </div>
          ) : inheritedCount ? (
            <span className="cap">{numerals(t(`${inheritedCount} linked via category`, `${inheritedCount} مرتبطة من التصنيف`), locale)}</span>
          ) : null}
        </div>
      </div>
      {conflict || problem ? (
        <div className="note w" role={conflict ? undefined : "alert"}>
          <TriangleAlert className="i" />
          {conflict || (problem === "date" ? t("A task that repeats needs a date.", "المهمة اللي بتتكرر لازم يكون ليها تاريخ.") : problemText(problem!, locale))}
        </div>
      ) : null}
    </Sheet>
  );
}
