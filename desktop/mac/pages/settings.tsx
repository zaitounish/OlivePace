import { useEffect, useId, useRef, useState, type DragEvent, type KeyboardEvent, type ReactNode } from "react";
import { Check, CircleUserRound, Download, GripVertical, Keyboard, Palette as PaletteIcon, Play, Settings as Gear, Timer, Volume2 } from "lucide-react";
import { useRestore } from "../shared/features/workspace/use-restore";
import { saveProfile } from "../shared/features/focus/use-profile-draft";
import { useSounds } from "../shared/features/focus/use-sounds";
import { copy } from "@/features/sign-in/copy";
import { nameOf, type Data, type Profile, type Widget } from "@/features/workspace/model";
import { paletteNames } from "../shared/features/workspace/palette-names";
import { recordKeys, useDesktopOptions } from "../shared/features/workspace/use-desktop-options";
import { useLayout } from "../shared/features/workspace/use-layout";
import { UpdateSettings } from "@/features/sync/update-ui";
import { desktopHost, type Shortcut } from "@/lib/desktop";
import { palettes, type Locale } from "@/lib/preferences";
import { backupFile, exportFile, historyFile } from "../export";
import { macHost, type MacSettings, type PanelStyle } from "../host";
import { desktopShortcutText, inAppShortcuts } from "../keys";
import { shortcutText } from "../panel";
import { EditField, useEditField } from "../parts/edit-field";
import { Segmented } from "../parts/segmented";
import { Switch } from "../parts/switch";
import { Toolbar } from "../parts/toolbar";
import { Sheet } from "../sheets/sheet";
import { Tint } from "../sheets/profile";
import { useDraft, useOpenSheet } from "../sheets/open";
import type { MacScreen } from "../shell";
import { recording } from "../shortcut";
import { SceneChoice } from "../scenes/choice";
import { keepProfileLook, profileLook, syncedFor, type Look } from "../scenes/scenes";
import { useScenes } from "../scenes/use-scene";
import { ActivityChoice, AmbientChoice, LengthChoice, Pill, ProfileChoice, RoundsChoice, SoundChoice } from "../smart/choices";
import { Choice } from "../smart/choice";
import { parseMinutes, west } from "../smart/parse";
import { clockText, numerals } from "../text";

type Props = {
  screen: MacScreen;
  replace: (record: Data) => void;
  exit: (kind: "signout" | "delete") => void;
  canDelete: boolean;
  email?: string;
  syncedAt: number;
};

const tabs = [["general", Gear], ["focus", Timer], ["appearance", PaletteIcon], ["sounds", Volume2], ["shortcuts", Keyboard], ["account", CircleUserRound]] as const;
type Tab = (typeof tabs)[number][0];

function Box({ title, aside, children }: { title?: string; aside?: ReactNode; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={title ? id : undefined}>
      {title ? <h3 id={id}>{title}{aside}</h3> : null}
      <div className="box">{children}</div>
    </section>
  );
}

function Line({ label, note, alert, lead, children }: { label: ReactNode; note?: ReactNode; alert?: ReactNode; lead?: ReactNode; children: ReactNode }) {
  return (
    <div className="fr">
      <div>{lead}{label}{alert ? <div className="cap warn" role="alert">{alert}</div> : note ? <div className="cap">{note}</div> : null}</div>
      {children}
    </div>
  );
}

// These stay on this Mac, so the native side keeps them.
let known: MacSettings | null = null;
function useMacSettings() {
  const [current, set] = useState(known);
  const [failed, setFailed] = useState<keyof MacSettings | null>(null);
  useEffect(() => { void macHost()?.settings().then((value) => { known = value; set(value); }, () => undefined); }, []);
  const change = async (patch: Partial<MacSettings>) => {
    const host = macHost();
    if (!host || !current) return;
    setFailed(null);
    try {
      known = await host.configure({ ...current, ...patch });
      set(known);
    } catch {
      setFailed(Object.keys(patch)[0] as keyof MacSettings);
    }
  };
  return { current, failed, change };
}

