import { Account } from "@/features/sync/shared-account";

// Public, static fallback. Only the last verified local account can be opened offline.
export const dynamic = "force-static";

export default function OfflinePage() {
  return <Account preferences={{ locale: "en", theme: "system" }} />;
}
