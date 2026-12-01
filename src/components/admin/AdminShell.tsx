"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BarChart3,
  Building2,
  CalendarDays,
  CreditCard,
  ExternalLink,
  FileText,
  FolderTree,
  LayoutDashboard,
  LogOut,
  Menu,
  QrCode,
  ShieldAlert,
  ShieldCheck,
  Ticket,
  Users,
  X,
} from "lucide-react";
import { FunWindoLogo } from "@/components/brand/FunWindoLogo";
import {
  adminFetch,
  getDefaultAdminRoute,
  getRoleBadgeClasses,
  getRoleLabel,
  hasAnyClientPermission,
  type AdminPermission,
  type AdminUserSession,
} from "@/lib/admin-client";

interface AdminSessionContextValue {
  user: AdminUserSession;
  permissions: readonly AdminPermission[];
  refreshSession: () => Promise<void>;
}

const AdminSessionContext = createContext<AdminSessionContextValue | null>(null);

export function useAdminSession(): AdminSessionContextValue {
  const ctx = useContext(AdminSessionContext);
  if (!ctx) {
    throw new Error("useAdminSession must be used inside AdminShell");
  }
  return ctx;
}

interface NavItemConfig {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  permissions: readonly AdminPermission[];
  exact?: boolean;
}

interface NavGroupConfig {
  group: string;
  items: readonly NavItemConfig[];
}

const ADMIN_NAV_GROUPS: readonly NavGroupConfig[] = [
  {
    group: "Overview",
    items: [
      {
        href: "/admin",
        label: "Dashboard",
        icon: LayoutDashboard,
        permissions: ["dashboard:view"],
        exact: true,
      },
    ],
  },
  {
    group: "Catalog & Partners",
    items: [
      {
        href: "/admin/categories",
        label: "Categories",
        icon: FolderTree,
        permissions: ["categories:manage"],
      },
      {
        href: "/admin/listings",
        label: "Events & Listings",
        icon: CalendarDays,
        permissions: ["listings:manage", "dashboard:view"],
      },
      {
        href: "/admin/organizers",
        label: "Organizers",
        icon: Building2,
        permissions: ["organizers:view"],
      },
    ],
  },
  {
    group: "Operations & Finance",
    items: [
      {
        href: "/admin/bookings",
        label: "Bookings & Tickets",
        icon: Ticket,
        permissions: ["bookings:view"],
      },
      {
        href: "/admin/payments",
        label: "Payments & Refunds",
        icon: CreditCard,
        permissions: ["payments:view", "refunds:execute"],
      },
      {
        href: "/admin/reports",
        label: "Commission Reports",
        icon: BarChart3,
        permissions: ["reports:commission"],
      },
      {
        href: "/admin/checkin",
        label: "QR Gate Check-In",
        icon: QrCode,
        permissions: ["checkin:scan"],
      },
    ],
  },
  {
    group: "Governance",
    items: [
      {
        href: "/admin/settings",
        label: "Policies & Settings",
        icon: FileText,
        permissions: ["policies:manage"],
      },
      {
        href: "/admin/users",
        label: "Users",
        icon: Users,
        permissions: ["users:manage"],
      },
      {
        href: "/admin/audit-logs",
        label: "Audit Logs",
        icon: ShieldCheck,
        permissions: ["audit:view"],
      },
    ],
  },
];

export interface AdminShellProps {
  title: string;
  subtitle?: string;
  requiredPermission?: AdminPermission | readonly AdminPermission[];
  actions?: ReactNode;
  children: ReactNode;
}

interface MeResponse {
  ok: true;
  user: AdminUserSession;
  permissions: AdminPermission[];
}

