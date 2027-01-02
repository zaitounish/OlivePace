import { beforeAll, describe, expect, it } from "vitest";
import { dataSchema } from "@/features/data/schema";
import { archiveCategory } from "@/features/planning/categories";
import { localDay, type Data } from "@/features/workspace/model";
import { fixture, FIXTURE_NOW as now } from "../design/fixture";
import { cleanLines, manyPatch, nextFree, resolve, toPatch, toSheet, type Overrides } from "./entry";
import { parse, type Field, type Kind } from "./parse";

beforeAll(() => { process.env.TZ = "Africa/Cairo"; });

const data = fixture("en");
const at = (day: string, time: string) => Date.parse(`${day}T${time}:00+02:00`);
const read = (kind: Kind, text: string, from: Data = data, ignored?: Field[]) =>
  parse(text, { kind, now, weekLocale: "en", categories: from.categories ?? [], ignored });
function add(kind: Kind, text: string, overrides: Overrides = {}, from = data) {
  const patch = toPatch(kind, read(kind, text, from), overrides, from, now);
  if ("error" in patch) throw new Error(patch.error);
  const saved = dataSchema.safeParse({ ...from, ...patch });
  expect(saved.error?.issues).toBeUndefined();
  return { ...from, ...patch };
}
const problem = (kind: Kind, text: string, overrides: Overrides = {}, from = data) =>
  toPatch(kind, read(kind, text, from), overrides, from, now);

describe("tasks", () => {
  it("adds what was typed, first in the list", () => {
    const next = add("task", "Choose cover images tomorrow 3pm 45m !high #design");
    expect(next.tasks).toHaveLength(data.tasks.length + 1);
    expect(next.tasks[0]).toMatchObject({
      title: "Choose cover images", date: "2027-01-01", dueTime: "15:00", minutes: 45, priority: 2,
      category: "Design", categoryId: data.categories![1]!.id, done: false,
    });
    expect(next.categories).toBe(data.categories);
  });
  it("is for today unless a date is chosen or cleared", () => {
    expect(add("task", "Buy milk").tasks[0]).toMatchObject({ date: "2026-12-31", minutes: 0, priority: 0, category: "" });
    expect(add("task", "Buy milk", { date: "" }).tasks[0]!.date).toBe("");
    expect(add("task", "Buy milk 3pm", { date: "" }).tasks[0]!.dueTime).toBeUndefined();
    expect(add("task", "Buy milk tomorrow", { date: "2027-01-05" }).tasks[0]!.date).toBe("2027-01-05");
  });
  it("gives a repeating task a date", () => {
    expect(add("task", "Water plants every monday").tasks[0]).toMatchObject({ repeat: "weekly", date: "2027-01-04" });
    expect(add("task", "Stretch", { date: "", repeat: "daily" }).tasks[0]).toMatchObject({ repeat: "daily", date: "2026-12-31" });
    expect(add("task", "Stretch every day", { repeat: null }).tasks[0]!.repeat).toBeUndefined();
  });
  it("creates a category once, only when the task is added", () => {
    const next = add("task", "Quotes #Research");
    expect(next.categories!.at(-1)).toMatchObject({ name: "Research", icon: "folder", status: "active" });
    expect(next.tasks[0]).toMatchObject({ title: "Quotes", category: "Research", categoryId: next.categories!.at(-1)!.id });
    expect(add("task", "Notes #research", {}, next).categories).toHaveLength(next.categories!.length);
  });
  it("refuses an archived category name", () => {
    const archived = { ...data, ...archiveCategory(data, data.categories![3]!.id, true, now) };
    expect(problem("task", "Pay rent #Admin", {}, archived)).toEqual({ error: "category" });
    expect(problem("task", "Pay rent", { category: { id: data.categories![3]!.id } }, archived)).toEqual({ error: "category" });
  });
  it("needs a name of 180 characters or fewer", () => {
    expect(problem("task", "tomorrow 3pm")).toEqual({ error: "name" });
    expect(problem("task", "   ")).toEqual({ error: "name" });
    expect(problem("task", "a".repeat(181))).toEqual({ error: "long" });
    expect(add("task", "a".repeat(180)).tasks[0]!.title).toHaveLength(180);
  });
  it("starts from a row's own category, which a typed one replaces", () => {
    const preset = { categoryId: data.categories![2]!.id };
    expect(add("task", "Read", { preset }).tasks[0]!.category).toBe("Learning");
    expect(add("task", "Read #design", { preset }).tasks[0]!.category).toBe("Design");
    expect(add("task", "Read", { preset, category: null }).tasks[0]!.category).toBe("");
    expect(add("task", "Read", { preset: { parent: "images", queued: true } }).tasks[0]).toMatchObject({ parent: "images", queued: true });
  });
  it("returns the words of a removed chip to the name", () => {
    const patch = toPatch("task", read("task", "Call Mona tomorrow 3pm", data, ["time"]), {}, data, now);
    expect(patch).toMatchObject({ tasks: [{ title: "Call Mona 3pm", date: "2027-01-01" }, ...data.tasks] });
  });
});

