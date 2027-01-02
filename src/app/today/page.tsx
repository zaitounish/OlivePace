import { redirect } from "next/navigation";
import { requestPreferences } from "@/lib/request-preferences";
import { verifiedAccount } from "@/lib/supabase/server";
import { Account } from "@/features/sync/shared-account";

export default async function TodayPage() {
  const owner = await verifiedAccount();
  if (!owner) redirect("/sign-in");
  return <Account owner={owner.id} email={owner.email} preferences={await requestPreferences()} />;
}
