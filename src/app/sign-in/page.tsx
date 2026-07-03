"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Church, Loader2, Lock, Mail, Phone, MessageSquare, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Label, FieldError } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { authBrowser } from "@/lib/supabase/auth-browser";
import type { IconType } from "@/lib/utils";

interface DemoAccount {
  email: string;
  label: string;
  desc: string;
}

const DEMO_ACCOUNTS: DemoAccount[] = [
  { email: "admin@lifechurch.org", label: "Super Admin", desc: "Full access" },
  { email: "pastor@lifechurch.org", label: "Senior Pastor", desc: "Global dashboards" },
  { email: "campus@lifechurch.org", label: "Campus Admin", desc: "One church" },
  { email: "gate@lifechurch.org", label: "Gate Keeper", desc: "QR scanning" },
];

const ERROR_MESSAGES: Record<string, string> = {
  oauth_no_code: "Google sign-in was cancelled.",
  oauth_failed: "Google sign-in failed. Please try again.",
  oauth_no_email: "We couldn't read your Google email.",
  no_account: "No LifeChurch account matches that Google account. Contact an admin.",
  account_inactive: "This account is inactive. Contact an admin.",
};

export default function SignInPage() {
  // useSearchParams requires a Suspense boundary in App Router.
  return (
    <React.Suspense fallback={<div className="grid min-h-screen place-items-center"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>}>
      <SignInForm />
    </React.Suspense>
  );
}

function SignInForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { error: showError, success: showSuccess } = useToast();

  const [tab, setTab] = React.useState<"email" | "phone">("email");

  // Email form
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [errors, setErrors] = React.useState<{ email?: string; password?: string }>({});
  const [loading, setLoading] = React.useState(false);

  // Phone form
  const [phone, setPhone] = React.useState("");
  const [code, setCode] = React.useState("");
  const [codeSent, setCodeSent] = React.useState(false);
  const [phoneLoading, setPhoneLoading] = React.useState<null | "send" | "verify">(null);

  // Show OAuth errors from the redirect URL.
  React.useEffect(() => {
    const err = searchParams.get("error");
    if (err) showError("Sign-in issue", ERROR_MESSAGES[err] ?? "Something went wrong.");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  // ---- Email/password submit ----
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const nextErrors: typeof errors = {};
    if (!email.trim()) nextErrors.email = "Email is required.";
    if (!password) nextErrors.password = "Password is required.";
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;

    setLoading(true);
    try {
      const res = await fetch("/api/auth/sign-in", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        showError("Sign in failed", data.error || "Please try again.");
        return;
      }
      router.push("/dashboard");
      router.refresh();
    } catch {
      showError("Network error", "Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  // ---- Google OAuth ----
  async function signInWithGoogle() {
    setLoading(true);
    try {
      const supabase = authBrowser();
      await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: `${window.location.origin}/auth/callback` },
      });
      // Browser redirects to Google — nothing else to do here.
    } catch {
      showError("Google sign-in failed", "Please try again.");
      setLoading(false);
    }
  }

  // ---- Phone OTP: send code ----
  async function sendCode(e: React.FormEvent) {
    e.preventDefault();
    if (phone.replace(/[^\d]/g, "").length < 9) {
      showError("Invalid number", "Enter your phone number including country code.");
      return;
    }
    setPhoneLoading("send");
    try {
      const res = await fetch("/api/auth/phone/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone }),
      });
      const data = await res.json();
      if (!res.ok) {
        showError("Couldn't send code", data.error || "Try again.");
        return;
      }
      setCodeSent(true);
      showSuccess("Code sent", `We texted a 6-digit code to ${data.sent_to}.`);
    } catch {
      showError("Network error", "Check your connection and try again.");
    } finally {
      setPhoneLoading(null);
    }
  }

  // ---- Phone OTP: verify ----
  async function verifyCode(e: React.FormEvent) {
    e.preventDefault();
    if (code.length < 4) {
      showError("Invalid code", "Enter the 6-digit code we sent.");
      return;
    }
    setPhoneLoading("verify");
    try {
      const res = await fetch("/api/auth/phone/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone, token: code }),
      });
      const data = await res.json();
      if (!res.ok) {
        showError("Verification failed", data.error || "Try again.");
        return;
      }
      router.push("/dashboard");
      router.refresh();
    } catch {
      showError("Network error", "Check your connection and try again.");
    } finally {
      setPhoneLoading(null);
    }
  }

  function quickFill(acct: DemoAccount) {
    setEmail(acct.email);
    setPassword("church123");
    setErrors({});
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      {/* Left: brand panel */}
      <div className="relative hidden flex-col justify-between overflow-hidden bg-primary p-12 text-primary-foreground lg:flex">
        <div
          className="pointer-events-none absolute inset-0 opacity-20"
          style={{
            backgroundImage:
              "radial-gradient(circle at 20% 20%, white 0, transparent 35%), radial-gradient(circle at 80% 70%, white 0, transparent 30%)",
          }}
        />
        <div className="relative flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/15 backdrop-blur">
            <Church className="h-6 w-6" />
          </div>
          <div>
            <div className="text-lg font-bold">LifeChurch Hub</div>
            <div className="text-xs text-primary-foreground/70">Global Management Platform</div>
          </div>
        </div>

        <div className="relative max-w-md">
          <Church className="mb-4 h-8 w-8 text-primary-foreground/80" />
          <h1 className="text-3xl font-bold leading-tight">
            One platform for every campus, worldwide.
          </h1>
          <p className="mt-4 text-sm text-primary-foreground/80">
            Track attendance, monitor growth, and care for every member — from a
            single Sunday service to a global movement.
          </p>
          <div className="mt-8 flex gap-8">
            <Stat value="61" label="Campuses" />
            <Stat value="1,455" label="Members" />
            <Stat value="3" label="Countries" />
          </div>
        </div>

        <div className="relative text-xs text-primary-foreground/60">
          Secure • Offline-ready • Built for church leadership
        </div>
      </div>

      {/* Right: form */}
      <div className="flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-sm">
          <div className="mb-8 lg:hidden">
            <div className="mb-3 flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary text-primary-foreground">
                <Church className="h-5 w-5" />
              </div>
              <div className="text-base font-bold">LifeChurch Hub</div>
            </div>
          </div>

          <h2 className="text-2xl font-bold tracking-tight">Welcome back</h2>
          <p className="mt-1 text-sm text-muted-foreground">Sign in to access your dashboard.</p>

          {/* Google Sign-In */}
          <button
            onClick={signInWithGoogle}
            disabled={loading}
            className="mt-6 flex w-full items-center justify-center gap-3 rounded-lg border border-border bg-card px-4 py-2.5 text-sm font-medium transition-colors hover:bg-muted disabled:opacity-50"
          >
            <GoogleIcon className="h-5 w-5" />
            {loading ? "Redirecting…" : "Continue with Google"}
          </button>

          {/* Divider */}
          <div className="my-6 flex items-center gap-3 text-xs text-muted-foreground">
            <div className="h-px flex-1 bg-border" />
            or sign in with
            <div className="h-px flex-1 bg-border" />
          </div>

          {/* Tabs: Email / Phone */}
          <div className="flex gap-1 rounded-lg bg-muted p-1">
            <TabButton active={tab === "email"} onClick={() => setTab("email")} icon={Mail} label="Email" />
            <TabButton active={tab === "phone"} onClick={() => setTab("phone")} icon={Phone} label="Phone" />
          </div>

          {/* Email form */}
          {tab === "email" && (
            <form onSubmit={submit} className="mt-4 space-y-4" noValidate>
              <div>
                <Label htmlFor="email">Email</Label>
                <div className="relative mt-1.5">
                  <Mail className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    id="email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@lifechurch.org"
                    className="pl-9"
                    autoComplete="email"
                    autoFocus
                  />
                </div>
                <FieldError>{errors.email}</FieldError>
              </div>

              <div>
                <Label htmlFor="password">Password</Label>
                <div className="relative mt-1.5">
                  <Lock className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    id="password"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="pl-9"
                    autoComplete="current-password"
                  />
                </div>
                <FieldError>{errors.password}</FieldError>
              </div>

              <Button type="submit" size="lg" className="w-full" disabled={loading}>
                {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : "Sign in"}
              </Button>
            </form>
          )}

          {/* Phone OTP form */}
          {tab === "phone" && (
            <div className="mt-4 space-y-4">
              {!codeSent ? (
                <form onSubmit={sendCode} className="space-y-4" noValidate>
                  <div>
                    <Label htmlFor="phone">Phone Number</Label>
                    <div className="relative mt-1.5">
                      <Phone className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        id="phone"
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+63 917 123 4567"
                        className="pl-9"
                        autoComplete="tel"
                        autoFocus
                      />
                    </div>
                    <p className="mt-1.5 flex items-center gap-1 text-xs text-muted-foreground">
                      <AlertCircle className="h-3 w-3" /> We&apos;ll text a 6-digit code.
                    </p>
                  </div>
                  <Button type="submit" size="lg" className="w-full" disabled={phoneLoading === "send"}>
                    {phoneLoading === "send" ? <Loader2 className="h-4 w-4 animate-spin" /> : <><MessageSquare className="h-4 w-4" /> Send Code</>}
                  </Button>
                </form>
              ) : (
                <form onSubmit={verifyCode} className="space-y-4" noValidate>
                  <div>
                    <Label htmlFor="code">Verification Code</Label>
                    <Input
                      id="code"
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={code}
                      onChange={(e) => setCode(e.target.value.replace(/[^\d]/g, ""))}
                      placeholder="123456"
                      className="mt-1.5 text-center text-lg tracking-[0.5em]"
                      autoFocus
                    />
                    <p className="mt-1.5 text-xs text-muted-foreground">Sent to {phone}. <button type="button" onClick={() => { setCodeSent(false); setCode(""); }} className="text-primary hover:underline">Change number</button></p>
                  </div>
                  <Button type="submit" size="lg" className="w-full" disabled={phoneLoading === "verify"}>
                    {phoneLoading === "verify" ? <Loader2 className="h-4 w-4 animate-spin" /> : "Verify & Sign In"}
                  </Button>
                </form>
              )}
            </div>
          )}

          <div className="mt-8">
            <div className="mb-3 flex items-center gap-3 text-xs text-muted-foreground">
              <div className="h-px flex-1 bg-border" />
              Demo accounts · password <code className="rounded bg-muted px-1.5 py-0.5">church123</code>
              <div className="h-px flex-1 bg-border" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              {DEMO_ACCOUNTS.map((a) => (
                <button
                  key={a.email}
                  onClick={() => quickFill(a)}
                  className="rounded-lg border border-border bg-card p-2.5 text-left transition-colors hover:border-primary/40 hover:bg-accent"
                >
                  <div className="text-xs font-semibold">{a.label}</div>
                  <div className="text-[10px] text-muted-foreground">{a.desc}</div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div>
      <div className="text-2xl font-bold">{value}</div>
      <div className="text-xs text-primary-foreground/70">{label}</div>
    </div>
  );
}

function TabButton({ active, onClick, icon: Icon, label }: { active: boolean; onClick: () => void; icon: IconType; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex flex-1 items-center justify-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors ${
        active ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
      }`}
    >
      <Icon className="h-4 w-4" /> {label}
    </button>
  );
}

/** Official Google "G" mark (multi-color) — inline so no extra asset needed. */
function GoogleIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
    </svg>
  );
}
