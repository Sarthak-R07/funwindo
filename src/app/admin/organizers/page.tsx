"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Building2,
  CheckCircle2,
  Edit3,
  Landmark,
  Lock,
  Plus,
  RefreshCw,
  ShieldCheck,
  X,
} from "lucide-react";
import { AdminShell, useAdminSession } from "@/components/admin/AdminShell";
import {
  adminFetch,
  bpsToPercentInput,
  formatCommissionDisplay,
  hasClientPermission,
  paiseToRupeesInput,
  percentInputToBps,
  rupeesInputToPaise,
} from "@/lib/admin-client";

type AuthorizationStatus = "PENDING" | "AUTHORIZED" | "SUSPENDED" | "REVOKED";
type CommissionType = "PERCENTAGE" | "FLAT_PER_TICKET";

interface BankDetailsShape {
  accountHolder?: string;
  bankName?: string;
  accountMasked?: string;
  ifsc?: string;
  upiId?: string;
  note?: string;
}

interface AdminOrganizer {
  id: string;
  legalName: string;
  brandName: string;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  authorizationStatus: AuthorizationStatus;
  authorizationRef: string | null;
  agreementSignedAt: string | null;
  commissionType: CommissionType;
  commissionValue: number;
  kycStatus: string;
  permissionsChecklist: Record<string, unknown>;
  bankDetailsEncrypted: BankDetailsShape | null;
  bankDetailsRedacted: boolean;
  isActive: boolean;
  listingsCount: number;
  bookingsCount: number;
}

interface OrganizersResponse {
  ok: true;
  organizers: AdminOrganizer[];
}

const AUTH_STATUS_CLASSES: Record<AuthorizationStatus, string> = {
  AUTHORIZED: "border-emerald-200 bg-emerald-50 text-emerald-700",
  PENDING: "border-amber-200 bg-amber-50 text-amber-800",
  SUSPENDED: "border-orange-200 bg-orange-50 text-orange-800",
  REVOKED: "border-rose-200 bg-rose-50 text-rose-700",
};

const COMPLIANCE_CHECKLIST_ITEMS: ReadonlyArray<{
  key: string;
  label: string;
}> = [
  { key: "venueAuthorizationLetter", label: "Written Venue Authorization" },
  { key: "fireSafetyNoc", label: "Fire Safety NOC" },
  { key: "policeSoundPermit", label: "Police & Sound Permit" },
  { key: "exciseEventPermit", label: "Excise / Age & Alcohol Compliance" },
  { key: "medicalFirstAidStandby", label: "Medical & First-Aid Standby" },
  { key: "sampleRecord", label: "Illustrative Sample Record" },
];

