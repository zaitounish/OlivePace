import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { publicConfig } from "./config";

export async function serverClient(writable = false) {
  const options = publicConfig();
  if (!options) return null;
  const jar = await cookies();
  return createServerClient(options.url, options.key, {
    cookies: {
      getAll: () => jar.getAll(),
      setAll(entries) {
        // The proxy handles refresh cookies for read-only Server Components.
        if (writable) for (const { name, value, options } of entries) jar.set(name, value, options);
      },
    },
  });
}

export async function verifiedAccount() {
  const client = await serverClient();
  if (!client) return null;
  try {
    const {
      data: { user },
      error,
    } = await client.auth.getUser();
    return !error && user?.email_confirmed_at ? { id: user.id, email: user.email } : null;
  } catch {
    return null;
  }
}

export async function verifiedUser() {
  return (await verifiedAccount())?.id ?? null;
}
