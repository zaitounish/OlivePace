import { useRef, useState, type CSSProperties } from "react";
import { Check, Coins, Flame, Hourglass, Leaf, Lock, Trophy, X } from "lucide-react";
import { badgesFor, companionText, Plant, potColor, stageName } from "../shared/features/garden/garden";
import { companionMood, items, purchase, rewardRules, rewardsFor } from "@/features/garden/rewards";
import { localDay, minutesOn } from "@/features/workspace/model";
import { Dial } from "../parts/dial";
import { Meter } from "../parts/meter";
import { Toolbar } from "../parts/toolbar";
import { useDraft } from "../sheets/open";
import type { MacScreen } from "../shell";
import { numerals } from "../text";

const medals = {
  sprout: { Icon: Leaf, color: "#5d8a4c" },
  streak: { Icon: Flame, color: "#377a96" },
  hours: { Icon: Hourglass, color: "#8259a8" },
  goals: { Icon: Trophy, color: "#a8701c" },
};
const daily = 25;

// Clicking the name turns it into a field. Return or leaving keeps it, Esc puts the old one back.
function Name({ screen }: { screen: MacScreen }) {
  const { data, t, update } = screen;
  const [draft, setDraft] = useState<string | null>(null);
  useDraft(draft !== null);
  const button = useRef<HTMLButtonElement>(null);
  const finish = (keep: boolean, back: boolean) => {
    const name = draft?.trim();
    if (keep && name && name !== data.companion) update({ companion: name });
    setDraft(null);
    if (back) requestAnimationFrame(() => button.current?.focus());
  };
  if (draft === null) return (
    <button ref={button} type="button" dir="auto" title={t("Rename", "غيّر الاسم")} aria-label={`${data.companion}. ${t("Rename", "غيّر الاسم")}`} onClick={() => setDraft(data.companion)}><b>{data.companion}</b></button>
  );
  return (
    <input autoFocus dir="auto" maxLength={30} size={Math.max(6, draft.length + 1)} aria-label={t("Companion name", "اسم صاحبك")} value={draft} onChange={(event) => setDraft(event.target.value)}
      onFocus={(event) => event.target.select()} onBlur={() => finish(true, false)}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing || (event.key !== "Enter" && event.key !== "Escape")) return;
        event.preventDefault();
        finish(event.key === "Enter", true);
      }} />
  );
}