describe("ideas", () => {
  it("keeps an idea exactly as typed", () => {
    const next = add("idea", "Call Mona tomorrow 3pm !high");
    expect(next.inbox[0]!.title).toBe("Call Mona tomorrow 3pm !high");
    expect(next.inbox).toHaveLength(2);
    expect(problem("idea", " ")).toEqual({ error: "name" });
  });
  it("turns an idea into a task by the task rules", () => {
    const next = add("task", "Collect feedback tomorrow", { idea: "idea-1" });
    expect(next.inbox).toEqual([]);
    expect(next.tasks[0]).toMatchObject({ title: "Collect feedback", date: "2027-01-01" });
  });
});

describe("habits", () => {
  it.each([
    { period: "month", target: 25 },
    { period: "custom", every: 14, target: 12 },
  ] as const)("keeps $period settings and categories in both save paths", schedule => {
    const choice = { ...schedule, categoryIds: [data.categories![0]!.id], links: ["draft"] };
    const next = add("habit", "Practice", choice);
    const habit = next.habits.at(-1)!;
    expect(habit).toMatchObject({ ...schedule, categoryIds: choice.categoryIds });
    expect(next.tasks.find(task => task.id === "draft")?.habits).toContain(habit.id);
    expect(toSheet("habit", read("habit", "Practice"), choice, data, now))
      .toMatchObject({ kind: "habit", links: choice.links, item: { ...schedule, categoryIds: choice.categoryIds } });
  });
  it("clamps an edited schedule and drops the custom interval outside custom mode", () => {
    const choice: Overrides = { period: "month", every: 14, days: [1], target: 20 };
    const values = resolve("habit", read("habit", "Read"), choice, data, now);
    expect(values.target).toBe(5);
    expect(values.every).toBeUndefined();
    expect(add("habit", "Read", { period: "custom", every: 2, target: 7 }).habits.at(-1)?.target).toBe(2);
  });
  it.each([undefined, 0, 1.5, 3651])("refuses a custom interval of %s", every => {
    const choice: Overrides = { period: "custom", every };
    expect(problem("habit", "Read", choice)).toEqual({ error: "days" });
    expect(toSheet("habit", read("habit", "Read"), choice, data, now)).toEqual({ error: "days" });
  });
  it("adds days and target", () => {
    expect(add("habit", "Stretch mon, wed and fri").habits.at(-1)).toMatchObject({
      title: "Stretch", days: [1, 3, 5], target: 3, since: "2026-12-31", checks: [], rest: [],
    });
    expect(add("habit", "Read 3 times a week").habits.at(-1)).toMatchObject({ days: [0, 1, 2, 3, 4, 5, 6], target: 3 });
    expect(add("habit", "Read").habits.at(-1)).toMatchObject({ target: 7 });
  });
  it("follows changed days until a target is chosen", () => {
    expect(add("habit", "Read", { days: [0, 1] }).habits.at(-1)).toMatchObject({ days: [0, 1], target: 2 });
    expect(add("habit", "Stretch mon, wed and fri", { days: [1, 3] }).habits.at(-1)).toMatchObject({ target: 2 });
  });
  it("needs at least as many days as the target", () => {
    expect(problem("habit", "Read mon 3 times a week")).toEqual({ error: "days" });
    expect(problem("habit", "Read", { days: [] })).toEqual({ error: "days" });
    expect(problem("habit", "a".repeat(121))).toEqual({ error: "long" });
    expect(problem("habit", "every day")).toEqual({ error: "name" });
  });
});

