import { useState } from "react";
import { Clock3, TriangleAlert } from "lucide-react";
import { useBlockDraft, type BlockPreset } from "../shared/features/planning/use-block-draft";
import { localDay, nameOf, type Block } from "@/features/workspace/model";
import { FormRow } from "../parts/form-row";
import { Segmented } from "../parts/segmented";
import type { MacScreen } from "../shell";
import { DateChoice, TaskChoice, TimeChoice } from "../smart/choices";
import { clockText, dateText, numerals } from "../text";
import { Sheet } from "./sheet";
import { TitleField } from "./title-field";

const clockOf = (ms: number) => new Date(ms).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

export function BlockSheet({ screen, item, close, saved }: { screen: MacScreen; item: Block; close: () => void; saved: () => void }) {
  const { data, t, locale, now } = screen;
  const { draft, set, presets, preset, setPreset, durationMinutes, validTime, overnight, problem, error, existing, stale, save, remove } = useBlockDraft(screen, item);
  const [confirm, setConfirm] = useState(false);
  const change = (next: Partial<typeof draft>) => { set(next); setConfirm(false); };
  const task = data.tasks.find((other) => other.id === draft.taskId);
  const moment = (label: string, ms: number, apply: (ms: number) => void) => {
    const at = (date: string, time: string) => apply(+new Date(`${date}T${time}`));
    return (
      <FormRow label={label}>
        <DateChoice locale={locale} align="end" label={label} must data={data} now={now} value={localDay(ms)} onChange={(date, time) => at(date, time ?? clockOf(ms))} />
        <TimeChoice locale={locale} align="end" label={label} now={now} value={clockOf(ms)} onChange={(time) => at(localDay(ms), time)} />
      </FormRow>
    );
  };
  return (
    <Sheet
      label={t("Time block", "فترة في التقويم")}
      title={<TitleField label={t("Block name", "اسم الفترة")} most={180} value={draft.title}
        placeholder={task ? nameOf(task, locale) : t("Name this block or choose a task", "سمّي الفترة أو اختار مهمة")}
        onChange={(title) => change({ title })} />}
      close={close}
      footer={(
        <>
          {existing ? (
            <button type="button" className={`btn${confirm ? " danger" : ""}`} disabled={stale} onClick={() => {
              if (!confirm) return setConfirm(true);
              const patch = remove();
              if (!patch) return;
              screen.commit(patch, t("Time block removed", "الفترة اتمسحت"));
              close();
            }}>{confirm ? t("Confirm removal", "أكّد المسح") : t("Remove", "امسح") + "…"}</button>
          ) : null}
          <span className="sp" />
          <button type="button" className="btn" onClick={close}>{t("Cancel", "إلغاء")}</button>
          <button type="button" className="btn p" data-sheet-submit disabled={stale} onClick={() => {
            const patch = save();
            if (!patch) return;
            if (existing) screen.update(patch);
            else screen.commit(patch, `${t("Added", "اتضافت")}: ${draft.title.trim() || nameOf(data.tasks.find((task) => task.id === draft.taskId)!, locale)}`);
            saved();
          }}>{t("Save", "احفظ")}</button>
        </>
      )}
    >
      <div className="form-body">
        <FormRow label={t("Task", "المهمة")}>
          <TaskChoice locale={locale} align="end" data={data} now={now} all none={t("None", "مفيش")} value={draft.taskId ?? null} onChange={(id) => change({ taskId: id ?? undefined })} />
        </FormRow>
        {moment(t("Starts", "البداية"), draft.from, (from) => change({ from }))}
        <FormRow label={t("Duration", "المدة")}>
          <Segmented
            label={t("Duration", "المدة")}
            value={String(preset)}
            options={[
              ...presets.map((minutes) => ({ value: String(minutes), label: numerals(t(`${minutes} min`, `${minutes} د`), locale) })),
              { value: "", label: t("Custom", "مخصص") },
            ]}
            onChange={(value) => { setPreset((value ? Number(value) : "") as BlockPreset); setConfirm(false); }}
          />
        </FormRow>
        {preset === "" ? moment(t("Ends", "النهاية"), draft.to, (to) => change({ to })) : null}
        {validTime ? (
          <div className="fr dur-preview" role="status">
            <Clock3 className="i" />
            <span className="num">
              {numerals(t(`${Math.round(durationMinutes)} min`, `${Math.round(durationMinutes)} دقيقة`), locale)}
              {" · "}
              {t("Ends at", "هتخلص")}{" "}
              <bdi>{overnight ? `${dateText(localDay(draft.to), locale, { day: "numeric", month: "short" })} ` : ""}{clockText(draft.to, locale)}</bdi>
            </span>
          </div>
        ) : null}
      </div>
      {stale || error ? (
        <div className="note w" role="alert">
          <TriangleAlert className="i" />
          {stale ? t("This block changed on another device. Reopen it to review.", "الفترة اتغيّرت على جهاز تاني. افتحها تاني للمراجعة.")
            : problem === "time" ? t("Choose an end after the start.", "اختار نهاية بعد البداية.")
            : t("Enter a name or select an available task.", "سمّي الفترة أو اختار مهمة متاحة.")}
        </div>
      ) : null}
    </Sheet>
  );
}