export function Garden({ screen, title }: { screen: MacScreen; title: string }) {
  const { data, t, now, locale, update } = screen;
  const rewards = rewardsFor(data);
  const mood = companionMood(data);
  const day = localDay(now);
  const focused = minutesOn(data, day, now);
  const count = (value: number) => numerals(value.toLocaleString("en"), locale);
  const inside = rewards.xp % rewardRules.level;
  const badges = badgesFor(rewards, t);
  const days = rewards.streak % 100;
  return (
    <div className="garden">
      <Toolbar title={title}>
        <span className="glass row coins" aria-label={`${t("Coins", "العملات")}: ${count(rewards.coins)}`} role="img"><Coins className="i" />{count(rewards.coins)}</span>
      </Toolbar>
      <div className="gtop">
        <div className="scene" />
        <section className="lv glass" aria-label={t("Level progress", "تقدم المستوى")}>
          <div className="row"><b>{t("Level", "مستوى")} {count(rewards.level)}</b><span className="sp" /><span className="sub">{stageName(rewards.xp, t)}</span></div>
          <Meter value={inside} max={rewardRules.level} label={t("Level progress", "تقدم المستوى")} />
          <div className="cap num">{numerals(t(`${inside} of ${rewardRules.level} XP to level ${rewards.level + 1}`, `${inside} من ${rewardRules.level} XP لمستوى ${rewards.level + 1}`), locale)}</div>
        </section>
        {mood === "hidden" ? null : (
          <>
            <div className="oli" data-reaction={mood}><Plant lit pot={potColor(data.pot)} rest={mood === "break" || mood === "paused"} star={mood === "achievement"} width={138} height={143.52} /></div>
            <div className="glass says"><Name screen={screen} /><div className="sub">{companionText(mood, t)}</div></div>
          </>
        )}
      </div>
      <div className="body plots">
        <section aria-labelledby="pots">
          <div className="sec"><h2 id="pots">{t("Pots", "القصاري")}</h2></div>
          <div className="pots">
            {items.map((item) => {
              const owned = data.inventory.includes(item.id);
              const used = item.id === data.pot;
              const name = locale === "en" ? item.en : item.ar;
              return (
                <button key={item.id} type="button" className={`pot${used ? " on" : ""}`} disabled={used || (!owned && rewards.coins < item.cost)}
                  aria-label={`${name.replace(" pot", "")}${t(",", "،")} ${used ? t("In use", "مستخدم") : owned ? t("Use", "استخدم") : `${count(item.cost)} ${t("Coins", "العملات")}`}`}
                  onClick={() => update(owned ? { pot: item.id } : purchase(data, item.id))}>
                  <span><Plant lit pot={item.color} width={50} height={52} /></span>
                  {name.replace(" pot", "")}{" "}
                  <div className={`cap row${owned && !used ? " use" : ""}`}>{used ? t("In use", "مستخدم") : owned ? t("Use", "استخدم") : <><Coins className="i" />{count(item.cost)}</>}</div>
                </button>
              );
            })}
          </div>
          {data.dismissedDay === day ? null : (
            <div className="row dare">
              {focused >= daily ? <span className="ck on"><Check className="i" /></span> : <Dial size={24} stroke={3} fraction={focused / daily} />}
              <div className="sp">
                <div className="what">{t("Today’s challenge", "تحدّي النهارده")}</div>
                <div className="cap">{t("Focus for 25 minutes in total", "ركّز مجموع ٢٥ دقيقة")} · {focused >= daily ? t("Done", "خلصت") : numerals(t(`${Math.floor(focused)} done`, `خلصت ${Math.floor(focused)}`), locale)}</div>
              </div>
              <button type="button" className="ib" aria-label={t("Dismiss", "إخفاء")} title={t("Dismiss", "إخفاء")} onClick={() => update({ dismissedDay: day })}><X className="i" /></button>
            </div>
          )}
        </section>
        <section aria-labelledby="achievements">
          <div className="sec"><h2 id="achievements">{t("Achievements", "الإنجازات")}</h2><span className="sub">{numerals(t(`${badges.filter((badge) => badge.earned).length} of ${badges.length}`, `${badges.filter((badge) => badge.earned).length} من ${badges.length}`), locale)}</span></div>
          <div className="md" role="list">
            {badges.map(({ id, name, rarity, earned }) => {
              const { Icon, color } = medals[id];
              return (
                <div key={id} role="listitem">
                  <span className={`me${earned ? "" : " off"}`} style={{ ["--c" as string]: color } as CSSProperties}>{earned ? <Icon className="i" /> : <Lock className="i" />}</span>
                  <div><div className={earned ? "what" : "what sub"}>{name}</div><span className="cap">{rarity}</span><span className="spoken">{earned ? t("Earned", "اتحقّق") : t("Locked", "لسه")}</span></div>
                </div>
              );
            })}
          </div>
        </section>
        <section aria-labelledby="records">
          <div className="sec"><h2 id="records">{t("Records", "أرقامك الشخصية")}</h2></div>
          <div className="record"><div>{count(rewards.streak)} <span className="sub">{rewards.streak === 1 ? t("day", "يوم") : t("days", days >= 3 && days <= 10 ? "أيام" : "يوم")}</span></div><div className="cap">{t("Longest streak", "أطول سلسلة")}</div></div>
          <div className="record"><div>{count(rewards.best)} <span className="sub">{t("min", "دقيقة")}</span></div><div className="cap">{t("Longest session", "أطول جلسة")}</div></div>
        </section>
      </div>
    </div>
  );
}