function General({ screen }: { screen: MacScreen }) {
  const { t, locale, data, update } = screen;
  const mac = useMacSettings();
  const desktop = useDesktopOptions(locale);
  const [startup, setStartup] = useState(false);
  const daily = useEditField({
    t, value: data.daily, save: (value) => update({ daily: value }),
    read: (text) => {
      const plain = west(text);
      const minutes = /^\d+$/.test(plain) ? Number(plain) : parseMinutes(plain);
      return minutes !== null && minutes <= 1440 ? minutes : undefined;
    },
    wrong: t("Type a length from 0 to 1440 minutes.", "اكتب مدة من ٠ لـ ١٤٤٠ دقيقة."),
  });
  const refused = t("Shortcut in use or OS setting unavailable.", "الاختصار مستخدم أو إعداد النظام مش متاح.");
  const own = (key: "item" | "menuTime" | "saveMemory", label: string, note?: string) => (
    <Line label={label} note={note} alert={mac.failed === key ? refused : undefined}>
      <Switch label={label} on={mac.current?.[key] ?? true} disabled={!mac.current || (key === "menuTime" && !mac.current.item)}
        onChange={(on) => void mac.change({ [key]: on })} />
    </Line>
  );
  const styleLabel = t("Panel style", "شكل اللوحة");
  const styles: { value: PanelStyle; label: string; detail: string }[] = [
    { value: "day", label: t("My day", "يومي"), detail: t("Timer, tasks and habits", "المؤقت والمهام والعادات") },
    { value: "calm", label: t("Calm", "هادي"), detail: t("Timer and one task", "المؤقت ومهمة واحدة") },
    { value: "scenery", label: t("Scenery", "منظر"), detail: t("Your Focus background", "خلفية التركيز بتاعتك") },
    { value: "dial", label: t("Dial", "دايرة"), detail: t("One big timer", "مؤقت كبير") },
    { value: "mini", label: t("Mini", "صغير"), detail: t("A single line", "سطر واحد") },
  ];
  const style = macHost() ? (mac.current?.panel ?? "day") : (desktop.current.panelStyle ?? "day");
  const language = t("Language", "اللغة");
  const home = t("Open OlivePace to", "افتح أوليف بيس على");
  const target = t("Daily focus target", "هدف التركيز اليومي");
  const rewards = t("Rewards", "المكافآت");
  const launch = t("Launch at login", "شغّل مع بداية النظام");
  const homes = { today: t("Today", "النهارده"), focus: t("Focus", "التركيز") };
  const levels = { off: t("Off", "مقفول"), minimal: t("Minimal", "بسيطة"), full: t("Full", "كاملة") };
  return (
    <>
      <Box>
        <Line label={language}>
          <Choice locale={locale} align="end" label={language} value={locale} onChange={(next) => update({ language: next })}
            groups={[{ options: [{ value: "en" as Locale, label: "English" }, { value: "ar-EG" as Locale, label: "العربية" }] }]}
            button={<Pill menu>{locale === "en" ? "English" : "العربية"}</Pill>} />
        </Line>
        <Line label={home}>
          <Choice locale={locale} align="end" label={home} value={data.home} onChange={(next) => update({ home: next })}
            groups={[{ options: (["today", "focus"] as const).map((value) => ({ value, label: homes[value] })) }]}
            button={<Pill menu>{homes[data.home]}</Pill>} />
        </Line>
        <Line label={target} note={t("Set to 0 to hide it", "اكتب ٠ لو مش عايزه يظهر")} alert={daily.message}>
          <EditField field={daily} label={target} digits most={12} shown={numerals(t(`${data.daily} min`, `${data.daily} دقيقة`), locale)} />
        </Line>
      </Box>
      {desktopHost() && <Box title={macHost() ? t("Menu bar", "شريط القوائم") : t("Desktop", "سطح المكتب")}>
        {macHost() ? <>
        {own("item", t("Show the timer in the menu bar", "اعرض المؤقت في شريط القوائم"))}
        {own("menuTime", t("Show the time while a session runs", "اعرض الوقت طول ما الجلسة شغّالة"))}
        <Line label={styleLabel} alert={mac.failed === "panel" ? refused : undefined}>
          <fieldset disabled={!mac.current?.item} style={{ border: 0, margin: 0, padding: 0 }}>
            <Choice locale={locale} align="end" label={styleLabel} value={style} onChange={panel => void mac.change({ panel })}
              groups={[{ options: styles }]} button={<Pill menu>{styles.find(option => option.value === style)?.label}</Pill>} />
          </fieldset>
        </Line>
        </> : <>
        <Line label={t("Keep running in the tray", "خلي التطبيق شغّال في الخلفية")} alert={desktop.status === "error" ? refused : undefined}>
          <Switch label={t("System tray", "شريط النظام")} on={desktop.current.tray} disabled={desktop.status === "busy"}
            onChange={tray => { void desktop.change({ tray }); }} />
        </Line>
        {desktopHost()?.panelStyle && (
          <Line label={styleLabel}>
            <fieldset disabled={!desktop.current.tray || desktop.status === "busy"} style={{ border: 0, margin: 0, padding: 0 }}>
              <Choice locale={locale} align="end" label={styleLabel} value={style}
                onChange={(panelStyle) => { void desktop.change({ panelStyle }).then((ok) => { if (ok) void desktopHost()?.panelStyle?.(panelStyle); }); }}
                groups={[{ options: styles }]} button={<Pill menu>{styles.find(option => option.value === style)?.label}</Pill>} />
            </fieldset>
          </Line>
        )}
        </>}
        <Line label={launch} alert={startup ? refused : undefined}>
          <Switch label={launch} on={desktop.current.startup} disabled={desktop.status === "busy"}
            onChange={(on) => { setStartup(false); void desktop.change({ startup: on }).then((done) => setStartup(!done)); }} />
        </Line>
        {macHost() && own("saveMemory", t("Save memory when closed", "وفّر الذاكرة لما التطبيق يتقفل"),
          t("Sessions started on another device won’t alert here until you open OlivePace", "الجلسات اللي تبدأ من جهاز تاني مش هتنبّهك هنا غير لما تفتح أوليف بيس"))}
      </Box>}
      <Box title={t("Garden", "الجنينة")}>
        <Line label={rewards} note={t("Everything else works with rewards off", "كل حاجة تانية بتشتغل من غير المكافآت")}>
          <Choice locale={locale} align="end" label={rewards} value={data.rewards} onChange={(next) => update({ rewards: next })}
            groups={[{ options: (["off", "minimal", "full"] as const).map((value) => ({ value, label: levels[value] })) }]}
            button={<Pill menu>{levels[data.rewards]}</Pill>} />
        </Line>
      </Box>
      {!macHost() && !screen.preview && <UpdateSettings t={t} />}
      <Box title={t("About", "عن التطبيق")}>
        <Line label={t("Version", "الإصدار")}><bdi className="sub num">{process.env.NEXT_PUBLIC_OLIVEPACE_VERSION}</bdi></Line>
      </Box>
    </>
  );
}