export function AdminShell({
  title,
  subtitle,
  requiredPermission,
  actions,
  children,
}: AdminShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<AdminUserSession | null>(null);
  const [permissions, setPermissions] = useState<AdminPermission[]>([]);
  const [loading, setLoading] = useState(true);
  const [signingOut, setSigningOut] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const loadSession = useCallback(async () => {
    const res = await adminFetch<MeResponse>("/api/admin/auth/me");
    if (!res.ok) {
      const nextParam =
        pathname && pathname !== "/admin/login"
          ? `?next=${encodeURIComponent(pathname)}`
          : "";
      router.replace(`/admin/login${nextParam}`);
      return;
    }

    setUser(res.data.user);
    setPermissions(res.data.permissions);
    setLoading(false);
  }, [pathname, router]);

  useEffect(() => {
    void loadSession();
  }, [loadSession]);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!loading && user?.role === "GATE_STAFF" && pathname === "/admin") {
      router.replace("/admin/checkin");
    }
  }, [loading, pathname, router, user]);

  const handleSignOut = async () => {
    setSigningOut(true);
    await adminFetch("/api/admin/auth/logout", { method: "POST" });
    router.replace("/admin/login");
  };

  const visibleGroups = useMemo(() => {
    if (!user) {
      return [];
    }
    return ADMIN_NAV_GROUPS.map((group) => ({
      group: group.group,
      items: group.items.filter((item) =>
        hasAnyClientPermission(user.role, item.permissions),
      ),
    })).filter((group) => group.items.length > 0);
  }, [user]);

  const isAuthorizedForPage = useMemo(() => {
    if (!user) {
      return false;
    }
    if (!requiredPermission) {
      return true;
    }
    const list = Array.isArray(requiredPermission)
      ? requiredPermission
      : [requiredPermission];
    return hasAnyClientPermission(user.role, list);
  }, [requiredPermission, user]);

  if (loading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
        <div className="flex flex-col items-center gap-4 text-center">
          <FunWindoLogo variant="dark" size="md" />
          <div className="flex items-center gap-2 text-sm font-medium text-slate-600">
            <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-[#F97316]" />
            Verifying admin session...
          </div>
        </div>
      </div>
    );
  }

  const isNavItemActive = (item: NavItemConfig) => {
    if (!pathname) {
      return false;
    }
    if (item.exact) {
      return pathname === item.href;
    }
    return pathname === item.href || pathname.startsWith(`${item.href}/`);
  };

  const renderSidebarContent = () => (
    <div className="flex h-full flex-col bg-[#090F24] text-slate-100">
      <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
        <Link
          href={getDefaultAdminRoute(user.role)}
          className="flex flex-col gap-1 focus:outline-none"
        >
          <FunWindoLogo variant="light" size="sm" />
          <span className="inline-flex w-fit items-center rounded bg-white/10 px-2 py-0.5 text-[10px] font-semibold tracking-[0.14em] text-[#E2B74B] uppercase">
            Operations Console
          </span>
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white lg:hidden"
          aria-label="Close navigation menu"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 space-y-6 overflow-y-auto px-3 py-5" aria-label="Admin navigation">
        {visibleGroups.map((group) => (
          <div key={group.group}>
            <p className="px-3 text-[11px] font-semibold tracking-[0.12em] text-slate-400 uppercase">
              {group.group}
            </p>
            <ul className="mt-2 space-y-1">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = isNavItemActive(item);
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                        active
                          ? "bg-[#1D4ED8] text-white shadow-sm"
                          : "text-slate-300 hover:bg-white/8 hover:text-white"
                      }`}
                    >
                      <Icon
                        className={`h-4 w-4 shrink-0 ${
                          active ? "text-[#E2B74B]" : "text-slate-400"
                        }`}
                      />
                      <span className="truncate">{item.label}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="border-t border-white/10 p-4 space-y-3">
        <Link
          href="/"
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center justify-between rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-medium text-slate-200 transition hover:bg-white/10"
        >
          <span>View Storefront</span>
          <ExternalLink className="h-3.5 w-3.5 text-[#E2B74B]" />
        </Link>

        <div className="rounded-xl bg-white/5 p-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-white">
                {user.name}
              </p>
              <p className="truncate text-xs text-slate-400">{user.email}</p>
            </div>
          </div>
          <div className="mt-2.5 flex items-center justify-between gap-2">
            <span
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${getRoleBadgeClasses(user.role)}`}
            >
              {getRoleLabel(user.role)}
            </span>
            <button
              type="button"
              onClick={handleSignOut}
              disabled={signingOut}
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium text-slate-300 transition hover:bg-rose-500/20 hover:text-rose-200 disabled:opacity-50"
            >
              <LogOut className="h-3.5 w-3.5" />
              {signingOut ? "..." : "Sign Out"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <AdminSessionContext.Provider
      value={{
        user,
        permissions,
        refreshSession: loadSession,
      }}
    >
      <div className="flex min-h-screen bg-slate-50 text-slate-900 overflow-x-hidden">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col lg:sticky lg:top-0 lg:h-screen">
          {renderSidebarContent()}
        </aside>

        {/* Mobile Drawer */}
        {mobileOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            <div
              className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
              onClick={() => setMobileOpen(false)}
              aria-hidden="true"
            />
            <aside className="relative z-10 flex w-72 max-w-[85vw] flex-col shadow-2xl">
              {renderSidebarContent()}
            </aside>
          </div>
        )}

        {/* Main Column */}
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
            <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
              <div className="flex min-w-0 items-center gap-3">
                <button
                  type="button"
                  onClick={() => setMobileOpen(true)}
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 lg:hidden"
                  aria-label="Open navigation menu"
                >
                  <Menu className="h-5 w-5" />
                </button>
                <div className="min-w-0">
                  <h1 className="truncate font-display text-lg font-bold text-[#090F24] sm:text-xl">
                    {title}
                  </h1>
                  {subtitle && (
                    <p className="truncate text-xs text-slate-500 sm:text-sm">
                      {subtitle}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2 sm:gap-3">
                {actions}
                <span
                  className={`hidden sm:inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-semibold ${getRoleBadgeClasses(user.role)}`}
                >
                  {getRoleLabel(user.role)}
                </span>
              </div>
            </div>
          </header>

          <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">
            {isAuthorizedForPage ? (
              children
            ) : (
              <div className="mx-auto max-w-lg rounded-2xl border border-rose-200 bg-white p-8 text-center shadow-xs">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-rose-50 text-rose-600">
                  <ShieldAlert className="h-6 w-6" />
                </div>
                <h2 className="mt-4 font-display text-xl font-bold text-[#090F24]">
                  Access Restricted
                </h2>
                <p className="mt-2 text-sm text-slate-600">
                  Your current role (<strong>{getRoleLabel(user.role)}</strong>) does not have permission to view this module.
                </p>
                <div className="mt-6 flex flex-wrap justify-center gap-3">
                  <Link
                    href={getDefaultAdminRoute(user.role)}
                    className="rounded-xl bg-[#090F24] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#1A1038]"
                  >
                    Go to Permitted Workspace
                  </Link>
                </div>
              </div>
            )}
          </main>
        </div>
      </div>
    </AdminSessionContext.Provider>
  );
}
