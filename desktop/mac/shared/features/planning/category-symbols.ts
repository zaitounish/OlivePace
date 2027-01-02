import {
  BookOpen, BriefcaseBusiness, CodeXml, Coffee, Folder, Heart, House, Leaf, Palette, Star, type LucideIcon,
} from "lucide-react";
import type { Category, Translate } from "@/features/workspace/model";

export const symbols: Record<Category["icon"], [LucideIcon, string, string]> = {
  folder: [Folder, "Folder", "مجلد"],
  book: [BookOpen, "Book", "كتاب"],
  briefcase: [BriefcaseBusiness, "Work", "شغل"],
  code: [CodeXml, "Code", "برمجة"],
  heart: [Heart, "Heart", "قلب"],
  leaf: [Leaf, "Leaf", "ورقة شجر"],
  home: [House, "Home", "بيت"],
  star: [Star, "Star", "نجمة"],
  palette: [Palette, "Art", "فن"],
  coffee: [Coffee, "Coffee", "قهوة"],
};

export const fallbackLabel = (t: Translate) => t("Uncategorized", "من غير تصنيف");
export function categoryLabel(t: Translate, category?: Category) {
  if (!category) return fallbackLabel(t);
  return category.name + (category.status === "removed" ? t(" (removed)", " (اتمسح)")
    : category.status === "archived" ? t(" (archived)", " (في الأرشيف)") : "");
}