function FocusTab({ screen }: { screen: MacScreen }) {
  const { t, locale, data, update } = screen;
  const { profile } = data;
  useScenes();
  const look = profileLook(profile, screen.now);
  const choose = (next: Look) => {
    const synced = next.follow ? profile.background : syncedFor(next.scene);
    keepProfileLook(data, profile.id, next, synced);
    save({ background: synced });
  };
  const save = useProfile(screen);
  const required = t("A profile needs a name.", "البروفايل محتاج اسم.");
  const title = useEditField({ t, value: nameOf(profile, locale), read: (text) => text || undefined, wrong: required, save: (value) => save({ title: value, ar: undefined }) });
  const profiles = [data.defaults ?? profile, ...data.profiles];
  const used = [...new Set([...profiles, ...data.history].map((item) => item.activity))].filter((name): name is string => !!name);
  const mode = t("Mode", "الطريقة");
  const modes = { pomodoro: t("Pomodoro", "بومودورو"), stopwatch: t("Stopwatch", "ساعة إيقاف"), flowtime: t("Flowtime", "تدفّق") };
  const tint = t("Timer digit tint", "درجة لون أرقام المؤقت");
  const lengths = [["duration", t("Focus", "تركيز")], ["short", t("Short break", "راحة قصيرة")], ["long", t("Long break", "راحة طويلة")]] as const;
  const rounds = t("Rounds before a long break", "الجولات قبل الراحة الطويلة");
  const flows = [["autoBreak", t("Start breaks automatically", "ابدأ الراحة تلقائي")], ["autoFocus", t("Restart focus after breaks", "ابدأ التركيز بعد الراحة")]] as const;
  const style = t("Timer style", "شكل المؤقت");
  const background = t("Background", "الخلفية");
  return (
    <>
      <Box title={t("Profile", "البروفايل")}>
        <Line label={t("Current profile", "البروفايل الحالي")}>
          <ProfileChoice locale={locale} data={data} align="end" value={profile.id}
            onChange={(id) => { const next = profiles.find((item) => item.id === id); if (next) update(saveProfile(data, next)); }}
            create={(name) => save({ id: "", title: name.slice(0, 80), ar: undefined })} />
        </Line>
        {profile.id !== "default" ? (
          <Line label={t("Profile name", "اسم البروفايل")} alert={title.message}>
            <EditField field={title} label={t("Profile name", "اسم البروفايل")} most={80} shown={nameOf(profile, locale)} />
          </Line>
        ) : null}
        <Line label={mode}>
          <Choice locale={locale} align="end" label={mode} value={profile.mode} onChange={(next) => save({ mode: next })}
            groups={[{ options: (["pomodoro", "stopwatch", "flowtime"] as const).map((value) => ({ value, label: modes[value] })) }]}
            button={<Pill menu>{modes[profile.mode]}</Pill>} />
        </Line>
        <Line label={t("Activity", "النشاط")}>
          <ActivityChoice locale={locale} align="end" label={t("Activity category", "تصنيف النشاط")} activities={used} value={profile.activity} onChange={(next) => save({ activity: next })} />
        </Line>
      </Box>
      <Box title={t("Lengths", "المدد")}>
        {lengths.map(([key, label]) => (
          <Line key={key} label={label}>
            <LengthChoice locale={locale} data={data} align="end" label={label} value={profile[key]} onChange={(minutes) => save({ [key]: minutes })} />
          </Line>
        ))}
        <Line label={rounds}>
          <RoundsChoice locale={locale} align="end" value={profile.rounds} onChange={(next) => save({ rounds: next })} button={<Pill>{numerals(profile.rounds, locale)}</Pill>} />
        </Line>
      </Box>
      <Box title={t("Flow", "تسلسل الجلسات")}>
        {flows.map(([key, label]) => (
          <Line key={key} label={label}><Switch label={label} on={profile[key]} onChange={(on) => save({ [key]: on })} /></Line>
        ))}
      </Box>
      <Box title={t("Look", "الشكل")}>
        <Line label={style}>
          <Segmented label={style} value={profile.style} onChange={(next) => save({ style: next })} options={[
            { value: "circular", label: t("Circular", "دايرة") }, { value: "digital", label: t("Digital", "رقمي") },
            { value: "minimal", label: t("Minimal", "بسيط") }, { value: "bar", label: t("Bar", "شريط") },
          ]} />
        </Line>
        <Line label={background}>
          <SceneChoice locale={locale} t={t} scene={look.scene} follow={look.follow}
            onPick={(scene) => choose({ scene, follow: false })} onFollow={(follow) => choose({ scene: look.scene, follow })} />
        </Line>
        <Line label={tint}>
          {profile.accent ? <button type="button" className="btn g" onClick={() => save({ accent: "" })}>{t("Use theme color", "استخدم لون التطبيق")}</button> : null}
          <Tint label={tint} value={profile.accent} onChange={(accent) => save({ accent })} />
        </Line>
      </Box>
    </>
  );
}

