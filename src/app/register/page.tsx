"use client";

import * as React from "react";
import Link from "next/link";
import { Church, Loader2, CheckCircle2, ArrowRight, Heart } from "lucide-react";
import { Input, Label, FieldError } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { LeaderAutocomplete } from "@/components/registration/leader-autocomplete";
import { useToast } from "@/components/ui/toast";

interface FormState {
  first_name: string;
  last_name: string;
  barangay: string;
  city: string;
  country: string;
  mobile: string;
  birthday: string;
  email: string;
}

const EMPTY: FormState = {
  first_name: "",
  last_name: "",
  barangay: "",
  city: "",
  country: "Philippines",
  mobile: "",
  birthday: "",
  email: "",
};

export default function RegisterPage() {
  const { success, error: toastError } = useToast();
  const [form, setForm] = React.useState<FormState>(EMPTY);
  const [leader, setLeader] = React.useState<{ id: string; name: string } | null>(null);
  const [errors, setErrors] = React.useState<Partial<Record<keyof FormState, string>>>({});
  const [submitting, setSubmitting] = React.useState(false);
  const [done, setDone] = React.useState(false);

  const set = (k: keyof FormState) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setForm((f) => ({ ...f, [k]: e.target.value }));
    setErrors((prev) => ({ ...prev, [k]: undefined }));
  };

  const validate = (): boolean => {
    const next: typeof errors = {};
    if (!form.first_name.trim()) next.first_name = "Required.";
    if (!form.last_name.trim()) next.last_name = "Required.";
    if (!form.city.trim()) next.city = "Required.";
    if (!form.country.trim()) next.country = "Required.";
    if (form.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) {
      next.email = "Enter a valid email.";
    }
    if (!leader) next.first_name = next.first_name; // leader validated separately below
    setErrors(next);
    return Object.keys(next).length === 0 && !!leader;
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) {
      if (!leader) toastError("Network leader required", "Please search and select your network leader.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/registrations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          network_leader_id: leader!.id,
          network_leader_name: leader!.name,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toastError("Could not submit", data.error || "Please try again.");
        return;
      }
      success("Registration received!", data.message ?? "Your campus admin will review it shortly.");
      setDone(true);
    } catch {
      toastError("Network error", "Please check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  };

  if (done) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-6">
        <div className="w-full max-w-md text-center">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-success-soft">
            <CheckCircle2 className="h-8 w-8 text-success" />
          </div>
          <h1 className="mt-6 text-2xl font-bold tracking-tight">You&apos;re registered!</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Thank you for joining LifeChurch. Your registration has been received and is pending
            approval from your campus admin. Once approved, you&apos;ll get your member ID and QR code.
          </p>
          <Button asChild className="mt-6">
            <Link href="/register">Register another member</Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background lg:grid lg:grid-cols-2">
      {/* Left: welcome panel (desktop only) */}
      <div className="relative hidden flex-col justify-between overflow-hidden bg-primary p-12 text-primary-foreground lg:flex">
        <div
          className="pointer-events-none absolute inset-0 opacity-20"
          style={{
            backgroundImage:
              "radial-gradient(circle at 20% 20%, white 0, transparent 35%), radial-gradient(circle at 80% 70%, white 0, transparent 30%)",
          }}
        />
        <Link href="/sign-in" className="relative flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/15 backdrop-blur">
            <Church className="h-6 w-6" />
          </div>
          <div>
            <div className="text-lg font-bold">LifeChurch</div>
            <div className="text-xs text-primary-foreground/70">Join our family</div>
          </div>
        </Link>
        <div className="relative max-w-md">
          <Heart className="mb-4 h-8 w-8 text-primary-foreground/80" />
          <h1 className="text-3xl font-bold leading-tight">Welcome home.</h1>
          <p className="mt-4 text-sm text-primary-foreground/80">
            Register as a member and become part of a growing, caring community.
            Get your own QR code for easy check-in at every service.
          </p>
        </div>
        <div className="relative text-xs text-primary-foreground/60">
          Your information is kept private and secure.
        </div>
      </div>

      {/* Right: form */}
      <div className="flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md">
          <div className="mb-6 lg:hidden">
            <div className="mb-2 flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary text-primary-foreground">
                <Church className="h-5 w-5" />
              </div>
              <div className="text-base font-bold">LifeChurch</div>
            </div>
          </div>

          <h2 className="text-2xl font-bold tracking-tight">Member Registration</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Fill in your details below. Fields marked * are required.
          </p>

          <form onSubmit={submit} className="mt-6 space-y-4" noValidate>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="first_name">First Name *</Label>
                <Input id="first_name" value={form.first_name} onChange={set("first_name")} className="mt-1.5" autoComplete="given-name" />
                <FieldError>{errors.first_name}</FieldError>
              </div>
              <div>
                <Label htmlFor="last_name">Last Name *</Label>
                <Input id="last_name" value={form.last_name} onChange={set("last_name")} className="mt-1.5" autoComplete="family-name" />
                <FieldError>{errors.last_name}</FieldError>
              </div>
            </div>

            <div>
              <Label htmlFor="barangay">Barangay Address</Label>
              <Input id="barangay" value={form.barangay} onChange={set("barangay")} className="mt-1.5" placeholder="Barangay / subdivision" />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="city">City *</Label>
                <Input id="city" value={form.city} onChange={set("city")} className="mt-1.5" />
                <FieldError>{errors.city}</FieldError>
              </div>
              <div>
                <Label htmlFor="country">Country *</Label>
                <Input id="country" value={form.country} onChange={set("country")} className="mt-1.5" />
                <FieldError>{errors.country}</FieldError>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="mobile">Mobile Number</Label>
                <Input id="mobile" type="tel" value={form.mobile} onChange={set("mobile")} className="mt-1.5" placeholder="0917 123 4567" autoComplete="tel" />
              </div>
              <div>
                <Label htmlFor="birthday">Birthday</Label>
                <Input id="birthday" type="date" value={form.birthday} onChange={set("birthday")} className="mt-1.5" />
              </div>
            </div>

            <div>
              <Label htmlFor="email">Email Address</Label>
              <Input id="email" type="email" value={form.email} onChange={set("email")} className="mt-1.5" placeholder="you@example.com" autoComplete="email" />
              <FieldError>{errors.email}</FieldError>
            </div>

            <div>
              <Label>Network Leader *</Label>
              <p className="mb-1.5 text-xs text-muted-foreground">
                Search for your assigned leader — selection is required (no manual entry).
              </p>
              <LeaderAutocomplete value={leader} onChange={setLeader} />
              {!leader && errors.first_name === undefined && (
                <p className="mt-1.5 text-xs text-muted-foreground">Pick your leader from the search results.</p>
              )}
            </div>

            <Button type="submit" size="lg" className="w-full" disabled={submitting}>
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <>Submit Registration <ArrowRight className="h-4 w-4" /></>}
            </Button>
          </form>

          <p className="mt-6 text-center text-xs text-muted-foreground">
            Already a member?{" "}
            <Link href="/sign-in" className="font-medium text-primary hover:underline">
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
