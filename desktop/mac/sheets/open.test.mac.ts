import { expect, it } from "vitest";
import { hasUnfinishedInput, markDraft } from "./open";

it("holds automatic updates until every retained input is saved or discarded", () => {
  const quickAdd = {};
  const editor = {};
  try {
    expect(hasUnfinishedInput()).toBe(false);
    markDraft(quickAdd, true);
    markDraft(quickAdd, true);
    markDraft(editor, true);
    markDraft(editor, false);
    expect(hasUnfinishedInput()).toBe(true);
    markDraft(quickAdd, false);
    expect(hasUnfinishedInput()).toBe(false);
  } finally {
    markDraft(quickAdd, false);
    markDraft(editor, false);
  }
});
