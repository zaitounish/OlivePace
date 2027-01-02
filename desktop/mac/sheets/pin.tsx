import { useState } from "react";
import { Check, Pin, Search } from "lucide-react";
import { forToday, pinForToday } from "@/features/planning/planning";
import { currentTime } from "@/features/sync/clock-source";
import { localDay, nameOf, type Task } from "@/features/workspace/model";
import type { MacScreen } from "../shell";
import { fold } from "../smart/suggest";
import { dateText, minutesText, numerals, taskCount } from "../text";
import { Sheet } from "./sheet";

export function PinSheet({ screen, close, saved }: { screen: MacScreen; close: () => void; saved: () => void }) {
  const { data, t, locale, now } = screen;
  const day = localDay(now);
  const [query, setQuery] = useState("");
  const [ids, setIds] = useState<string[]>([]);
  const needle = fold(query);
  const candidates = data.tasks.filter((task) => !task.archived && !task.done && !forToday(task, day)
    && (!needle || fold(nameOf(task, locale)).includes(needle) || fold(task.title).includes(needle)));
  const selected = candidates.filter((task) => ids.includes(task.id)).map((task) => task.id);
  const later = candidates.filter((task) => !!task.date).sort((a, b) => a.date.localeCompare(b.date));
  const undated = candidates.filter((task) => !task.date);
  const toggle = (id: string) => setIds((prev) => prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]);
  const colorOf = (task: Task) => data.categories?.find((cat) => cat.id === task.categoryId)?.color ?? "var(--quiet)";
  const renderRow = (task: Task) => {
    const title = nameOf(task, locale);
    const on = ids.includes(task.id);
    return (
      <button key={task.id} type="button" role="option" aria-selected={on} className={`op pin-op${on ? " hi" : ""}`} onClick={() => toggle(task.id)}>
        <span className={`bx${on ? " on" : ""}`}>{on ? <Check className="i" /> : null}</span>
        <span className="cd" style={{ ["--c" as string]: colorOf(task) }} />
        <span className="l" dir="auto">{title}</span>
        {task.date ? <span className="cap num">{dateText(task.date, locale, { day: "numeric", month: "short" })}</span> : null}
        {task.minutes ? <span className="cap num">{minutesText(task.minutes, locale)}</span> : null}
      </button>
    );
  };
  return (
    <Sheet
      label={t("Choose tasks for today", "اختار مهام النهارده")}
      title={<span className="row" style={{ gap: 8 }}><Pin className="i" style={{ width: 18, height: 18, color: "var(--primary)" }} />{t("Choose tasks for today", "اختار مهام النهارده")}</span>}
      close={close}
      footer={(
        <>
          <span className="sp" />
          <button type="button" className="btn" onClick={close}>{t("Cancel", "إلغاء")}</button>
          <button type="button" className="btn p" data-sheet-submit disabled={!selected.length} onClick={() => {
            screen.commit({ tasks: pinForToday(data.tasks, selected, localDay(currentTime())) },
              t(`${taskCount(selected.length, locale)} pinned for today`, `اتثبّتت ${taskCount(selected.length, locale)} للنهارده`));
            saved();
          }}>
            {t("Pin for today", "ثبّت للنهارده")}{selected.length ? ` · ${numerals(selected.length, locale)}` : ""}
          </button>
        </>
      )}
    >
      <div className="form-body pin-body">
        <p className="sub pin-sub">
          {t("Pins last until midnight. Your deadlines stay the same.",
            "المهام هتفضل متثبّتة لحد نص الليل، ومواعيدها مش هتتغيّر.")}
        </p>
        <div className="q pin-search">
          <Search className="i" style={{ width: 14, height: 14 }} />
          <input
            type="search"
            role="searchbox"
            aria-label={t("Find a task", "دوّر على مهمة")}
            placeholder={t("Find a task", "دوّر على مهمة")}
            autoComplete="off"
            spellCheck={false}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        <div className="ls pin-list" role="listbox" aria-multiselectable="true" aria-label={t("Tasks", "المهام")}>
          {later.length ? (
            <div role="group" aria-label={t("Later", "بعدين")}>
              <h6>{t("Later", "بعدين")}</h6>
              {later.map(renderRow)}
            </div>
          ) : null}
          {undated.length ? (
            <div role="group" aria-label={t("No date", "من غير تاريخ")}>
              <h6>{t("No date", "من غير تاريخ")}</h6>
              {undated.map(renderRow)}
            </div>
          ) : null}
          {!candidates.length ? (
            <p className="sub pin-empty">
              {needle ? t("Nothing matches.", "مفيش حاجة مطابقة.") : t("No other open tasks to add.", "مفيش مهام مفتوحة تانية تضيفها.")}
            </p>
          ) : null}
        </div>
      </div>
    </Sheet>
  );
}
