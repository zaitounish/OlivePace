import { useLayoutEffect, useRef, useState } from "react";
import { useProfileDraft } from "../shared/features/focus/use-profile-draft";
import { currentTime } from "@/features/sync/clock-source";
import type { Profile, Screen } from "@/features/workspace/model";
import { FormRow } from "../parts/form-row";
import { Segmented } from "../parts/segmented";
import { Switch } from "../parts/switch";
import { SceneChoice } from "../scenes/choice";
import { keepProfileLook, keepSessionLook, liveLook, profileLook, syncedFor, type Look, type SceneId } from "../scenes/scenes";
import { useTryScene } from "../scenes/use-scene";
import { ActivityChoice, AmbientChoice, LengthChoice, ProfileChoice, RoundsChoice } from "../smart/choices";
import { Sheet } from "./sheet";

type Fields = Pick<Profile, "duration" | "short" | "long" | "rounds" | "activity" | "autoFocus" | "autoBreak">;

// The colour field needs a real value even while the theme decides.
export function Tint({ value, label, onChange }: { value: string; label: string; onChange: (value: string) => void }) {
  const field = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    const canvas = document.createElement("canvas").getContext("2d");
    if (!field.current) return;
    if (value || !canvas) field.current.value = value;
    else {
      canvas.fillStyle = getComputedStyle(field.current).color;
      field.current.value = canvas.fillStyle;
    }
  });
  return <input ref={field} type="color" aria-label={label} defaultValue={value || undefined} onChange={(event) => onChange(event.target.value)} />;
}