describe("goals", () => {
  it("carries categories to the goal and the full sheet", () => {
    const choice = { categoryIds: [data.categories![1]!.id], links: ["draft"] };
    expect(add("goal", "Launch", choice).goals.at(-1)?.categoryIds).toEqual(choice.categoryIds);
    expect(toSheet("goal", read("goal", "Launch"), choice, data, now))
      .toMatchObject({ kind: "goal", links: choice.links, item: { categoryIds: choice.categoryIds } });
  });
  it("adds a target date, milestones and linked tasks", () => {
    const next = add("goal", "Publish site by 21 jan", { milestones: ["Draft", " ", "Launch"], links: ["draft"] });
    const goal = next.goals.at(-1)!;
    expect(goal).toMatchObject({ title: "Publish site", due: "2027-01-21", done: false });
    expect(goal.milestones.map((item) => item.title)).toEqual(["Draft", "Launch"]);
    expect(next.tasks.find((task) => task.id === "draft")!.goals).toEqual([goal.id]);
    expect(add("goal", "Rest more").goals.at(-1)!.due).toBe("");
    expect(add("goal", "Rest more by 21 jan", { date: "" }).goals.at(-1)!.due).toBe("");
  });
  it("keeps the name limits", () => {
    expect(problem("goal", "")).toEqual({ error: "name" });
    expect(problem("goal", "a".repeat(141))).toEqual({ error: "long" });
    expect(problem("goal", "Read", { milestones: ["a".repeat(121)] })).toEqual({ error: "long" });
  });
});

describe("time blocks", () => {
  it("links a task whose name matches", () => {
    expect(add("block", "Case study 2-3:30pm").blocks.at(-1)).toMatchObject({
      title: "Case study", from: at("2026-12-31", "14:00"), to: at("2026-12-31", "15:30"), taskId: "images",
    });
    expect(add("block", "Case study 2-3:30pm", { taskId: null }).blocks.at(-1)!.taskId).toBeUndefined();
  });
  it("proposes the next free time", () => {
    expect(resolve("block", read("block", "Reading"), {}, data, now)).toMatchObject({
      from: at("2026-12-31", "11:00"), to: at("2026-12-31", "12:00"), proposed: true,
    });
    expect(resolve("block", read("block", "Reading for 3h"), {}, data, now).from).toBe(at("2026-12-31", "11:00"));
    expect(resolve("block", read("block", "Reading for 4h"), {}, data, now).from).toBe(at("2026-12-31", "17:30"));
    expect(nextFree([], now, 30)).toBe(at("2026-12-31", "10:00"));
    expect(resolve("block", read("block", "Reading tomorrow"), {}, data, now).from).toBe(at("2027-01-01", "09:00"));
  });
  it("moves a time that has passed to tomorrow", () => {
    expect(add("block", "Gym 7-8am").blocks.at(-1)!.from).toBe(at("2027-01-01", "07:00"));
    expect(add("block", "Gym 9am 30m").blocks.at(-1)).toMatchObject({ from: at("2027-01-01", "09:00"), to: at("2027-01-01", "09:30") });
    expect(add("block", "Gym 7-8am today").blocks.at(-1)!.from).toBe(at("2026-12-31", "07:00"));
  });
  it("mentions an overlap without blocking it", () => {
    expect(resolve("block", read("block", "Case study 2-3:30pm"), {}, data, now).overlap?.id).toBe("block-images");
    expect(resolve("block", read("block", "Case study 3-3:30pm"), {}, data, now).overlap).toBeUndefined();
  });
  it("needs a name or task, and an end after the start", () => {
    expect(problem("block", "2-3pm")).toEqual({ error: "block" });
    expect(add("block", "2-3pm", { taskId: "notes" }).blocks.at(-1)).toMatchObject({ title: "Review this week’s notes", taskId: "notes" });
    expect(problem("block", "Read", { time: "15:00", minutes: 0 })).toEqual({ error: "block" });
    expect(toPatch("block", { title: "Read", spans: [], range: { from: "15:00", to: "14:00" } }, {}, data, now)).toEqual({ error: "block" });
  });
});

