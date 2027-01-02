import { useState } from "react";
import { CalendarDays, Minus, Plus, TriangleAlert } from "lucide-react";
import { useHabitDraft } from "../shared/features/progress/use-habit-draft";
import type { Habit } from "@/features/workspace/model";
import { Segmented } from "../parts/segmented";
import { FormRow } from "../parts/form-row";
import type { MacScreen } from "../shell";
import { DayChips } from "../smart/chips";
import { numerals } from "../text";
import { LinkSection } from "./links";
import { Sheet } from "./sheet";
import { TitleField } from "./title-field";

function Stepper({ label, value, min, max, onChange }: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
}) {
  return (
    <div className="pu stepper">
      <button type="button" aria-label={`− ${label}`} disabled={value <= min} onClick={() => onChange(Math.max(min, value - 1))}>
        <Minus className="i" />
      </button>
      <input
        type="number"
        inputMode="numeric"
        aria-label={label}
        min={min}
        max={Math.max(min, max)}
        value={value || ""}
        onChange={(event) => {
          const raw = Math.trunc(Number(event.target.value));
          onChange(Number.isFinite(raw) ? Math.min(max, Math.max(0, raw)) : 0);
        }}
      />
      <button type="button" aria-label={`+ ${label}`} disabled={value >= max} onClick={() => onChange(Math.min(max, Math.max(min, value + 1)))}>
        <Plus className="i" />
      </button>
    </div>
  );
}

export function HabitSheet({ screen, item, links, close, saved }: { screen: MacScreen; item: Habit; links?: string[]; close: () => void; saved: () => void }) {
  const { data, t, locale, now } = screen;
  const { draft, set, problem, error, existing, conflict, limit, staleCategories, valid, samplePeriod, scheduleChanged, save, archive } = useHabitDraft(screen, item, links);
  const [confirm, setConfirm] = useState(false);
  const period = draft.period ?? "week";
  const weekly = period === "week";
  const change = (next: Partial<typeof draft>) => { set(next); setConfirm(false); };
  const targetLabel = period === "month" ? t("Days per month", "أيام في الشهر") : weekly ? t("Days per week", "أيام في الأسبوع") : t("Target days", "الأيام المطلوبة");
  return (
    <Sheet
      label={existing ? t("Edit habit", "عدّل العادة") : t("Add a habit", "ضيف عادة")}
      title={<TitleField label={t("Habit name", "اسم العادة")} most={120} value={draft.title} onChange={(title) => change({ title })} />}
      close={close}
      footer={(
        <>
          {existing && !item.archived ? (
            <button type="button" className={`btn${confirm ? " danger" : ""}`} onClick={() => {
              if (!confirm) return setConfirm(true);
              const patch = archive();
              if (!patch) return;
              screen.commit(patch, t("Habit archived", "العادة اتأرشفت"));
              close();
            }}>{confirm ? t("Confirm archive", "أكّد الأرشفة") : t("Archive", "أرشفة") + "…"}</button>
          ) : null}
          <span className="sp" />
          <button type="button" className="btn" onClick={close}>{t("Cancel", "إلغاء")}</button>
          <button type="button" className="btn p" data-sheet-submit disabled={!valid || staleCategories} onClick={() => {
            const patch = save();
            if (!patch) return;
            if (existing) screen.update(patch);
            else screen.commit(patch, `${t("Added", "اتضافت")}: ${draft.title.trim()}`);
            saved();
          }}>{t("Save", "احفظ")}</button>
        </>
      )}
    >
      <div className="form-body">
        <FormRow label={t("Repeat", "التكرار")}>
          <Segmented label={t("Repeat", "التكرار")} value={period}
            options={[{ value: "week", label: t("Weekly", "أسبوعي") }, { value: "month", label: t("Monthly", "شهري") }, { value: "custom", label: t("Custom", "مخصص") }]}
            onChange={(next) => change({ period: next, every: next === "custom" ? draft.every ?? item.every ?? 14 : undefined })} />
        </FormRow>
        {period === "custom" ? (
          <FormRow label={t("Every (days)", "كل كام يوم")}>
            <Stepper label={t("Every (days)", "كل كام يوم")} value={draft.every ?? 14} min={1} max={3650}
              onChange={(every) => change({ every })} />
          </FormRow>
        ) : null}
        <FormRow label={targetLabel}>
          <Stepper label={targetLabel} value={draft.target} min={1} max={limit || 1}
            onChange={(target) => change({ target })} />
        </FormRow>
        <div className="fr stack day-row-sheet">
          <div className="row">
            <span className="sub">{t("Scheduled days", "الأيام المحددة")}</span>
            <span className="sp" />
            <button type="button" className="btn g" aria-pressed={draft.days.length === 7}
              onClick={() => change({ days: [0, 1, 2, 3, 4, 5, 6] })}>
              {t("Any day", "أي يوم")}
            </button>
          </div>
          <DayChips days={draft.days} locale={locale} weekLocale={data.weekLocale ?? locale} now={now} onChange={(days) => change({ days })} />
        </div>
        {samplePeriod && samplePeriod.target < draft.target ? (
          <div className="fr note hint-line" role="status">
            <CalendarDays className="i" />
            <span>{t("Available days this period", "الأيام المتاحة الفترة دي")} · {numerals(samplePeriod.target, locale)}</span>
          </div>
        ) : null}
        {scheduleChanged ? (
          <div className="fr cap hint-line">
            {t("Changes start today. Earlier results stay the same.", "التعديل من النهارده. النتايج القديمة هتفضل زي ما هي.")}
          </div>
        ) : null}
        <LinkSection
          kind="habits"
          data={data}
          locale={locale}
          taskIds={draft.links}
          categoryIds={draft.categoryIds}
          staleCategories={staleCategories}
          onTasks={(next) => change({ links: next })}
          onCategories={(categoryIds) => change({ categoryIds })}
        />
      </div>
      {confirm && !conflict ? (
        <div className="note" role="status">
          {t("This pauses new check-ins. Your history and task links stay available when you restore the habit.",
            "هنوقّف التسجيلات الجديدة. السجل والمهام المرتبطة هيفضلوا موجودين لما ترجّع العادة.")}
        </div>
      ) : null}
      {conflict || (error && problem !== "category") ? (
        <div className="note w" role={conflict ? undefined : "alert"}>
          <TriangleAlert className="i" />
          {conflict || (problem === "days" ? t("Choose at least one day.", "اختار يوم واحد على الأقل.")
            : problem === "every" ? t("Choose between 1 and 3,650 days.", "اختار من يوم لـ ٣٦٥٠ يوم.")
            : problem === "name" ? t("Give it a name first.", "اكتب اسم الأول.")
            : t("Check the target and repeat period.", "راجع الهدف وفترة التكرار."))}
        </div>
      ) : null}
    </Sheet>
  );
}
