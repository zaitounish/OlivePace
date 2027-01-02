import { useState } from "react";
import { Check, Flag, Target, TriangleAlert, X } from "lucide-react";
import { useGoalDraft } from "../shared/features/progress/use-goal-draft";
import { nameOf, type Goal } from "@/features/workspace/model";
import { FormRow } from "../parts/form-row";
import type { MacScreen } from "../shell";
import { DateChoice } from "../smart/choices";
import { problemText } from "../smart/use-entry";
import { numerals } from "../text";
import { LinkSection } from "./links";
import { Sheet } from "./sheet";
import { TitleField } from "./title-field";

export function GoalSheet({ screen, item, links, close, saved }: { screen: MacScreen; item: Goal; links?: string[]; close: () => void; saved: () => void }) {
  const { data, t, locale, now } = screen;
  const { draft, set, rename, drop, append, error, staleCategories, existing, conflict, save } = useGoalDraft(screen, item, links, item.categoryIds);
  const [typed, setTyped] = useState("");
  const add = () => {
    if (!typed.trim()) return;
    append(typed.trim());
    setTyped("");
  };
  return (
    <Sheet
      label={existing ? t("Edit goal", "عدّل الهدف") : t("Add a goal", "ضيف هدف")}
      title={<TitleField label={t("Goal name", "اسم الهدف")} most={140} value={draft.title} onChange={(title) => set({ title })} />}
      close={close}
      footer={(
        <>
          <span className="sp" />
          <button type="button" className="btn" onClick={close}>{t("Cancel", "إلغاء")}</button>
          <button type="button" className="btn p" data-sheet-submit disabled={staleCategories} onClick={() => {
            // A milestone still in the field counts too.
            const patch = save(typed);
            if (!patch) return;
            if (existing) screen.update(patch);
            else screen.commit(patch, `${t("Added", "اتضافت")}: ${draft.title.trim()}`);
            saved();
          }}>{t("Save", "احفظ")}</button>
        </>
      )}
    >
      <div className="form-body">
        <FormRow label={t("Target date", "تاريخ الهدف")}>
          <DateChoice locale={locale} align="end" label={t("Target date", "تاريخ الهدف")} data={data} now={now} value={draft.due} onChange={(due) => set({ due })} />
        </FormRow>
        <LinkSection
          kind="goals"
          data={data}
          locale={locale}
          taskIds={draft.links}
          categoryIds={draft.categoryIds}
          staleCategories={staleCategories}
          onTasks={(next) => set({ links: next })}
          onCategories={(categoryIds) => set({ categoryIds })}
        />
        <div className="fr stack milestone-section">
          <div className="row" style={{ gap: 6 }}>
            <Flag className="i" style={{ width: 14, height: 14, color: "var(--primary)" }} />
            <span className="sub">{t("Milestones (optional)", "مراحل الهدف (اختياري)")}</span>
          </div>
          <p className="cap milestone-explain">
            {t("A milestone is a checkpoint you mark complete, like finishing a first draft.",
              "المرحلة خطوة بتعلّم عليها لما تخلصها، زي إنك تكتب أول مسودة.")}
          </p>
          <div className="many steps">
            {draft.milestones.map((step, index) => (
              <div key={step.id} className="li">
                <span className="cap num step-index">{numerals(index + 1, locale)}</span>
                <span className={`ck${step.done ? " on" : ""}`}>{step.done ? <Check className="i" /> : null}</span>
                <input className="t" aria-label={t("Milestone", "مرحلة")} maxLength={120} dir="auto" value={nameOf(step, locale)} onChange={(event) => rename(step.id, event.target.value)} />
                <button type="button" className="ib" aria-label={`${t("Remove milestone", "امسح المرحلة")} · ${nameOf(step, locale)}`} onClick={() => drop(step.id)}><X className="i" /></button>
              </div>
            ))}
            <div className="li add">
              <span className="cap num step-index">{numerals(draft.milestones.length + 1, locale)}</span>
              <span className="ck" />
              <input className="t" name="milestone" aria-label={t("Add milestone", "ضيف مرحلة")} placeholder={t("Add milestone", "ضيف مرحلة")} maxLength={120} dir="auto" value={typed}
                onChange={(event) => setTyped(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key !== "Enter" || event.metaKey || event.nativeEvent.isComposing) return;
                  event.preventDefault();
                  add();
                }} />
            </div>
          </div>
          <p className="cap row milestone-rule" role="status">
            <Target className="i" />
            <span>
              {draft.milestones.length
                ? t("Each milestone is an equal part of your progress. Linked tasks stay connected without adding extra progress.",
                  "كل مرحلة ليها نفس النسبة من الهدف. المهام هتفضل مرتبطة من غير ما تزود النسبة تاني.")
                : t("With milestones, each checkpoint counts equally. Otherwise, progress follows completed linked tasks. With neither, you mark the goal complete.",
                  "لو ضفت مراحل، التقدّم بيتحسب بالمراحل. غير كده بيتحسب بالمهام المرتبطة اللي خلصتها. لو مفيش، علّم على الهدف بنفسك.")}
            </span>
          </p>
        </div>
      </div>
      {conflict || (error && !staleCategories) ? (
        <div className="note w" role={conflict ? undefined : "alert"}><TriangleAlert className="i" />{conflict || problemText("name", locale)}</div>
      ) : null}
    </Sheet>
  );
}