describe("past sessions", () => {
  it("logs a finished time with its task, category and habits", () => {
    const linked = { ...data, tasks: data.tasks.map((task) => task.id === "draft" ? { ...task, habits: ["read"] } : task) };
    const entry = add("session", "Draft the cover layout 7-8am", {}, linked).history
      .find((item) => item.finished === at("2026-12-31", "08:00"))!;
    expect(entry).toMatchObject({
      mode: "manual", day: "2026-12-31", habitIds: ["read"],
      intervals: [{ from: at("2026-12-31", "07:00"), to: at("2026-12-31", "08:00"), taskId: "draft", category: "Design" }],
    });
  });
  it("keeps a name that matches no task as the note", () => {
    const entry = add("session", "Emails 7am 30m #Admin").history.find((item) => item.note === "Emails")!;
    expect(entry.intervals[0]).toMatchObject({ taskId: null, category: "Admin", from: at("2026-12-31", "07:00"), to: at("2026-12-31", "07:30") });
    expect(add("session", "7-8am").history).toHaveLength(data.history.length + 1);
  });
  it("ends a length on its own at the last free moment", () => {
    const quiet = { ...data, clock: null };
    expect(resolve("session", read("session", "Emails 10m"), {}, quiet, now)).toMatchObject({ to: now, from: now - 600_000 });
    expect(resolve("session", read("session", "Emails 5m"), {}, data, now).to).toBe(data.clock!.started);
  });
  it("sorts the newest first", () => {
    const { history } = add("session", "Emails 7am 30m");
    expect(history.map((item) => item.finished)).toEqual(history.map((item) => item.finished).toSorted((a, b) => b - a));
  });
  it("refuses the future, an overlap and a missing length", () => {
    expect(problem("session", "Emails 2-3pm")).toEqual({ error: "session" });
    expect(problem("session", "Emails tomorrow 7-8am")).toEqual({ error: "session" });
    expect(problem("session", "Emails 9:00 to 9:30")).toEqual({ error: "session" });
    expect(problem("session", "Emails")).toEqual({ error: "session" });
    expect(problem("session", "Emails 9:50 to 9:53")).toEqual({ error: "session" });
  });
});

describe("pasted lines", () => {
  it("strips bullets and numbers, and skips empty lines", () => {
    expect(cleanLines("- Send draft\n2. Book photographer\r\n\n• Read\n٣) راجع\n- [ ] Pay\n3.5 km run\n* ")).toEqual(
      ["Send draft", "Book photographer", "Read", "راجع", "Pay", "3.5 km run"]);
  });
  it("adds at most fifty tasks in the pasted order", () => {
    const lines = Array.from({ length: 63 }, (_, index) => `Task ${index} #Batch`);
    const patch = manyPatch(lines.map((line) => read("task", line)), {}, data, now);
    if ("error" in patch) throw new Error(patch.error);
    const next = { ...data, ...patch };
    expect(dataSchema.safeParse(next).success).toBe(true);
    expect(next.tasks).toHaveLength(data.tasks.length + 50);
    expect(next.tasks.slice(0, 3).map((task) => task.title)).toEqual(["Task 0", "Task 1", "Task 2"]);
    expect(next.categories!.filter((item) => item.name === "Batch")).toHaveLength(1);
  });
  it("adds nothing when one line cannot be added", () => {
    expect(manyPatch([read("task", "Fine"), read("task", "a".repeat(181))], {}, data, now)).toEqual({ error: "long" });
  });
});

it("keeps local times on the days the clocks change", () => {
  const day = localDay(at("2027-04-30", "12:00"));
  const values = resolve("block", read("block", "Walk 14:00 to 15:00"), { date: day }, data, now);
  expect(new Date(values.from!).getHours()).toBe(14);
  expect(values.to! - values.from!).toBe(3_600_000);
});
