import type { MacScreen } from "../shell";
import { BlockSheet } from "./block";
import { CategoriesSheet, CategorySheet } from "./category";
import { GoalSheet } from "./goal";
import { HabitSheet } from "./habit";
import { PinSheet } from "./pin";
import type { Shown } from "./open";
import { SessionSheet } from "./session";
import { TaskSheet } from "./task";

// "close" leaves things as they were, "saved" comes after they were stored.
export function ShownSheet({ screen, shown, close, saved }: { screen: MacScreen; shown: Shown; close: () => void; saved: () => void }) {
  const shared = { screen, close, saved };
  switch (shown.kind) {
    case "task": return <TaskSheet {...shared} item={shown.item} idea={shown.idea} />;
    case "habit": return <HabitSheet {...shared} item={shown.item} links={shown.links} />;
    case "goal": return <GoalSheet {...shared} item={shown.item} links={shown.links} />;
    case "pin": return <PinSheet {...shared} />;
    case "block": return <BlockSheet {...shared} item={shown.item} />;
    case "session": return <SessionSheet {...shared} entry={shown.item} />;
    case "category": return <CategorySheet {...shared} item={shown.item} mode={shown.mode} />;
    case "categories": return <CategoriesSheet screen={screen} close={close} />;
  }
}
