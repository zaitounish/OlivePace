import type { Sound } from "@/features/focus/sounds";

export const soundNames: Record<Sound, [string, string]> = {
  zen: ["Zen Bell", "جرس هادي"],
  chime: ["Soft Chime", "رنّة خفيفة"],
  crystal: ["Crystal", "كريستال"],
  wood: ["Wooden Block", "خبطة خشب"],
  alarm: ["Classic Alarm", "منبّه كلاسيكي"],
  digital: ["Digital Beep", "صفّارة رقمية"],
  silent: ["Silent", "من غير صوت"],
};