function OrganizersManagerBody() {
  const { user } = useAdminSession();
  const canManageOrganizers = hasClientPermission(user.role, "organizers:manage");
  const canViewBank = hasClientPermission(user.role, "organizers:bank_view");

  const [organizers, setOrganizers] = useState<AdminOrganizer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingOrg, setEditingOrg] = useState<AdminOrganizer | null>(null);
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  // Form fields
  const [legalName, setLegalName] = useState("");
  const [brandName, setBrandName] = useState("");
  const [contactName, setContactName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [authorizationStatus, setAuthorizationStatus] =
    useState<AuthorizationStatus>("PENDING");
  const [authorizationRef, setAuthorizationRef] = useState("");
  const [kycStatus, setKycStatus] = useState("PENDING");
  const [commissionType, setCommissionType] =
    useState<CommissionType>("PERCENTAGE");
  const [commissionInput, setCommissionInput] = useState("15");
  const [isActive, setIsActive] = useState(true);
  const [checklist, setChecklist] = useState<Record<string, boolean>>({});

  // Bank details fields (Finance / Super Admin only)
  const [accountHolder, setAccountHolder] = useState("");
  const [bankName, setBankName] = useState("");
  const [accountMasked, setAccountMasked] = useState("");
  const [ifsc, setIfsc] = useState("");
  const [upiId, setUpiId] = useState("");
  const [bankNote, setBankNote] = useState("");

  const loadOrganizers = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await adminFetch<OrganizersResponse>("/api/admin/organizers");
    if (!res.ok) {
      setError(res.error);
      setLoading(false);
      return;
    }
    setOrganizers(res.data.organizers);
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadOrganizers();
  }, [loadOrganizers]);

  const openCreateModal = () => {
    setEditingOrg(null);
    setLegalName("");
    setBrandName("");
    setContactName("");
    setContactEmail("");
    setContactPhone("+91");
    setAuthorizationStatus("PENDING");
    setAuthorizationRef("");
    setKycStatus("PENDING");
    setCommissionType("PERCENTAGE");
    setCommissionInput("15");
    setIsActive(true);
    setChecklist({
      venueAuthorizationLetter: false,
      fireSafetyNoc: false,
      policeSoundPermit: false,
      exciseEventPermit: false,
      medicalFirstAidStandby: false,
      sampleRecord: false,
    });
    setAccountHolder("");
    setBankName("");
    setAccountMasked("");
    setIfsc("");
    setUpiId("");
    setBankNote("");
    setModalError(null);
    setModalOpen(true);
  };

  const openEditModal = (org: AdminOrganizer) => {
    setEditingOrg(org);
    setLegalName(org.legalName);
    setBrandName(org.brandName);
    setContactName(org.contactName);
    setContactEmail(org.contactEmail);
    setContactPhone(org.contactPhone);
    setAuthorizationStatus(org.authorizationStatus);
    setAuthorizationRef(org.authorizationRef ?? "");
    setKycStatus(org.kycStatus);
    setCommissionType(org.commissionType);
    setCommissionInput(
      org.commissionType === "FLAT_PER_TICKET"
        ? paiseToRupeesInput(org.commissionValue)
        : bpsToPercentInput(org.commissionValue),
    );
    setIsActive(org.isActive);

    const parsedChecklist: Record<string, boolean> = {};
    for (const [k, v] of Object.entries(org.permissionsChecklist ?? {})) {
      parsedChecklist[k] = Boolean(v);
    }
    setChecklist(parsedChecklist);

    const bank = org.bankDetailsEncrypted ?? {};
    setAccountHolder(typeof bank.accountHolder === "string" ? bank.accountHolder : "");
    setBankName(typeof bank.bankName === "string" ? bank.bankName : "");
    setAccountMasked(typeof bank.accountMasked === "string" ? bank.accountMasked : "");
    setIfsc(typeof bank.ifsc === "string" ? bank.ifsc : "");
    setUpiId(typeof bank.upiId === "string" ? bank.upiId : "");
    setBankNote(typeof bank.note === "string" ? bank.note : "");

    setModalError(null);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);

    const convertedCommission =
      commissionType === "FLAT_PER_TICKET"
        ? rupeesInputToPaise(commissionInput)
        : percentInputToBps(commissionInput);

    if (convertedCommission === null) {
      setModalError(
        commissionType === "FLAT_PER_TICKET"
          ? "Enter a valid flat INR fee per ticket."
          : "Enter a valid commission percentage between 0 and 100.",
      );
      return;
    }

    const payload: Record<string, unknown> = {
      commissionType,
      commissionValue: convertedCommission,
    };

    if (canManageOrganizers) {
      payload.legalName = legalName.trim();
      payload.brandName = brandName.trim();
      payload.contactName = contactName.trim();
      payload.contactEmail = contactEmail.trim().toLowerCase();
      payload.contactPhone = contactPhone.trim();
      payload.authorizationStatus = authorizationStatus;
      payload.authorizationRef = authorizationRef.trim() || null;
      payload.kycStatus = kycStatus.trim();
      payload.permissionsChecklist = checklist;
      payload.isActive = isActive;
    }

    // Never submit bankDetailsEncrypted unless role explicitly has organizers:bank_view
    // and at least one bank field has been populated (or cleared on an existing record that had bank details).
    if (canViewBank) {
      const hasBankInput =
        accountHolder.trim() ||
        bankName.trim() ||
        accountMasked.trim() ||
        ifsc.trim() ||
        upiId.trim() ||
        bankNote.trim();

      if (hasBankInput) {
        payload.bankDetailsEncrypted = {
          accountHolder: accountHolder.trim(),
          bankName: bankName.trim(),
          accountMasked: accountMasked.trim(),
          ifsc: ifsc.trim().toUpperCase(),
          ...(upiId.trim() ? { upiId: upiId.trim() } : {}),
          ...(bankNote.trim() ? { note: bankNote.trim() } : {}),
        };
      } else if (editingOrg?.bankDetailsEncrypted) {
        payload.bankDetailsEncrypted = null;
      }
    }

    setSaving(true);
    const res = editingOrg
      ? await adminFetch(`/api/admin/organizers/${editingOrg.id}`, {
          method: "PATCH",
          body: payload,
        })
      : await adminFetch("/api/admin/organizers", {
          method: "POST",
          body: payload,
        });

    setSaving(false);
    if (!res.ok) {
      setModalError(res.error);
      return;
    }

    setModalOpen(false);
    setFeedback(
      editingOrg
        ? `Updated organizer "${editingOrg.brandName}".`
        : `Created organizer "${brandName.trim()}".`,
    );
    await loadOrganizers();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-slate-500">
          {canViewBank
            ? "Finance / Super Admin access: settlement bank details & commission rates unlocked."
            : "Bank payout details are masked for your role (requires Finance or Super Admin)."}
        </p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadOrganizers()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
          {canManageOrganizers && (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#090F24] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1A1038]"
            >
              <Plus className="h-3.5 w-3.5 text-[#E2B74B]" />
              Add Organizer
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
          {error}
        </div>
      )}
      {feedback && (
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {feedback}
          </span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs font-semibold underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {loading && organizers.length === 0 ? (
        <div className="grid gap-4 md:grid-cols-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="h-52 animate-pulse rounded-2xl border border-slate-200 bg-white"
            />
          ))}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {organizers.map((org) => {
            const checklistEntries = Object.entries(
              org.permissionsChecklist ?? {},
            ).filter(([, val]) => Boolean(val));

            return (
              <article
                key={org.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="font-display text-lg font-bold text-[#090F24]">
                          {org.brandName}
                        </h2>
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                            AUTH_STATUS_CLASSES[org.authorizationStatus]
                          }`}
                        >
                          {org.authorizationStatus}
                        </span>
                        {!org.isActive && (
                          <span className="rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-500">
                            Inactive
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {org.legalName}
                      </p>
                    </div>

                    {(canManageOrganizers || canViewBank) && (
                      <button
                        type="button"
                        onClick={() => openEditModal(org)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#090F24] hover:bg-slate-50"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        {canManageOrganizers ? "Manage" : "Commission / Bank"}
                      </button>
                    )}
                  </div>

                  <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3 text-xs">
                    <div>
                      <span className="text-slate-500">Primary Contact</span>
                      <p className="mt-0.5 font-semibold text-slate-800">
                        {org.contactName}
                      </p>
                      <p className="truncate text-slate-500">
                        {org.contactEmail}
                      </p>
                      <p className="text-slate-500">{org.contactPhone}</p>
                    </div>
                    <div>
                      <span className="text-slate-500">Commercials & KYC</span>
                      <p className="mt-0.5 font-semibold text-[#1D4ED8] fw-tabular">
                        Commission:{" "}
                        {formatCommissionDisplay(
                          org.commissionType,
                          org.commissionValue,
                        )}
                      </p>
                      <p className="text-slate-600">
                        KYC: <strong>{org.kycStatus}</strong>
                      </p>
                      {org.authorizationRef && (
                        <p className="text-slate-500">
                          Ref: <code>{org.authorizationRef}</code>
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {checklistEntries.length === 0 ? (
                      <span className="text-xs text-amber-700">
                        No safety/compliance permits checked yet
                      </span>
                    ) : (
                      checklistEntries.map(([key]) => (
                        <span
                          key={key}
                          className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50/70 px-2 py-0.5 text-[11px] font-medium text-emerald-800"
                        >
                          <ShieldCheck className="h-3 w-3" />
                          {COMPLIANCE_CHECKLIST_ITEMS.find((i) => i.key === key)
                            ?.label ?? key}
                        </span>
                      ))
                    )}
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs">
                  <div className="flex items-center gap-3 text-slate-600 fw-tabular">
                    <span>
                      <strong>{org.listingsCount}</strong> listings
                    </span>
                    <span>•</span>
                    <span>
                      <strong>{org.bookingsCount}</strong> bookings
                    </span>
                  </div>

                  {org.bankDetailsRedacted ? (
                    <span className="inline-flex items-center gap-1 text-slate-400">
                      <Lock className="h-3.5 w-3.5" />
                      Bank details masked
                    </span>
                  ) : org.bankDetailsEncrypted ? (
                    <span className="inline-flex items-center gap-1 font-medium text-slate-700">
                      <Landmark className="h-3.5 w-3.5 text-[#1D4ED8]" />
                      {org.bankDetailsEncrypted.bankName ?? "Bank"}{" "}
                      {org.bankDetailsEncrypted.accountMasked ?? ""} (
                      {org.bankDetailsEncrypted.ifsc ?? "IFSC"})
                    </span>
                  ) : (
                    <span className="text-amber-700">No payout bank added</span>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Organizer Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-4">
              <div className="flex items-center gap-2.5">
                <Building2 className="h-5 w-5 text-[#1D4ED8]" />
                <div>
                  <h2 className="font-display text-xl font-bold text-[#090F24]">
                    {editingOrg
                      ? `Edit Organizer: ${editingOrg.brandName}`
                      : "Register Authorized Organizer"}
                  </h2>
                  <p className="text-xs text-slate-500">
                    Manage written authorization, venue safety checklist, commission terms & payouts.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {modalError && (
              <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm font-medium text-rose-700">
                {modalError}
              </div>
            )}

            <form onSubmit={handleSave} className="mt-5 space-y-5">
              {canManageOrganizers && (
                <>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 uppercase">
                        Brand / Venue Collective Name *
                      </label>
                      <input
                        type="text"
                        required
                        value={brandName}
                        onChange={(e) => setBrandName(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 uppercase">
                        Legal Entity Name *
                      </label>
                      <input
                        type="text"
                        required
                        value={legalName}
                        onChange={(e) => setLegalName(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 uppercase">
                        Contact Name *
                      </label>
                      <input
                        type="text"
                        required
                        value={contactName}
                        onChange={(e) => setContactName(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 uppercase">
                        Contact Email *
                      </label>
                      <input
                        type="email"
                        required
                        value={contactEmail}
                        onChange={(e) => setContactEmail(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 uppercase">
                        Contact Phone *
                      </label>
                      <input
                        type="text"
                        required
                        value={contactPhone}
                        onChange={(e) => setContactPhone(e.target.value)}
                        className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 uppercase">
                        Authorization Status
                      </label>
                      <select
                        value={authorizationStatus}
                        onChange={(e) =>
                          setAuthorizationStatus(
                            e.target.value as AuthorizationStatus,
                          )
                        }
                        className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                      >
                        <option value="PENDING">PENDING</option>
                        <option value="AUTHORIZED">AUTHORIZED</option>
                        <option value="SUSPENDED">SUSPENDED</option>
                        <option value="REVOKED">REVOKED</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 uppercase">
                        Written Auth Ref
                      </label>
                      <input
                        type="text"
                        value={authorizationRef}
                        onChange={(e) => setAuthorizationRef(e.target.value)}
                        placeholder="FW-AUTH-2027-005"
                        className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 uppercase">
                        KYC Status
                      </label>
                      <input
                        type="text"
                        value={kycStatus}
                        onChange={(e) => setKycStatus(e.target.value)}
                        placeholder="VERIFIED / PENDING"
                        className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                  </div>
                </>
              )}

              {/* Commission Settings */}
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <h3 className="text-xs font-bold tracking-wide text-[#090F24] uppercase">
                  Commission Terms
                </h3>
                <div className="mt-3 grid gap-4 sm:grid-cols-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 uppercase">
                      Commission Model
                    </label>
                    <select
                      value={commissionType}
                      onChange={(e) =>
                        setCommissionType(e.target.value as CommissionType)
                      }
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                    >
                      <option value="PERCENTAGE">Percentage (% of Subtotal)</option>
                      <option value="FLAT_PER_TICKET">Flat INR per Ticket</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 uppercase">
                      {commissionType === "FLAT_PER_TICKET"
                        ? "Amount (₹ / ticket)"
                        : "Rate (%)"}
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      max={commissionType === "FLAT_PER_TICKET" ? "10000" : "100"}
                      required
                      value={commissionInput}
                      onChange={(e) => setCommissionInput(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm fw-tabular"
                    />
                  </div>
                  {canManageOrganizers && (
                    <div className="flex items-end pb-2">
                      <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-700">
                        <input
                          type="checkbox"
                          checked={isActive}
                          onChange={(e) => setIsActive(e.target.checked)}
                          className="h-4 w-4 rounded border-slate-300"
                        />
                        Active Partner
                      </label>
                    </div>
                  )}
                </div>
              </div>

              {canManageOrganizers && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <h3 className="text-xs font-bold tracking-wide text-[#090F24] uppercase">
                    Safety & Legal Compliance Checklist
                  </h3>
                  <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
                    {COMPLIANCE_CHECKLIST_ITEMS.map((item) => (
                      <label
                        key={item.key}
                        className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700"
                      >
                        <input
                          type="checkbox"
                          checked={Boolean(checklist[item.key])}
                          onChange={(e) =>
                            setChecklist((prev) => ({
                              ...prev,
                              [item.key]: e.target.checked,
                            }))
                          }
                          className="h-4 w-4 rounded border-slate-300 text-emerald-600"
                        />
                        <span>{item.label}</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              {canViewBank ? (
                <div className="rounded-xl border border-blue-200 bg-blue-50/40 p-4">
                  <div className="flex items-center gap-2">
                    <Landmark className="h-4 w-4 text-[#1D4ED8]" />
                    <h3 className="text-xs font-bold tracking-wide text-[#090F24] uppercase">
                      Settlement Bank Details (Finance / Super Admin Only)
                    </h3>
                  </div>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <input
                      type="text"
                      value={accountHolder}
                      onChange={(e) => setAccountHolder(e.target.value)}
                      placeholder="Account Holder Legal Name"
                      className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                    />
                    <input
                      type="text"
                      value={bankName}
                      onChange={(e) => setBankName(e.target.value)}
                      placeholder="Bank Name (e.g. HDFC Bank)"
                      className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                    />
                    <input
                      type="text"
                      value={accountMasked}
                      onChange={(e) => setAccountMasked(e.target.value)}
                      placeholder="Account Number / Masked (e.g. XXXXXX4821)"
                      className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-mono"
                    />
                    <input
                      type="text"
                      value={ifsc}
                      onChange={(e) => setIfsc(e.target.value)}
                      placeholder="IFSC Code (e.g. HDFC0000104)"
                      className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-mono uppercase"
                    />
                    <input
                      type="text"
                      value={upiId}
                      onChange={(e) => setUpiId(e.target.value)}
                      placeholder="Settlement UPI ID (optional)"
                      className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                    />
                    <input
                      type="text"
                      value={bankNote}
                      onChange={(e) => setBankNote(e.target.value)}
                      placeholder="Payout verification note (optional)"
                      className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                    />
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-100 px-3.5 py-2.5 text-xs text-slate-600">
                  <Lock className="h-4 w-4 shrink-0 text-slate-400" />
                  <span>
                    Settlement bank details are hidden and protected for Finance & Super Admin roles only.
                  </span>
                </div>
              )}

              <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-[#090F24] px-5 py-2 text-sm font-semibold text-white hover:bg-[#1A1038] disabled:opacity-60"
                >
                  {saving
                    ? "Saving..."
                    : editingOrg
                      ? "Save Changes"
                      : "Create Organizer"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default function AdminOrganizersPage() {
  return (
    <AdminShell
      title="Organizers & Compliance"
      subtitle="Partner authorization status, safety permits, commission agreements & payout details"
      requiredPermission="organizers:view"
    >
      <OrganizersManagerBody />
    </AdminShell>
  );
}
