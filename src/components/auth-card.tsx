"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { useForm, type Resolver } from "react-hook-form";
import { toast } from "sonner";

import { getBrowserClient } from "@/lib/supabase/client";
import {
  forgotSchema,
  signInSchema,
  signUpSchema,
} from "@/lib/validation/auth";

type Mode = "login" | "signup" | "forgot";

type FormValues = {
  email: string;
  password: string;
  fullName: string;
};

const COPY: Record<
  Mode,
  { title: string; subtitle: string; submit: string; done: string }
> = {
  login: {
    title: "Welcome back",
    subtitle: "Log in to your board.",
    submit: "Log in",
    done: "Logged in.",
  },
  signup: {
    title: "Make an account",
    subtitle: "One account for your whole neighbourhood.",
    submit: "Create account",
    done: "Check your email to confirm.",
  },
  forgot: {
    title: "Reset your password",
    subtitle: "We will send you a link.",
    submit: "Send reset link",
    done: "Check your email for the reset link.",
  },
};

export function AuthCard({ mode }: { mode: Mode }) {
  const router = useRouter();
  const [sent, setSent] = useState(false);
  const [sentEmail, setSentEmail] = useState("");
  const [resending, setResending] = useState(false);
  const schema =
    mode === "signup" ? signUpSchema : mode === "forgot" ? forgotSchema : signInSchema;

  const form = useForm<FormValues>({
    // Login/forgot only validate the fields that mode actually posts, so the
    // resolver's output is a subset of FormValues. The shared defaultValues
    // keep the object shape identical at runtime.
    resolver: zodResolver(schema) as unknown as Resolver<FormValues>,
    defaultValues: { email: "", password: "", fullName: "" },
    mode: "onBlur",
  });

  const submitting = form.formState.isSubmitting;

  async function onSubmit(values: FormValues) {
    const supabase = getBrowserClient();

    if (mode === "login") {
      const { error } = await supabase.auth.signInWithPassword({
        email: values.email,
        password: values.password,
      });
      if (error) {
        toast.error(error.message);
        return;
      }
      toast.success(COPY.login.done);
      // Honour the `?next=` the proxy attached when it bounced us here.
      const next = new URLSearchParams(window.location.search).get("next");
      router.push(next && next.startsWith("/") ? next : "/home");
      router.refresh();
      return;
    }

    if (mode === "signup") {
      const { data, error } = await supabase.auth.signUp({
        email: values.email,
        password: values.password,
        options: {
          data: { full_name: values.fullName },
          emailRedirectTo: `${window.location.origin}/onboarding`,
        },
      });
      if (error) {
        toast.error(error.message);
        return;
      }
      if (data.session) {
        toast.success("Account created.");
        router.push("/onboarding");
        router.refresh();
        return;
      }
      setSent(true);
      setSentEmail(values.email);
      toast.success(COPY.signup.done);
      return;
    }

    const { error } = await supabase.auth.resetPasswordForEmail(values.email, {
      redirectTo: `${window.location.origin}/settings`,
    });
    if (error) {
      toast.error(error.message);
      return;
    }
    setSent(true);
    toast.success(COPY.forgot.done);
  }

  async function signInWithGoogle() {
    const supabase = getBrowserClient();
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/home` },
    });
    if (error) toast.error(error.message);
  }

  const showPassword = mode !== "forgot";

  return (
    <div className="mx-auto grid w-full max-w-5xl gap-12 px-4 py-14 sm:px-6 lg:grid-cols-2 lg:items-start lg:gap-16 lg:py-20">
      <div className="mx-auto w-full max-w-md lg:mx-0">
        <p className="eyebrow">
          {mode === "signup" ? "नयाँ खाता" : "पोस्टर · Poster"}
        </p>
        <h1 className="mt-3 text-4xl">{COPY[mode].title}</h1>
        <p className="mt-2 text-ink-soft">{COPY[mode].subtitle}</p>

        {sent ? (
          <div className="notice mt-8 p-6">
            <p className="text-base leading-relaxed">
              Sent. Check your inbox — the link is valid for a short while.
            </p>
            {mode === "signup" ? (
              <button
                type="button"
                disabled={resending}
                className="btn btn-ghost mt-5 ml-3 disabled:opacity-60"
                onClick={async () => {
                  if (resending || !sentEmail) return;
                  setResending(true);
                  const { error } = await getBrowserClient().auth.resend({
                    type: "signup",
                    email: sentEmail,
                    options: {
                      emailRedirectTo: `${window.location.origin}/onboarding`,
                    },
                  });
                  setResending(false);
                  if (error) toast.error(error.message);
                  else toast.success("Confirmation email sent again.");
                }}
              >
                {resending ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                ) : null}
                Resend email
              </button>
            ) : null}
            <Link href="/login" className="btn btn-ghost mt-5">
              Back to log in
            </Link>
          </div>
        ) : (
          <>
            <form
              onSubmit={form.handleSubmit(onSubmit)}
              noValidate
              className="mt-8 space-y-4"
            >
              {mode === "signup" && (
                <Field
                  label="Full name"
                  error={form.formState.errors.fullName?.message}
                >
                  <input
                    {...form.register("fullName")}
                    type="text"
                    autoComplete="name"
                    placeholder="Sita Shrestha"
                    className="w-full rounded-md border border-line-strong bg-card px-3.5 py-2.5 text-base text-ink outline-none focus:border-crimson focus-visible:ring-2 focus-visible:ring-crimson/30"
                  />
                </Field>
              )}

              <Field
                label="Email"
                error={form.formState.errors.email?.message}
              >
                <input
                  {...form.register("email")}
                  type="email"
                  autoComplete="email"
                  placeholder="you@example.com"
                  className="w-full rounded-md border border-line-strong bg-card px-3.5 py-2.5 text-base text-ink outline-none focus:border-crimson focus-visible:ring-2 focus-visible:ring-crimson/30"
                />
              </Field>

              {showPassword && (
                <Field
                  label="Password"
                  error={form.formState.errors.password?.message}
                  hint={mode === "signup" ? "8 characters minimum." : undefined}
                >
                  <input
                    {...form.register("password")}
                    type="password"
                    autoComplete={
                      mode === "signup" ? "new-password" : "current-password"
                    }
                    placeholder="••••••••"
                    className="w-full rounded-md border border-line-strong bg-card px-3.5 py-2.5 text-base text-ink outline-none focus:border-crimson focus-visible:ring-2 focus-visible:ring-crimson/30"
                  />
                </Field>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="btn btn-primary w-full"
              >
                {submitting && (
                  <Loader2
                    className="h-4 w-4 animate-spin"
                    aria-hidden="true"
                  />
                )}
                {COPY[mode].submit}
              </button>
            </form>

            {mode !== "forgot" && (
              <>
                <div className="my-6 flex items-center gap-4">
                  <span className="h-px flex-1 bg-line" aria-hidden="true" />
                  <span className="mono text-stone">or</span>
                  <span className="h-px flex-1 bg-line" aria-hidden="true" />
                </div>

                <button
                  type="button"
                  onClick={signInWithGoogle}
                  className="btn btn-ghost w-full"
                >
                  Continue with Google
                </button>
              </>
            )}

            <div className="mt-7 flex flex-col gap-2 text-sm text-ink-soft">
              {mode === "login" && (
                <>
                  <Link
                    href="/forgot-password"
                    className="underline decoration-line-strong underline-offset-4 hover:text-ink"
                  >
                    Forgot your password?
                  </Link>
                  <p>
                    No account yet?{" "}
                    <Link
                      href="/signup"
                      className="font-semibold text-ink underline decoration-line-strong underline-offset-4 hover:bg-amber hover:text-on-accent"
                    >
                      Create one
                    </Link>
                  </p>
                </>
              )}
              {mode === "signup" && (
                <p>
                  Already have one?{" "}
                  <Link
                    href="/login"
                    className="font-semibold text-ink underline decoration-line-strong underline-offset-4 hover:bg-amber hover:text-on-accent"
                  >
                    Log in
                  </Link>
                </p>
              )}
              {mode === "forgot" && (
                <p>
                  Remembered it?{" "}
                  <Link
                    href="/login"
                    className="font-semibold text-ink underline decoration-line-strong underline-offset-4 hover:bg-amber hover:text-on-accent"
                  >
                    Log in
                  </Link>
                </p>
              )}
            </div>
          </>
        )}
      </div>

      {/* The other side of the door: what the board holds once you are in.
          Decorative — hidden from assistive tech and on small screens. */}
      <aside
        aria-hidden="true"
        className="hidden border border-board bg-board p-8 lg:block xl:p-10"
      >
        <p className="eyebrow">कोठमा के छ · From the board</p>
        <p className="mt-7 font-display text-4xl leading-[1.05] text-paper xl:text-5xl">
          Water cut, road dug up, a room going spare — your street, posted by
          the people actually there.
        </p>

        <div className="mt-8 border border-line-strong bg-card p-5">
          <div className="flex items-center justify-between gap-3">
            <span className="chip">पानी आपूर्ति</span>
            <span className="mono text-xs text-stone">२ मिनेअघ</span>
          </div>
          <p className="mt-3 font-display text-2xl leading-tight text-ink">
            पानी आपूर्ति बन्द
          </p>
          <p className="mt-2 text-sm leading-relaxed text-ink-soft">
            सन्ध्या ६ बजेदेखि १० बजेसम्म। Baneshwar, Kathmandu — main line
            repair, tanker service on request.
          </p>
          <div className="mt-4 flex items-center justify-between border-t border-line pt-3">
            <span className="mono text-xs text-stone">काठमाडौँ</span>
            <span className="mono text-xs text-stone">05:42</span>
          </div>
        </div>

        <ul className="mt-6 flex flex-wrap gap-2">
          {["कोठा", "रोजगारी", "सडक बन्द", "ट्युसन", "हराएको भेट्यो"].map(
            (label) => (
              <li
                key={label}
                className="chip border-amber/40 bg-amber/10 text-amber"
              >
                {label}
              </li>
            ),
          )}
        </ul>
      </aside>
    </div>
  );
}

function Field({
  label,
  error,
  hint,
  children,
}: {
  label: string;
  error?: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.1em] text-stone">
        {label}
      </span>
      {children}
      {error ? (
        <span className="mt-1.5 block text-xs font-medium text-crimson">
          {error}
        </span>
      ) : hint ? (
        <span className="mt-1.5 block text-xs text-stone">{hint}</span>
      ) : null}
    </label>
  );
}