// A running session keeps the settings it started with.
function useProfile({ t, data, update, toast }: MacScreen) {
  return (change: Partial<Profile>) => {
    update(saveProfile(data, { ...data.profile, ...change }));
    if (data.clock) toast(t("Applies from your next session", "هيتطبّق من الجلسة الجاية"));
  };
}

const widgetDrag = "application/x-olivepace-widget";
function Layout({ screen }: { screen: MacScreen }) {
  const { t, locale } = screen;
  const layout = useLayout(screen);
  const { size, widgets, names } = layout;
  const [held, setHeld] = useState<Widget["id"] | null>(null);
  const [mark, setMark] = useState<Widget["id"] | null>(null);
  const [said, say] = useState("");
  const grips = useRef<HTMLDivElement>(null);
  const place = (id: Widget["id"]) => widgets.findIndex((item) => item.id === id);
  const sizes = size === "phone"
    ? [t("Full", "كامل"), t("Compact", "مصغّر")] as const
    : [t("Half", "نص"), t("Wide", "واسع")] as const;
  const move = (event: KeyboardEvent, id: Widget["id"]) => {
    const by = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0;
    if (!by) return;
    event.preventDefault();
    const at = place(id) + by;
    if (at < 0 || at >= widgets.length) return;
    layout.move(id, by);
    say(numerals(t(`${names[id]}, ${at + 1} of ${widgets.length}`, `${names[id]}، ${at + 1} من ${widgets.length}`), locale));
    requestAnimationFrame(() => grips.current?.querySelector<HTMLElement>(`[data-widget=${id}] .grip`)?.focus());
  };
  const over = (event: DragEvent) => {
    const row = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-widget]")?.dataset.widget as Widget["id"] | undefined : undefined;
    return held && row && row !== held ? row : null;
  };
  return (
    <Box title={t("Today", "النهارده")} aside={(
      <>
        <span className="sp" />
        {layout.changed ? <button type="button" className="text-action" onClick={layout.restore}>{t("Restore default layout", "رجّع الترتيب الأساسي")}</button> : null}
        <Segmented label={t("Today layout", "ترتيب النهارده")} value={size} onChange={layout.choose}
          options={[{ value: "desktop", label: macHost() ? t("Mac", "ماك") : t("Desktop", "سطح المكتب") }, { value: "phone", label: t("Phone", "الموبايل") }]} />
      </>
    )}>
      <div ref={grips}
        onDragOver={(event) => { const row = over(event); if (row) event.preventDefault(); if (row !== mark) setMark(row); }}
        onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setMark(null); }}
        onDrop={(event) => { const row = over(event); if (row && held) { event.preventDefault(); layout.place(held, row); } setHeld(null); setMark(null); }}
        onDragEnd={() => { setHeld(null); setMark(null); }}>
        {widgets.map((widget) => {
          const name = names[widget.id];
          return (
            <div key={widget.id} className="fr" data-widget={widget.id} data-mark={mark === widget.id ? place(held!) < place(widget.id) ? "below" : "above" : undefined}
              draggable onDragStart={(event) => { event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData(widgetDrag, widget.id); setHeld(widget.id); }}>
              <div>
                <button type="button" className="grip" aria-label={t(`Move ${name}`, `انقل ${name}`)} title={t("Drag, or press the up and down arrows", "اسحبه أو استخدم سهم فوق وتحت")} onKeyDown={(event) => move(event, widget.id)}>
                  <GripVertical className="i" />
                </button>
                {name}
              </div>
              <Choice locale={locale} align="end" label={t(`${name} size`, `حجم ${name}`)} value={widget.large} onChange={(large) => layout.set(widget.id, { large })}
                groups={[{ options: [{ value: false, label: sizes[0] }, { value: true, label: sizes[1] }] }]} button={<Pill menu>{sizes[Number(widget.large)]}</Pill>} />
              <Switch label={t(`Show ${name}`, `اعرض ${name}`)} on={!widget.hidden} disabled={layout.fixed(widget)} onChange={(on) => layout.set(widget.id, { hidden: !on })} />
            </div>
          );
        })}
        <span className="spoken" role="status">{said}</span>
      </div>
    </Box>
  );
}

