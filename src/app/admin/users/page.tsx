"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Edit3,
  Plus,
  RefreshCw,
  ShieldCheck,
  UserPlus,
  X,
} from "lucide-react";
import { AdminShell, useAdminSession } from "@/components/admin/AdminShell";
import {
  adminFetch,
  formatIstDateTime,
  getRoleBadgeClasses,
  getRoleLabel,
  type AdminRole,
} from "@/lib/admin-client";

interface AdminUserRow {
  id: string;
  email: string;
  name: string;
  role: AdminRole;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

const ALL_ROLES: readonly AdminRole[] = [
  "SUPER_ADMIN",
  "EVENT_MANAGER",
  "SUPPORT",
  "FINANCE",
  "GATE_STAFF",
];

export default function AdminUsersPage() {
  return (
    <AdminShell
      title="Users & RBAC Roles"
      subtitle="Manage Super Admin, Event Manager, Support, Finance, and Gate Staff accounts"
      requiredPermission="users:manage"
    >
      <UsersManagementWorkspace />
    </AdminShell>
  );
}

function UsersManagementWorkspace() {
  const { user: currentUser } = useAdminSession();
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<AdminUserRow | null>(null);

  const [formEmail, setFormEmail] = useState("");
  const [formName, setFormName] = useState("");
  const [formRole, setFormRole] = useState<AdminRole>("SUPPORT");
  const [formPassword, setFormPassword] = useState("");
  const [formActive, setFormActive] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    const res = await adminFetch<{ ok: true; users: AdminUserRow[] }>(
      "/api/admin/users",
    );
    if (res.ok) {
      setUsers(res.data.users);
    } else {
      setBanner({ type: "error", text: res.error });
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  function openCreateModal() {
    setEditingUser(null);
    setFormEmail("");
    setFormName("");
    setFormRole("SUPPORT");
    setFormPassword("");
    setFormActive(true);
    setCreateOpen(true);
  }

  function openEditModal(target: AdminUserRow) {
    setCreateOpen(false);
    setEditingUser(target);
    setFormEmail(target.email);
    setFormName(target.name);
    setFormRole(target.role);
    setFormPassword("");
    setFormActive(target.isActive);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBanner(null);
    setSubmitting(true);

    if (editingUser) {
      const payload: Record<string, unknown> = {
        id: editingUser.id,
        name: formName.trim(),
        role: formRole,
        isActive: formActive,
      };
      if (formPassword.trim()) {
        payload.password = formPassword.trim();
      }
      const res = await adminFetch<{ ok: true; user: AdminUserRow }>(
        "/api/admin/users",
        {
          method: "PATCH",
          body: payload,
        },
      );
      if (res.ok) {
        setBanner({
          type: "success",
          text: `Updated user ${res.data.user.email}.`,
        });
        setEditingUser(null);
        await loadUsers();
      } else {
        setBanner({ type: "error", text: res.error });
      }
    } else {
      const res = await adminFetch<{ ok: true; user: AdminUserRow }>(
        "/api/admin/users",
        {
          method: "POST",
          body: {
            email: formEmail.trim(),
            name: formName.trim(),
            password: formPassword,
            role: formRole,
            isActive: formActive,
          },
        },
      );
      if (res.ok) {
        setBanner({
          type: "success",
          text: `Created ${getRoleLabel(res.data.user.role)} account for ${res.data.user.email}.`,
        });
        setCreateOpen(false);
        await loadUsers();
      } else {
        setBanner({ type: "error", text: res.error });
      }
    }
    setSubmitting(false);
  }

  async function toggleActiveQuick(target: AdminUserRow) {
    setBanner(null);
    const res = await adminFetch<{ ok: true; user: AdminUserRow }>(
      "/api/admin/users",
      {
        method: "PATCH",
        body: {
          id: target.id,
          isActive: !target.isActive,
        },
      },
    );
    if (res.ok) {
      setBanner({
        type: "success",
        text: `${target.email} is now ${res.data.user.isActive ? "active" : "inactive"}.`,
      });
      await loadUsers();
    } else {
      setBanner({ type: "error", text: res.error });
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-slate-600">
          <ShieldCheck className="h-4 w-4 text-[#1D4ED8]" />
          Least-privilege access enforced server-side across all Admin APIs.
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadUsers()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#F97316] px-4 py-2 text-xs font-semibold text-white hover:bg-[#EA580C]"
          >
            <Plus className="h-4 w-4" />
            Add Staff User
          </button>
        </div>
      </div>

      {banner && (
        <div
          className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-sm ${
            banner.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-red-200 bg-red-50 text-red-900"
          }`}
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {banner.text}
        </div>
      )}

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold text-slate-600">
              <tr>
                <th className="px-4 py-3">User</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Last Login</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => {
                const isSelf = u.id === currentUser.id;
                return (
                  <tr key={u.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">
                        {u.name}{" "}
                        {isSelf && (
                          <span className="ml-1 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                            You
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-slate-500">{u.email}</p>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold ${getRoleBadgeClasses(
                          u.role,
                        )}`}
                      >
                        {getRoleLabel(u.role)}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          u.isActive
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-slate-200 text-slate-600"
                        }`}
                      >
                        {u.isActive ? "Active" : "Disabled"}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {u.lastLoginAt ? formatIstDateTime(u.lastLoginAt) : "Never"}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openEditModal(u)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          Edit
                        </button>
                        {!isSelf && (
                          <button
                            type="button"
                            onClick={() => void toggleActiveQuick(u)}
                            className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            {u.isActive ? "Disable" : "Enable"}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {(createOpen || editingUser) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h2 className="flex items-center gap-2 text-lg font-bold text-[#090F24]">
                <UserPlus className="h-5 w-5 text-[#1D4ED8]" />
                {editingUser ? "Edit Staff Account" : "Create Staff Account"}
              </h2>
              <button
                type="button"
                onClick={() => {
                  setCreateOpen(false);
                  setEditingUser(null);
                }}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Email Address
                </label>
                <input
                  type="email"
                  required
                  disabled={Boolean(editingUser)}
                  value={formEmail}
                  onChange={(e) => setFormEmail(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Role
                </label>
                <select
                  value={formRole}
                  onChange={(e) => setFormRole(e.target.value as AdminRole)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                >
                  {ALL_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {getRoleLabel(r)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  {editingUser
                    ? "Reset Password (leave blank to keep current)"
                    : "Initial Password (min 8 chars)"}
                </label>
                <input
                  type="password"
                  required={!editingUser}
                  minLength={editingUser ? undefined : 8}
                  value={formPassword}
                  onChange={(e) => setFormPassword(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                />
              </div>
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={formActive}
                  onChange={(e) => setFormActive(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300"
                />
                Account Active
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setCreateOpen(false);
                    setEditingUser(null);
                  }}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-xl bg-[#090F24] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1A1038] disabled:opacity-50"
                >
                  {submitting
                    ? "Saving..."
                    : editingUser
                      ? "Save Changes"
                      : "Create User"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
