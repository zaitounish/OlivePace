import { useState } from "react";
import { Scissors, X } from "lucide-react";
import { assignCategory } from "@/features/planning/categories";
import type { Interval } from "@/features/focus/clock";
import { useHistoryDraft } from "../shared/features/focus/use-history-draft";
import { localDay, type Entry, type Screen } from "@/features/workspace/model";
import { FormRow } from "../parts/form-row";
import { ActivityChoice, CategoryChoice, DateChoice, RatingChoice, TaskChoice } from "../smart/choices";
import { Sheet } from "./sheet";

function clockValue(ms: number) {
  return Number.isFinite(ms) ? new Date(ms).toLocaleTimeString("en-GB") : "";
}

// Seconds are kept, so opening and saving a session never moves its edges.
function Moment({ screen, value, label, onChange }: { screen: Screen; value: number; label: string; onChange: (ms: number) => void }) {
  const { data, now, locale } = screen;
  const day = Number.isFinite(value) ? localDay(value) : localDay(now);
  const [time, setTime] = useState(clockValue(value));
  const change = (date: string, at: string) => {
    setTime(at);
    onChange(at ? +new Date(`${date}T${at}`) : NaN);
  };
  return (
    <FormRow label={label}>
      <DateChoice locale={locale} data={data} now={now} value={day} align="end" onChange={(date, at) => change(date || localDay(now), at ?? time)} />
      <input type="time" className="pu num" step="1" required aria-label={label} value={time} onChange={(event) => change(day, event.target.value)} />
    </FormRow>
  );
}

export function SessionSheet({ screen, entry, close, saved = close }: { screen: Screen; entry: Entry; close: () => void; saved?: () => void }) {
  const { t, locale, data, now } = screen;
  const { rows, apply, chooseTask, split, drop, error, existing, conflict, save, remove } = useHistoryDraft(screen, entry);
  // Splitting and removing rows must not carry one row's typing over to another.
  const [version, setVersion] = useState(0);
  const [note, setNote] = useState(entry.note ?? "");
  const [activity, setActivity] = useState(entry.activity ?? "");
  const [rating, setRating] = useState(entry.rating ?? 0);
  const [confirm, setConfirm] = useState(false);
  const activities = [...new Set([data.defaults ?? data.profile, ...data.profiles, ...data.history].map((item) => item.activity))].filter((name): name is string => !!name);
  const part = (row: Interval, index: number) => (
    <fieldset key={`${version}-${index}`} className="part">
      <FormRow label={t("Task", "المهمة")}>
        <TaskChoice locale={locale} data={data} now={now} align="end" none={t("Unassigned", "من غير مهمة")} all value={row.taskId}
          onChange={(id) => chooseTask(index, id)} />
      </FormRow>
      <FormRow label={t("Recorded category", "التصنيف المسجّل")}>
        <CategoryChoice locale={locale} data={data} now={now} align="end" value={row.categoryId ?? (row.category ? undefined : "")} pending={row.categoryId ? undefined : row.category} none
          onChange={(id) => apply(index, assignCategory(data.categories?.find((item) => item.id === id)))} />
      </FormRow>
      <Moment screen={screen} label={t("From", "من")} value={row.from} onChange={(from) => apply(index, { from })} />
      <Moment screen={screen} label={t("To", "لحد")} value={row.to} onChange={(to) => apply(index, { to })} />
      <div className="row acts">
        <button type="button" className="btn g" disabled={!(row.to - row.from >= 2000)} onClick={() => { split(index); setVersion(version + 1); }}>
          <Scissors className="i" />{t("Split interval", "قسّم الفترة")}
        </button>
        {rows.length > 1 ? (
          <button type="button" className="btn g danger" onClick={() => { drop(index); setVersion(version + 1); }}>
            <X className="i" />{t("Remove", "امسح")}
          </button>
        ) : null}
      </div>
    </fieldset>
  );
  return (
    <Sheet
      title={existing ? t("Edit focus session", "عدّل الجلسة") : t("Log focus time", "سجّل وقت تركيز")}
      close={close}
      footer={(
        <>
          {existing ? (
            <button type="button" className="btn danger" onClick={() => {
              if (!confirm) return setConfirm(true);
              if (remove()) close();
            }}>{confirm ? t("Confirm removal", "أكّد المسح") : t("Remove session", "امسح الجلسة")}</button>
          ) : null}
          <span className="sp" />
          <button type="button" className="btn" onClick={close}>{t("Cancel", "إلغاء")}</button>
          <button type="button" className="btn p" data-sheet-submit onClick={() => { if (save({ note, activity, rating })) saved(); }}>{t("Save", "احفظ")}</button>
        </>
      )}
    >
      <div className="form-body">
        {rows.map(part)}
        <FormRow label={t("Activity category", "تصنيف النشاط")}>
          <ActivityChoice locale={locale} align="end" label={t("Activity category", "تصنيف النشاط")} activities={activities} value={activity} onChange={setActivity} />
        </FormRow>
        <FormRow label={t("Focus quality", "جودة التركيز")}>
          <RatingChoice locale={locale} align="end" value={rating} onChange={setRating} />
        </FormRow>
        <label className="fr stack">
          <span className="sub">{t("Next step or note", "الخطوة الجاية أو ملاحظة")}</span>
          <textarea className="pu" rows={3} maxLength={1000} dir="auto" value={note} onChange={(event) => setNote(event.target.value)} />
        </label>
        {conflict || error ? <div className="note w" role={conflict ? undefined : "alert"}>{conflict || error}</div> : null}
      </div>
    </Sheet>
  );
}
