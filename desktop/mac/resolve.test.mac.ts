import { existsSync, readdirSync } from "node:fs";
import { join, sep } from "node:path";
import { expect, it } from "vitest";
import { checkCopies, locate, mac, originals, root } from "./resolve";

it("gives every importer the Mac copy and leaves the rest in src", () => {
  const copy = join(mac, "shared/features/focus/companion-window.ts");
  expect(locate("@/features/focus/companion-window", join(mac, "shell.tsx"))).toBe(copy);
  expect(locate("../focus/companion-window", join(root, "src/features/workspace/model.ts"))).toBe(copy);
  expect(locate("./companion-window", join(mac, "shared/features/focus/native-timer.ts"))).toBe(copy);
  expect(locate("./clock", join(mac, "shared/features/focus/native-timer.ts"))).toBe(join(root, "src/features/focus/clock.ts"));
  expect(locate("./parts/dial", join(mac, "shell.tsx"))).toBeUndefined();
  expect(locate("react", join(mac, "shell.tsx"))).toBeUndefined();
});

it("refuses a bundle with a copied module and its original", () => {
  const clean = { "shared/features/focus/companion-window.ts": {}, "../../src/features/focus/clock.ts": {} };
  expect(() => checkCopies(clean, mac)).not.toThrow();
  expect(() => checkCopies({ ...clean, "../../src/features/focus/companion-window.ts": {} }, mac)).toThrow("companion-window");
});

it("records where every copy came from and copies no data rules", () => {
  const files = readdirSync(join(mac, "shared"), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.tsx?$/.test(entry.name) && !entry.name.includes(".test."))
    .map((entry) => join(entry.parentPath, entry.name).slice(join(mac, "shared/").length).split(sep).join("/"));
  expect(files.sort()).toEqual(Object.keys(originals).sort());
  for (const name of Object.values(originals)) expect(existsSync(join(root, "src", name))).toBe(true);
  expect(files.filter((name) => /^features\/data\/|controller|clock-source|\/cache/.test(name))).toEqual([]);
});