function Appearance({ screen }: { screen: MacScreen }) {
  const { t, locale, theme, palette, update } = screen;
  return (
    <>
      <Box>
        <div className="th" role="group" aria-label={t("Appearance", "شكل التطبيق")}>
          {(["system", "light", "dark"] as const).map((id) => (
            <button key={id} type="button" className={id} aria-pressed={theme === id} onClick={() => update({ theme: id })}>
              <span aria-hidden="true"><i /><i /><i /><i /><i /></span>
              {copy[locale].themes[id]}
            </button>
          ))}
        </div>
      </Box>
      <Box title={t("Color", "اللون")}>
        <div className="sws" role="group" aria-label={t("Color theme", "ألوان التطبيق")}>
          {palettes.map((id) => (
            <button key={id} type="button" aria-pressed={palette === id} onClick={() => update({ palette: id })}>
              <i data-palette={id}>{palette === id ? <Check className="i" /> : null}</i>
              {t(...paletteNames[id])}
            </button>
          ))}
        </div>
      </Box>
      <Layout screen={screen} />
    </>
  );
}

function Sounds({ screen }: { screen: MacScreen }) {
  const { t, locale, data } = screen;
  const sounds = useSounds(screen);
  const { prefs } = sounds;
  const save = useProfile(screen);
  const ends = [["focus", t("Focus ends", "لما التركيز يخلص")], ["short", t("Short break ends", "لما الراحة القصيرة تخلص")], ["long", t("Long break ends", "لما الراحة الطويلة تخلص")]] as const;
  const volume = t("Volume", "مستوى الصوت");
  const ticking = t("Ticking", "دقّات الثواني");
  const here = macHost() ? t("Play alerts on this Mac", "شغّل التنبيهات على الماك ده") : t("Play alerts on this device", "شغّل التنبيهات على الجهاز ده");
  const show = t("Show notifications", "اعرض الإشعارات");
  const mute = t("Mute all sounds", "اكتم كل الأصوات");
  return (
    <>
      <Box title={t("When time is up", "لما الوقت يخلص")}>
        {ends.map(([phase, label], index) => (
          <Line key={phase} label={label} alert={sounds.blocked && !index ? t("Audio is blocked. Allow sound and try Preview again.", "الصوت مقفول. اسمح بالصوت وجرّب تاني.") : undefined}>
            <SoundChoice locale={locale} align="end" label={label} value={prefs[phase]} audio={prefs} onChange={(sound) => sounds.save({ [phase]: sound })} />
            <button type="button" className="ib" disabled={sounds.silent(phase)} aria-label={`${t("Preview sound", "جرّب الصوت")} · ${label}`} title={t("Preview sound", "جرّب الصوت")}
              onClick={() => void sounds.preview(phase)}><Play className="i" /></button>
          </Line>
        ))}
        <Line label={volume}>
          <input type="range" className="range" min={0} max={100} aria-label={volume} aria-valuetext={numerals(`${prefs.volume}%`, locale)} title={numerals(`${prefs.volume}%`, locale)}
            value={prefs.volume} style={{ ["--v" as string]: `${prefs.volume}%` }} onChange={(event) => sounds.save({ volume: event.target.valueAsNumber })} />
        </Line>
      </Box>
      <Box title={t("While focusing", "وانت بتركّز")}>
        <Line label={ticking}><Switch label={ticking} on={prefs.ticking} onChange={(on) => sounds.save({ ticking: on })} /></Line>
        <Line label={t("Ambient sound", "صوت الخلفية")}>
          <AmbientChoice locale={locale} align="end" value={data.profile.sound} onChange={(sound) => save({ sound })} />
        </Line>
      </Box>
      <Box title={t("Notifications", "الإشعارات")}>
        <Line label={here} note={!sounds.local && data.alertDevice ? t("Another device is selected.", "فيه جهاز تاني مختار.") + " " + t("A change applies from the next phase.", "التغيير بيبدأ من المرحلة الجاية.")
          : t("Only one of your devices plays alerts at a time", "جهاز واحد بس من أجهزتك بيشغّل التنبيهات")}>
          <Switch label={here} on={sounds.local} onChange={sounds.elect} />
        </Line>
        <Line label={show} alert={sounds.denied ? t("Notifications are unavailable. Your timer still works.", "التنبيهات مش متاحة. المؤقت لسه شغال.") : undefined}>
          <Switch label={show} on={data.notifications} onChange={(on) => void sounds.alert(on)} />
        </Line>
        <Line label={mute}><Switch label={mute} on={prefs.muted} onChange={(on) => sounds.save({ muted: on })} /></Line>
      </Box>
    </>
  );
}

