"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Church, Loader2, Lock, Mail, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Label, FieldError } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";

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

export default function SignInPage() {
  const router = useRouter();
  const { error: showError } = useToast();
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [errors, setErrors] = React.useState<{ email?: string; password?: string }>({});
  const [loading, setLoading] = React.useState(false);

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
          <Sparkles className="mb-4 h-8 w-8 text-primary-foreground/80" />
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

          <form onSubmit={submit} className="mt-8 space-y-4" noValidate>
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
