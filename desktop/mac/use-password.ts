import { useEffect, useState } from "react";
import { digits } from "@/features/sign-in/use-auth-form";
import type { Translate } from "@/features/workspace/model";
import { navigate } from "@/lib/desktop";
import { browserClient } from "@/lib/supabase/browser";

type Problem = "denied" | "unconfirmed" | "taken" | "weak" | "closed" | "unmailable" | "limit" | "network" | "code" | "send" | "register" | "signin";
type Step = "signin" | "register" | "code" | "link" | "resend";

const problems: Record<string, Problem> = {
  invalid_credentials: "denied",
  user_already_exists: "taken",
  email_exists: "taken",
  weak_password: "weak",
  signup_disabled: "closed",
  email_provider_disabled: "closed",
  email_address_not_authorized: "unmailable",
};
const fallback: Record<Step, Problem> = { signin: "signin", link: "signin", register: "register", code: "code", resend: "send" };

// Signing in and joining with an email address and a password.
export function usePassword(t: Translate) {
  const [joining, setJoining] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState<Step | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const [problem, setProblem] = useState<Problem | null>(null);
  const errors: Record<Problem, string> = {
    denied: t("That email or password is wrong. If you joined with a code or Google, use that instead.", "الإيميل أو كلمة السر غلط. لو سجّلت بكود أو بجوجل، ادخل بنفس الطريقة."),
    unconfirmed: t("Your email isn’t confirmed yet. Open the link or type the code first.", "الإيميل لسه ما اتأكدش. افتح اللينك أو اكتب الكود الأول."),
    taken: t("This email already has an account. Sign in instead.", "الإيميل ده ليه حساب بالفعل. سجّل دخولك بيه."),
    weak: t("That password is too easy to guess. Choose a stronger one.", "كلمة السر دي سهلة. اختار واحدة أقوى."),
    closed: t("This server doesn’t accept new accounts with a password.", "السيرفر ده مش بيقبل حسابات جديدة بكلمة سر."),
    unmailable: t("This server can’t send mail to that address.", "السيرفر ده ما يقدرش يبعت على الإيميل ده."),
    limit: t("Too many tries. Please wait a little and try again.", "محاولات كتير. استنى شوية وجرّب تاني."),
    network: t("Check your connection and try again.", "اتأكد من الإنترنت وجرّب تاني."),
    code: t("That code is incorrect or expired. Try again or request another.", "الكود غلط أو انتهت صلاحيته. جرّب تاني أو اطلب كود جديد."),
    send: t("We couldn’t send the mail. Try again.", "ماقدرناش نبعت الإيميل. جرّب تاني."),
    register: t("We couldn’t create the account. Check the details and try again.", "ماقدرناش نعمل الحساب. راجع البيانات وجرّب تاني."),
    signin: t("We couldn’t sign you in. Try again.", "ماقدرناش ندخّلك. جرّب تاني."),
  };
  useEffect(() => {
    if (!cooldown) return;
    const id = setTimeout(() => setCooldown((seconds) => Math.max(0, seconds - 1)), 1000);
    return () => clearTimeout(id);
  }, [cooldown]);

  function explain(step: Step, error: { status?: number; code?: string }) {
    if (error.code === "email_not_confirmed") {
      setConfirming(true);
      if (step === "link") setProblem("unconfirmed");
    } else setProblem(!error.status ? "network" : error.status === 429 ? "limit" : problems[error.code ?? ""] ?? fallback[step]);
  }

  async function run(step: Step) {
    if (busy || (step === "resend" && cooldown)) return;
    setBusy(step);
    setProblem(null);
    const address = email.trim();
    try {
      const { auth } = browserClient();
      if (step === "resend") {
        const { error } = await auth.resend({ type: "signup", email: address });
        if (error) explain(step, error);
        if (!error || error.status === 429) setCooldown(60);
      } else if (step === "register") {
        const { data, error } = await auth.signUp({ email: address, password });
        if (error) explain(step, error);
        else if (data.session) navigate("/today");
        // An address that is taken comes back as a user without any way to sign in.
        else if (!data.user?.identities?.length) setProblem("taken");
        else {
          setCooldown(60);
          setCode("");
          setConfirming(true);
        }
      } else {
        const { data, error } = step === "code"
          ? await auth.verifyOtp({ type: "email", email: address, token: code })
          : await auth.signInWithPassword({ email: address, password });
        if (error) explain(step, error);
        else if (data.session) navigate("/today");
        else setProblem(fallback[step]);
      }
    } catch {
      setProblem("network");
    } finally {
      setBusy(null);
    }
  }

  return {
    joining, email, password, code, confirming, busy, cooldown,
    message: problem && errors[problem],
    setEmail, setPassword,
    setCode: (value: string) => setCode(digits(value)),
    submit: () => void run(confirming ? "code" : joining ? "register" : "signin"),
    opened: () => void run("link"),
    resend: () => void run("resend"),
    turn: () => { setJoining(!joining); setProblem(null); },
    change: () => { setConfirming(false); setCode(""); setProblem(null); },
  };
}