function Recorder({ screen, label, value, save, stop }: { screen: MacScreen; label: string; value: string; save: (keys: string) => void; stop: () => void }) {
  const { t } = screen;
  // The menu’s own shortcuts would answer the keys that are being recorded.
  useOpenSheet();
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    void recording(true);
    button.current?.focus();
    return () => { void recording(false); };
  }, []);
  return (
    <button ref={button} type="button" className="pu recording" aria-label={`${label}, ${t("Press the keys…", "اضغط الاختصار…")}`}
      onBlur={stop} onClick={stop} onKeyDown={(event) => {
        if (event.key === "Tab") return;
        event.preventDefault();
        event.stopPropagation();
        if (event.key === "Escape") return stop();
        const keys = recordKeys(event.nativeEvent);
        if (keys === undefined) return;
        stop();
        if (keys !== value) save(keys);
      }}>
      {t("Press the keys…", "اضغط الاختصار…")}
    </button>
  );
}

function Shortcuts({ screen }: { screen: MacScreen }) {
  const { t, locale } = screen;
  const desktop = useDesktopOptions(locale);
  const mac = useMacSettings();
  const [asked, setAsked] = useState<Shortcut | "add" | null>(null);
  const [taken, setTaken] = useState<Shortcut | "add" | null>(null);
  const last = useRef<HTMLButtonElement>(null);
  const [back, setBack] = useState<string | null>(null);
  useEffect(() => { if (!asked && back) last.current?.focus(); }, [asked, back]);
  const names = {
    toggle: t("Start, pause or resume", "ابدأ أو وقّف مؤقتًا أو كمّل"),
    focus: t("Open Focus", "افتح التركيز"),
    floating: t("Show floating timer", "افتح المؤقت العايم"),
    add: t("Add from anywhere", "ضيف من أي مكان"),
  };
  const outside = (name: Shortcut | "add") => {
    const value = name === "add" && macHost() ? mac.current?.add ?? "" : desktop.current[name];
    const shown = value ? (macHost() ? shortcutText(value) : desktopShortcutText(value)) : "";
    const failed = name === "add" && macHost() ? mac.failed === "add" : taken === name;
    const save = async (keys: string) => {
      setTaken(null);
      await recording(false);
      if (name === "add" && macHost()) return mac.change({ add: keys });
      if (!await desktop.change({ [name]: keys })) setTaken(name);
    };
    return (
      <Line key={name} label={names[name]}
        note={asked === name ? !macHost() ? t("Use two or three of Ctrl, Alt and Shift with a letter or digit. Delete clears it.", "اختار اتنين أو تلاتة من Ctrl وAlt وShift مع حرف أو رقم. زرار المسح بيشيله.") : t("Two or more of ⌃ ⌥ ⇧ ⌘ with a letter or number. Delete clears it.", "اتنين أو أكتر من ⌃ ⌥ ⇧ ⌘ مع حرف أو رقم. زرار المسح بيشيله.") : undefined}
        alert={failed && asked !== name ? t("That shortcut is taken, so nothing changed.", "الاختصار ده مستخدم، فسيبنا القديم زي ما هو.") : undefined}>
        {asked === name ? <Recorder screen={screen} label={names[name]} value={value} save={(keys) => void save(keys)} stop={() => { setBack(name); setAsked(null); }} /> : (
          <button ref={back === name ? last : undefined} type="button" className="keys" aria-label={`${names[name]}, ${shown || t("Off", "مقفول")}. ${t("Click to record", "اضغط للتسجيل")}`}
            onClick={() => { setTaken(null); setAsked(name); }}>
            {value ? <kbd dir="ltr">{shown}</kbd> : <span className="sub">{t("Click to record", "اضغط للتسجيل")}</span>}
          </button>
        )}
      </Line>
    );
  };
  const inside = inAppShortcuts(macHost() ? "mac" : desktopHost() ? "desktop" : "web");
  return (
    <>
      {desktopHost() && <Box title={t("From any app", "من أي تطبيق")}>{(["toggle", "focus", "floating", "add"] as const).map(outside)}</Box>}
      <Box title={t("In OlivePace", "جوه أوليف بيس")}>
        {!macHost() && !desktopHost() && <Line label={t("Timer shortcuts", "اختصارات المؤقت")}>
          <Switch label={t("Timer shortcuts", "اختصارات المؤقت")} on={!!screen.data.shortcuts} onChange={shortcuts => screen.update({ shortcuts })} />
        </Line>}
        {inside.map((item) => <Line key={item.id} label={t(item.label[0], item.label[1])}><kbd dir="ltr">{item.keys}</kbd></Line>)}
        {!macHost() && !desktopHost() && <>
          <Line label={names.toggle}><kbd dir="ltr">Alt + P</kbd></Line>
          <Line label={names.focus}><kbd dir="ltr">Alt + F</kbd></Line>
        </>}
      </Box>
    </>
  );
}

