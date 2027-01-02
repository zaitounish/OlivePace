import { createClient } from "@supabase/supabase-js";
import { expect, it } from "vitest";
import { authorizationURL, loopback } from "../../desktop/electron/authorization";
import { initialDesktop, validDesktop } from "../../src/lib/desktop";
import { validateProject } from "../../desktop/client";

const project = "https://aaaaaaaaaaaaaaaaaaaa.supabase.co";
function request(callback: string) {
  const url = new URL(project + "/auth/v1/authorize");
  url.search = new URLSearchParams({
    provider: "google", redirect_to: callback, code_challenge_method: "s256", code_challenge: "a".repeat(43),
  }).toString();
  return url;
}

it("accepts a local callback once and releases the ephemeral port", async () => {
  const pending = await loopback(project);
  try {
    const code = await pending.authorize(request(pending.callback).href, async () => {
      const wrong = await fetch(pending.callback + "b?code=sample-1234");
      expect(wrong.status).toBe(404);
      const response = await fetch(pending.callback + "?code=sample-1234");
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(await response.text()).not.toContain("sample-1234");
    });
    expect(code).toBe("sample-1234");
    await expect(pending.authorize(request(pending.callback).href, async () => {})).rejects.toThrow();
  } finally {
    pending.cancel();
  }
});

it("only opens the selected Supabase project and the pending Google PKCE flow", () => {
  const local = "http://127.0.0.1:51001/auth/callback/random";
  const url = request(local);
  expect(authorizationURL(url.href, project, local)).toBe(true);
  expect(authorizationURL(url.href, project, local + "wrong")).toBe(false);
  for (const field of ["provider", "redirect_to", "code_challenge_method", "code_challenge"]) {
    const other = request(local);
    other.searchParams.set(field, "invalid");
    expect(authorizationURL(other.href, project, local)).toBe(false);
  }
  expect(authorizationURL(url.href + "&provider=google", project, local)).toBe(false);
  url.hostname += ".invalid";
  expect(authorizationURL(url.href, project, local)).toBe(false);
  expect(validateProject(project, "sb_publishable_" + "x".repeat(25))).toBe(true);
  expect(validateProject(project, "admin")).toBe(false);
  expect(validateProject(project + "/extra", "sb_publishable_" + "x".repeat(25))).toBe(false);
});

it("accepts the installed SDK's PKCE request without contacting Google or Supabase", async () => {
  const storage = new Map<string, string>();
  const client = createClient(project, "sb_publishable_" + "x".repeat(24), {
    global: { fetch: async () => { throw new Error("Unexpected network request"); } },
    auth: {
      autoRefreshToken: false,
      detectSessionInUrl: false,
      flowType: "pkce",
      storage: {
        getItem: (key) => storage.get(key) ?? null,
        setItem: (key, value) => { storage.set(key, value); },
        removeItem: (key) => { storage.delete(key); },
      },
    },
  });
  const pending = await loopback(project);
  try {
    const result = await client.auth.signInWithOAuth({
      provider: "google", options: { redirectTo: pending.callback, skipBrowserRedirect: true },
    });
    expect(result.error).toBeNull();
    expect(authorizationURL(result.data.url!, project, pending.callback)).toBe(true);
    expect([...storage.keys()].some((key) => key.endsWith("-code-verifier"))).toBe(true);
  } finally {
    pending.cancel();
    client.auth.stopAutoRefresh();
  }
});

it("keeps desktop hooks optional, validates accelerators and prevents duplicate bindings", () => {
  expect(validDesktop(initialDesktop)).toBe(true);
  expect(validDesktop({ ...initialDesktop, floating: "Control+Alt+T" })).toBe(true);
  expect(validDesktop({ ...initialDesktop, add: "Control+Alt+Shift+N" })).toBe(true);
  expect(validDesktop({ ...initialDesktop, panelStyle: "scenery" })).toBe(true);
  expect(validDesktop({ ...initialDesktop, panelStyle: "unknown" as never })).toBe(false);
  expect(validDesktop({ ...initialDesktop, focus: "Alt+F4" })).toBe(false);
  expect(validDesktop({ ...initialDesktop, focus: "Alt+Shift+P", toggle: "Alt+Shift+P" })).toBe(false);
  expect(validDesktop({ ...initialDesktop, add: "Control+Alt+Shift+P", toggle: "Control+Alt+Shift+P" })).toBe(false);
});
