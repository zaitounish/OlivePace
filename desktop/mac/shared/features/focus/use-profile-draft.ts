import { useState } from "react";
import { currentTime } from "@/features/sync/clock-source";
import { equivalent } from "@/features/workspace/changes";
import type { Data, Profile, Screen } from "@/features/workspace/model";
import { changeTarget, minute } from "@/features/focus/clock";

type Fields = Pick<Profile, "duration" | "short" | "long" | "rounds" | "activity" | "autoFocus" | "autoBreak">;

// Keeps a profile and makes it the one the next session uses.
export function saveProfile(data: Data, profile: Profile): Partial<Data> {
  const item = { ...profile, id: profile.id || crypto.randomUUID() };
  const profiles = data.profiles.filter((p) => p.id !== item.id);
  if (item.id !== "default") profiles.push(item);
  return { defaults: item.id === "default" ? item : data.defaults ?? data.profile, profiles, profile: item, oneOff: undefined };
}

export function useProfileDraft({ data, update }: Screen) {
  const defaults = data.defaults ?? data.profile;
  const initial = data.clock?.settings ?? data.oneOff ?? data.profile;
  const [draft, set] = useState(initial);
  const [choice, setChoice] = useState(draft.id);
  const options = [defaults, ...data.profiles];
  const duration =
    data.clock?.phase === "focus" && data.clock.target ? Math.ceil(data.clock.target / minute) : undefined;
  const [scope, changeScope] = useState<"session" | "profile">(data.clock || data.oneOff ? "session" : "profile");
  const current = scope === "session";
  const [opened] = useState({ options, initial, clockId: data.clock?.id, target: data.clock?.target });
  const stale =
    !equivalent(opened.options, options) ||
    (current &&
      (!equivalent(initial, opened.initial) ||
        opened.clockId !== data.clock?.id ||
        opened.target !== data.clock?.target));
  return {
    options, initial, draft, set, choice, scope, current, duration, stale,
    choose: (id: string) => {
      setChoice(id);
      set(options.find((item) => item.id === id) ?? { ...defaults, id: "", title: "", ar: undefined });
    },
    setScope: (next: typeof scope) => {
      if (next === "session" && !choice) {
        setChoice(initial.id);
        set(initial);
      }
      changeScope(next);
    },
    save: (fields: Fields) => {
      if (stale) return false;
      const profile: Profile = { ...draft, ...fields, activity: fields.activity.trim(), title: draft.title.trim() };
      if (current) {
        if (!profile.id || !profile.title) return false;
        if (data.clock) {
          const clock =
            duration && profile.duration !== duration
              ? changeTarget(data.clock, profile.duration, currentTime())
              : data.clock;
          update({
            clock: { ...clock, activity: profile.activity, settings: { ...profile, mode: clock.mode } },
          });
        } else update({ oneOff: profile });
      } else {
        if (!profile.title) return false;
        update(saveProfile(data, profile));
      }
      return true;
    },
  };
}