function Account({ screen, replace, exit, canDelete, email, syncedAt }: Props) {
  const { t, locale, data, now, sync, toast } = screen;
  const restore = useRestore(screen, replace);
  const chooser = useRef<HTMLInputElement>(null);
  const { file } = restore;
  useDraft(!!file);
  const save = ([name, contents]: readonly [string, string]) => void exportFile(name, contents, t, toast);
  const state = sync.status !== "synced" ? sync.message
    : now - syncedAt < 60_000 ? t("Synced just now", "اتزامن دلوقتي")
    : t(`Synced at ${clockText(syncedAt, locale)}`, `اتزامن الساعة ${clockText(syncedAt, locale)}`);
  return (
    <>
      {!screen.preview && <Box title={t("Account", "الحساب")}>
        <Line label={<bdi>{email ?? t("Your account", "حسابك")}</bdi>} note={state}>
          <button type="button" className="btn" onClick={() => exit("signout")}>{t("Sign out", "خروج")}</button>
        </Line>
      </Box>}
      <Box title={t("Your data", "بياناتك")}>
        <Line label={t("Session history", "سجل الجلسات")}>
          <button type="button" className="btn" onClick={() => save(historyFile(data, now))}><Download className="i" />{t("Export CSV", "صدّر CSV")}</button>
        </Line>
        <Line label={t("Full backup", "نسخة كاملة")}>
          <button type="button" className="btn" onClick={() => save(backupFile(data, now))}><Download className="i" />{t("Export JSON", "صدّر JSON")}</button>
        </Line>
        <Line label={t("Restore from a backup", "استرجع من نسخة احتياطية")}
          note={data.clock ? t("Finish the timer before restoring.", "خلّص المؤقت قبل الاسترجاع.") : t("You can review it before anything is replaced", "هتراجعها قبل ما أي حاجة تتبدّل")}
          alert={restore.failed ? t("Check the backup format, links and file size (20 MB maximum).", "راجع صيغة النسخة والروابط والحجم (لحد ٢٠ ميجا).") : undefined}>
          <input ref={chooser} type="file" hidden accept=".json,application/json" onChange={(event) => {
            const source = event.target.files?.[0];
            event.target.value = "";
            void restore.open(source);
          }} />
          <button type="button" className="btn" disabled={!!data.clock} onClick={() => chooser.current?.click()}>{t("Choose file…", "اختار ملف…")}</button>
        </Line>
      </Box>
      {!screen.preview && <Box>
        <Line label={t("Delete account", "امسح الحساب")} note={t("Removes your account and records permanently", "بيمسح حسابك وبياناتك نهائي")}>
          <button type="button" className="btn danger" disabled={!canDelete} onClick={() => exit("delete")}>{t("Delete…", "امسح…")}</button>
        </Line>
      </Box>}
      {file ? (
        <Sheet title={t("Review backup", "راجع النسخة")} close={restore.close} footer={(
          <>
            <button type="button" className="btn" onClick={() => save(backupFile(data, now, "-before-restore"))}>{t("Back up current data", "نزّل بياناتك الحالية")}</button>
            <span className="sp" />
            <button type="button" className="btn" onClick={restore.close}>{t("Cancel", "إلغاء")}</button>
            <button type="button" className="btn danger" disabled={restore.blocked} onClick={() => { if (restore.confirm()) toast(t("Backup restored", "رجّعنا النسخة")); }}>{t("Replace with backup", "استبدل بالنسخة")}</button>
          </>
        )}>
          <div className="backup">
            <p className="num">{numerals([
              `${file.tasks.length} ${t("tasks", "مهام")}`, `${file.habits.length} ${t("habits", "عادات")}`, `${file.goals.length} ${t("goals", "أهداف")}`,
              `${file.history.length} ${t("sessions", "جلسات")}`, `${file.categories?.filter((item) => item.status !== "removed").length ?? 0} ${t("categories", "تصنيفات")}`,
            ].join(" · "), locale)}</p>
            {restore.short ? <p className="warn" role="alert">{t("Some cosmetics cost more than the restored XP allows. They won’t be imported.", "في أشكال تكلفتها أعلى من الرصيد بعد الاسترجاع. مش هنضيفها.")}</p> : null}
            <p className="sub">{t("This replaces the entire current workspace. Download a backup of your current data first.", "ده هيستبدل كل البيانات الحالية. نزّل نسخة من بياناتك الأول.")}</p>
            {restore.stale ? <p className="warn" role="alert">{t("Your workspace has changed. Close this preview and review the backup again before replacing anything.", "بياناتك اتغيّرت. اقفل المعاينة وراجع النسخة من جديد قبل ما تستبدل أي حاجة.")}</p> : null}
          </div>
        </Sheet>
      ) : null}
    </>
  );
}

