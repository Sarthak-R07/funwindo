"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowRight, Eye, EyeOff, Lock, ShieldCheck } from "lucide-react";
import { FunWindoLogo } from "@/components/brand/FunWindoLogo";
import {
  adminFetch,
  getDefaultAdminRoute,
  type AdminRole,
  type AdminUserSession,
} from "@/lib/admin-client";

interface LoginResponse {
  ok: true;
  user: AdminUserSession;
}

interface MeResponse {
  ok: true;
  user: AdminUserSession;
}

const DEV_DEMO_ACCOUNTS: ReadonlyArray<{
  role: AdminRole;
  label: string;
  email: string;
}> =
  process.env.NODE_ENV !== "production"
    ? [
        { role: "SUPER_ADMIN", label: "Super Admin", email: "superadmin@funwindo.com" },
        { role: "EVENT_MANAGER", label: "Event Manager", email: "events@funwindo.com" },
        { role: "SUPPORT", label: "Support", email: "support@funwindo.com" },
        { role: "FINANCE", label: "Finance", email: "finance@funwindo.com" },
        { role: "GATE_STAFF", label: "Gate Staff", email: "gate@funwindo.com" },
      ]
    : [];

function resolvePostLoginDestination(
  role: AdminRole,
  nextParam: string | null,
): string {
  if (role === "GATE_STAFF") {
    return "/admin/checkin";
  }
  if (
    nextParam &&
    nextParam.startsWith("/admin") &&
    !nextParam.startsWith("/admin/login")
  ) {
    return nextParam;
  }
  return getDefaultAdminRoute(role);
}

function AdminLoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextParam = searchParams.get("next");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    adminFetch<MeResponse>("/api/admin/auth/me").then((res) => {
      if (active && res.ok) {
        router.replace(resolvePostLoginDestination(res.data.user.role, nextParam));
      }
    });
    return () => {
      active = false;
    };
  }, [nextParam, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setSubmitting(true);

    const res = await adminFetch<LoginResponse>("/api/admin/auth/login", {
      method: "POST",
      body: { email: email.trim(), password },
    });

    if (!res.ok) {
      setErrorMessage(res.error);
      setSubmitting(false);
      return;
    }

    router.replace(resolvePostLoginDestination(res.data.user.role, nextParam));
  };

  return (
    <div className="min-h-screen bg-[#090F24] text-slate-100 flex flex-col justify-between px-4 py-8 sm:px-6">
      <div className="mx-auto flex w-full max-w-5xl items-center justify-between">
        <Link href="/" className="inline-flex items-center gap-2 focus:outline-none">
          <FunWindoLogo variant="light" showTagline size="sm" />
        </Link>
        <Link
          href="/"
          className="rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-white/10"
        >
          Back to Storefront
        </Link>
      </div>

      <main className="mx-auto my-8 w-full max-w-md">
        <div className="rounded-2xl border border-white/10 bg-white p-6 text-slate-900 shadow-2xl sm:p-8">
          <div className="flex items-center gap-2.5 text-xs font-semibold tracking-[0.14em] text-[#1D4ED8] uppercase">
            <ShieldCheck className="h-4 w-4 text-[#F97316]" />
            FunWindo RBAC Access
          </div>
          <h1 className="mt-2 font-display text-2xl font-bold text-[#090F24]">
            Admin & Gate Sign In
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Sign in with your FunWindo operations account to manage listings, bookings, payouts, or gate check-ins.
          </p>

          {errorMessage && (
            <div
              role="alert"
              className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm font-medium text-rose-700"
            >
              {errorMessage}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="admin-email"
                className="block text-xs font-semibold tracking-wide text-slate-700 uppercase"
              >
                Work Email
              </label>
              <input
                id="admin-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@funwindo.com"
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1D4ED8] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="admin-password"
                className="block text-xs font-semibold tracking-wide text-slate-700 uppercase"
              >
                Password
              </label>
              <div className="relative mt-1.5">
                <input
                  id="admin-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-3.5 pr-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1D4ED8] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-400 hover:text-slate-700"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#090F24] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#1A1038] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Lock className="h-4 w-4 text-[#E2B74B]" />
              <span>{submitting ? "Signing in..." : "Sign In to Console"}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          {process.env.NODE_ENV !== "production" && DEV_DEMO_ACCOUNTS.length > 0 && (
            <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50/70 p-3.5">
              <p className="text-[11px] font-bold tracking-wide text-amber-900 uppercase">
                Local Dev Role Selector
              </p>
              <p className="mt-1 text-xs text-amber-800">
                Click any role to populate its email, then enter the{" "}
                <code className="rounded bg-amber-100 px-1 py-0.5 text-[11px]">
                  SEED_ADMIN_PASSWORD
                </code>{" "}
                configured in your local{" "}
                <code className="rounded bg-amber-100 px-1 py-0.5 text-[11px]">
                  .env
                </code>
                .
              </p>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {DEV_DEMO_ACCOUNTS.map((acct) => (
                  <button
                    key={acct.email}
                    type="button"
                    onClick={() => {
                      setEmail(acct.email);
                      setErrorMessage(null);
                    }}
                    className="rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-xs font-medium text-amber-950 transition hover:bg-amber-100"
                  >
                    {acct.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </main>

      <footer className="mx-auto w-full max-w-5xl text-center text-xs text-slate-400">
        FunWindo Operations Console • Protected by signed httpOnly sessions & immutable audit logs
      </footer>
    </div>
  );
}

export default function AdminLoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#090F24] text-sm text-slate-300">
          Loading sign in...
        </div>
      }
    >
      <AdminLoginForm />
    </Suspense>
  );
}
