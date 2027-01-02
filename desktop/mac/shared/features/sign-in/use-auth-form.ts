import { useEffect, useState } from "react";
import { desktopHost, navigate } from "@/lib/desktop";
import { publicConfig } from "@/lib/supabase/config";
import { browserClient } from "@/lib/supabase/browser";
import type { Locale } from "@/lib/preferences";

type Problem = "send" | "code" | "google" | "network" | "limit";
type Method = "email" | "code" | "google";

// Six digits of either script.
export const digits = (value: string) => value
  .replace(/[٠-٩]/g, (v) => String(v.charCodeAt(0) - 1632))
  .replace(/\D/g, "")
  .slice(0, 6);

export function useAuthForm(locale: Locale) {
  const t = (en: string, ar: string) => (locale === "en" ? en : ar);
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState<Method | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const [problem, setProblem] = useState<Problem | null>(null);
  const errors = {
    send: t(
      "We couldn’t send the code. Check your email address and retry.",
      "ماقدرناش نبعت الكود. راجع الإيميل وجرّب تاني.",
    ),
    code: t(
      "That code is incorrect or expired. Try again or request another.",
      "الكود غلط أو انتهت صلاحيته. جرّب تاني أو اطلب كود جديد.",
    ),
    google: t("Google sign-in didn’t complete. Try again.", "تسجيل الدخول بجوجل ماكملش. جرّب تاني."),
    network: t("Check your connection and try again.", "اتأكد من الإنترنت وجرّب تاني."),
    limit: t("Please wait before requesting another code.", "استنى شوية قبل ما تطلب كود تاني."),
  };
  useEffect(() => {
    if (!cooldown) return;
    const id = setTimeout(() => setCooldown((seconds) => Math.max(0, seconds - 1)), 1000);
    return () => clearTimeout(id);
  }, [cooldown]);

  async function authenticate(method: Method) {
    if (busy || (method === "email" && cooldown)) return;
    setBusy(method);
    setProblem(null);
    try {
      const { auth } = browserClient();
      if (method === "google") {
        const host = desktopHost();
        const redirectTo = host ? await host.callback(publicConfig()!.url) : location.origin + "/auth/callback";
        const { data, error } = await auth.signInWithOAuth({
          provider: "google",
          options: { redirectTo, skipBrowserRedirect: !!host },
        });
        if (error) setProblem("google");
        else if (host) {
          const code = await host.authorize(data.url);
          const result = await auth.exchangeCodeForSession(code, data.flowId ? { flowId: data.flowId } : undefined);
          if (result.error || !result.data.session) setProblem("google");
          else navigate("/today");
        }
      } else if (method === "email") {
        const { error } = await auth.signInWithOtp({ email: email.trim() });
        if (error) {
          setProblem(error.status === 429 ? "limit" : "send");
          if (error.status === 429) setCooldown(60);
          return;
        }
        setCooldown(60);
        setCode("");
        setSent(true);
      } else {
        const { data, error } = await auth.verifyOtp({ type: "email", email: email.trim(), token: code });
        if (error || !data.session) {
          setProblem("code");
          return;
        }
        navigate("/today");
      }
    } catch {
      setProblem(method === "google" ? "google" : "network");
    } finally {
      setBusy(null);
    }
  }

  return {
    email, code, sent, busy, cooldown,
    message: problem && errors[problem],
    setEmail,
    setCode: (value: string) => setCode(digits(value)),
    submit: () => void authenticate(sent ? "code" : "email"),
    resend: () => void authenticate("email"),
    google: () => void authenticate("google"),
    change: () => {
      setSent(false);
      setCode("");
      setProblem(null);
    },
  };
}