export function Settings({ title, ...props }: Props & { title: string }) {
  const { screen } = props;
  const { t, locale } = screen;
  const [tab, choose] = useState<Tab>("general");
  const id = useId();
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => { body.current?.scrollTo(0, 0); }, [tab]);
  const names: Record<Tab, string> = {
    general: t("General", "عام"), focus: t("Focus", "التركيز"), appearance: t("Appearance", "المظهر"),
    sounds: t("Sounds", "الأصوات"), shortcuts: t("Shortcuts", "الاختصارات"), account: t("Account", "الحساب"),
  };
  const keys = (event: KeyboardEvent<HTMLElement>) => {
    const at = tabs.findIndex(([key]) => key === tab);
    const ahead = locale === "ar-EG" ? "ArrowLeft" : "ArrowRight";
    const next = event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1
      : event.key === ahead ? (at + 1) % tabs.length : ["ArrowLeft", "ArrowRight"].includes(event.key) ? (at + tabs.length - 1) % tabs.length : -1;
    if (next < 0) return;
    event.preventDefault();
    choose(tabs[next]![0]);
    event.currentTarget.querySelectorAll<HTMLElement>("[role=tab]")[next]!.focus();
  };
  return (
    <>
      <Toolbar title={title} />
      <div className="body settings" ref={body}>
        <div className="tabs" role="tablist" aria-label={title} onKeyDown={keys}>
          {tabs.map(([key, Icon]) => (
            <button key={key} type="button" role="tab" id={`${id}-${key}`} data-tab={key} aria-selected={key === tab} aria-controls={`${id}-panel`} tabIndex={key === tab ? 0 : -1} onClick={() => choose(key)}>
              <Icon className="i" />{names[key]}
            </button>
          ))}
        </div>
        <div key={tab} className="form" role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-${tab}`}>
          {tab === "general" ? <General screen={screen} />
            : tab === "focus" ? <FocusTab screen={screen} />
            : tab === "appearance" ? <Appearance screen={screen} />
            : tab === "sounds" ? <Sounds screen={screen} />
            : tab === "shortcuts" ? <Shortcuts screen={screen} /> : <Account {...props} />}
        </div>
      </div>
    </>
  );
}