export function ProfileSheet({ screen, close, previewFailed }: { screen: Screen; previewFailed?: boolean; close: () => void }) {
  const { t, locale, data } = screen;
  const { initial, draft, set, choice, choose, setScope, current, duration, stale, save } = useProfileDraft(screen);
  const [typed, setTyped] = useState<Partial<Fields>>({});
  const [picked, setPicked] = useState<Look | null>(null);
  const [preview, setPreview] = useState<SceneId | null>(null);
  const read = <K extends keyof Fields>(key: K): Fields[K] => typed[key]
    ?? (key === "duration" && current && duration && choice === initial.id ? duration as Fields[K] : draft[key]);
  const write = (change: Partial<Fields>) => setTyped({ ...typed, ...change });
  const fields: Fields = {
    duration: read("duration"), short: read("short"), long: read("long"), rounds: read("rounds"),
    activity: read("activity"), autoFocus: read("autoFocus"), autoBreak: read("autoBreak"),
  };
  const mode = current && data.clock ? data.clock.mode : draft.mode;
  const named = choice !== "default" && !current;
  const activities = [...new Set([data.defaults ?? data.profile, ...data.profiles, ...data.history].map((item) => item.activity))].filter((name): name is string => !!name);
  const lengths = [["duration", t("Focus", "تركيز")], ["short", t("Short break", "راحة قصيرة")], ["long", t("Long break", "راحة طويلة")]] as const;
  const pick = (id: string, title = "") => {
    choose(id);
    if (!id) set((now) => ({ ...now, title }));
    setPicked(null);
    setTyped({});
  };
  const now = currentTime();
  const look = picked ?? (choice === initial.id && draft.background === initial.background ? liveLook(data, now) : profileLook(draft, now));
  useTryScene(preview ?? look.scene);
  const paint = (next: Look) => {
    setPicked(next);
    // A new profile gets its id here, so that its picture is kept under the same one.
    set((old) => ({ ...old, id: old.id || crypto.randomUUID(), background: next.follow ? old.background : syncedFor(next.scene) }));
  };
  const apply = () => {
    if (!save(fields)) return;
    if (picked && current) keepSessionLook(picked, draft.background);
    else if (picked) keepProfileLook(data, draft.id, picked, draft.background);
    close();
  };
  const activity = t("Activity category", "تصنيف النشاط");
  const tint = t("Timer digit tint", "درجة لون أرقام المؤقت");
  return (
    <Sheet
      title={t("Profile and appearance", "البروفايل والشكل")}
      close={close}
      footer={(
        <>
          <span className="sp" />
          <button type="button" className="btn" onClick={close}>{t("Cancel", "إلغاء")}</button>
          <button type="button" className="btn p" data-sheet-submit disabled={stale || !draft.title.trim()} onClick={apply}>{t("Apply", "طبّق")}</button>
        </>
      )}
    >
      <div className="form-body">
        <FormRow label={t("Change", "غيّر")}>
          <Segmented label={t("Change", "غيّر")} value={current ? "session" : "profile"}
            options={[{ value: "profile", label: t("Profile", "بروفايل") }, { value: "session", label: data.clock ? t("This session", "الجلسة دي") : t("Next session", "الجلسة الجاية") }]}
            onChange={(scope) => { setScope(scope); setTyped({}); }} />
        </FormRow>
        <FormRow label={t("Activity profile", "بروفايل النشاط")}>
          <ProfileChoice locale={locale} data={data} align="end" value={choice} title={draft.title} onChange={pick} create={current ? undefined : (name) => pick("", name)} />
        </FormRow>
        {named ? (
          <FormRow label={t("Profile name", "اسم البروفايل")}>
            <input className="pu text" maxLength={80} required dir="auto" aria-label={t("Profile name", "اسم البروفايل")} value={draft.title}
              onChange={(event) => set({ ...draft, title: event.target.value })} />
          </FormRow>
        ) : null}
        <FormRow label={activity}>
          <ActivityChoice locale={locale} align="end" label={activity} activities={activities} value={fields.activity} onChange={(next) => write({ activity: next })} />
        </FormRow>
        <FormRow label={t("Mode", "الطريقة")}>
          <Segmented label={t("Mode", "الطريقة")} value={mode} options={([
            ["pomodoro", t("Pomodoro", "بومودورو")], ["stopwatch", t("Stopwatch", "ساعة إيقاف")], ["flowtime", t("Flowtime", "تدفّق")],
          ] as const).map(([value, label]) => ({ value, label, disabled: !!data.clock && current }))} onChange={(next) => set({ ...draft, mode: next })} />
        </FormRow>
        {lengths.map(([key, label]) => (
          <FormRow key={key} label={label}>
            <LengthChoice locale={locale} data={data} align="end" label={label} value={fields[key]} onChange={(minutes) => write({ [key]: minutes })} />
          </FormRow>
        ))}
        <FormRow label={t("Rounds before a long break", "الجولات قبل الراحة الطويلة")}>
          <RoundsChoice locale={locale} align="end" value={fields.rounds} onChange={(rounds) => write({ rounds })} />
        </FormRow>
        <FormRow label={t("Start breaks automatically", "ابدأ الراحة تلقائي")}>
          <Switch label={t("Start breaks automatically", "ابدأ الراحة تلقائي")} on={fields.autoBreak} onChange={(autoBreak) => write({ autoBreak })} />
        </FormRow>
        <FormRow label={t("Restart focus after breaks", "ابدأ التركيز بعد الراحة")}>
          <Switch label={t("Restart focus after breaks", "ابدأ التركيز بعد الراحة")} on={fields.autoFocus} onChange={(autoFocus) => write({ autoFocus })} />
        </FormRow>
        <FormRow label={t("Timer style", "شكل المؤقت")}>
          <Segmented label={t("Timer style", "شكل المؤقت")} value={draft.style} options={[
            { value: "circular", label: t("Circular", "دايرة") }, { value: "digital", label: t("Digital", "رقمي") },
            { value: "minimal", label: t("Minimal", "بسيط") }, { value: "bar", label: t("Progress bar", "شريط تقدّم") },
          ]} onChange={(style) => set({ ...draft, style })} />
        </FormRow>
        <FormRow label={t("Background", "الخلفية")}>
          <SceneChoice previewFailed={previewFailed} locale={locale} t={t} scene={look.scene} follow={look.follow} onPreview={setPreview}
            onPick={(scene) => paint({ scene, follow: false })} onFollow={(follow) => paint({ scene: look.scene, follow })} />
        </FormRow>
        <FormRow label={tint}>
          {draft.accent ? <button type="button" className="btn g" onClick={() => set({ ...draft, accent: "" })}>{t("Use theme color", "استخدم لون التطبيق")}</button> : null}
          <Tint label={tint} value={draft.accent} onChange={(accent) => set({ ...draft, accent })} />
        </FormRow>
        <FormRow label={t("Ambient sound", "صوت الخلفية")}>
          <AmbientChoice locale={locale} align="end" value={draft.sound} onChange={(sound) => set({ ...draft, sound })} />
        </FormRow>
        {stale ? <div className="note w" role="alert">{t("The timer or profile changed. Reopen it to review.", "المؤقت أو البروفايل اتغيّر. افتحه تاني للمراجعة.")}</div> : null}
      </div>
    </Sheet>
  );
}
