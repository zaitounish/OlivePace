import type { Screen, Translate } from "@/features/workspace/model";
import { companionMood, items, rewardsFor } from "@/features/garden/rewards";

export function companionText(state: Exclude<ReturnType<typeof companionMood>, "hidden">, t: Translate) {
  return {
    quiet: t("Let’s grow together.", "يلا نكبر سوا."),
    break: t("Time to stretch together.", "يلا نفرد ضهرنا شوية."),
    focus: t("I’m focusing with you.", "أنا مركّز معاك."),
    paused: t("Take the time you need.", "خد وقتك براحتك."),
    achievement: t("Look how we’ve grown!", "بصّ كبرنا قد إيه!"),
  }[state];
}

export const potColor = (id?: string) => items.find((item) => item.id === id)?.color ?? "#457759";

export function Plant({ pot, rest, star, lit, width, height }: { pot: string; rest?: boolean; star?: boolean; lit?: boolean; width: number; height: number }) {
  return (
    <svg aria-hidden="true" width={width} height={height} viewBox="0 0 96 100">
      <path d="M49 50Q47 27 62 15" fill="none" stroke="#578451" strokeWidth="4" />
      <path d="M48 35Q19 39 12 12Q42 8 48 35" fill="#96ae55" />
      <path d="M53 27Q53 4 82 4Q78 30 53 27" fill="#48814e" />
      <path d="M15 46h66l-7 39q-2 9-26 9t-26-9z" fill={pot} />
      <rect x="10" y="41" width="76" height="11" rx="5" fill={pot} />
      {lit && <rect x="10" y="41" width="76" height="11" rx="5" fill="white" opacity=".14" />}
      <path
        d={rest ? "M29 65q4 4 9 0m19 0q4 4 9 0" : "M34 62v4m28-4v4"}
        fill="none"
        stroke="white"
        strokeWidth="4"
        strokeLinecap="round"
      />
      {star && <path d="M78 14l3 8 8 3-8 3-3 8-3-8-8-3 8-3z" fill="#cc8e32" />}
      <path d="M42 72q6 6 12 0" fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

// The line about the companion below the timer. The garden page draws its own.
export function Companion({ screen }: { screen: Screen; small?: boolean }) {
  const { data, t } = screen;
  const state = companionMood(data);
  if (state === "hidden" || state === "quiet") return null;
  return (
    <div className="op-row" data-reaction={state}>
      <Plant pot={potColor(data.pot)} rest={state === "break" || state === "paused"} star={state === "achievement"} width={36} height={40} />
      <div className="item-copy">
        <span className="subtle">
          <bdi>{data.companion}</bdi> · {companionText(state, t)}
        </span>
      </div>
    </div>
  );
}

export function stageName(xp: number, t: Translate) {
  return xp < 50 ? t("Seedling", "شتلة") : xp < 250 ? t("Sapling", "شجرة صغيرة") : t("Olive grove", "بستان زيتون");
}

export function badgesFor(r: ReturnType<typeof rewardsFor>, t: Translate) {
  return [
    { id: "sprout", name: t("First sprout", "أول نبتة"), rarity: t("Common", "عادي"), earned: r.minutes > 0 },
    { id: "streak", name: t("Three days in a row", "تلات أيام ورا بعض"), rarity: t("Rare", "نادر"), earned: r.streak >= 3 },
    { id: "hours", name: t("Ten hours of focus", "عشر ساعات تركيز"), rarity: t("Epic", "مميز"), earned: r.minutes >= 600 },
    { id: "goals", name: t("Five goals reached", "خمسة أهداف"), rarity: t("Legendary", "أسطوري"), earned: r.goals >= 5 },
  ] as const;
}
