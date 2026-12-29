"use client";

import React, { useCallback, useEffect, useState } from "react";
import { KeyRound, Loader2, Plus, Trash2, Webhook, X } from "lucide-react";
import { HAZARD_SEVERITIES, type HazardSeverity } from "@/lib/constants";

interface Subscription {
  id: string;
  name: string;
  targetUrl: string;
  minSeverity: HazardSeverity;
  active: boolean;
  createdAt: string;
}

interface Delivery {
  id: string;
  subscription_id: string;
  event_type: string;
  hazard_id: string;
  status: string;
  response_status: number | null;
  last_error: string | null;
  created_at: string;
}

interface Props {
  open: boolean;
  onClose: () => void;
  onToast: (text: string, kind?: "success" | "error" | "info") => void;
}

export function WebhooksModal({ open, onClose, onToast }: Props) {
  const [subs, setSubs] = useState<Subscription[]>([]);
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [name, setName] = useState("");
  const [targetUrl, setTargetUrl] = useState("");
  const [minSeverity, setMinSeverity] = useState<HazardSeverity>("high");
  const [newSecret, setNewSecret] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [retryingId, setRetryingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/v1/webhooks", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      setSubs(data.subscriptions ?? []);
      setDeliveries(data.deliveries ?? []);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (open) load();
  }, [open, load]);

  if (!open) return null;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setNewSecret(null);
    try {
      const res = await fetch("/api/v1/webhooks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, targetUrl, minSeverity }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        onToast(data.error || "Could not create webhook", "error");
        return;
      }
      setNewSecret(data.subscription?.signingSecret ?? null);
      setName("");
      setTargetUrl("");
      onToast("Signed webhook registered!", "success");
      load();
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    try {
      const res = await fetch(`/api/v1/webhooks?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      if (res.ok) {
        onToast("Webhook removed.", "info");
        load();
      }
    } finally {
      setDeletingId(null);
    }
  };

  const handleRetry = async (deliveryId: string) => {
    setRetryingId(deliveryId);
    try {
      const r = await fetch("/api/v1/webhooks/retry", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deliveryId }),
      });
      const j = await r.json().catch(() => ({}));
      onToast(
        j.ok ? "Webhook delivered on retry!" : `Retry failed: ${j.lastError || r.status}`,
        j.ok ? "success" : "error",
      );
      load();
    } finally {
      setRetryingId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="webhooks-title"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border shadow-2xl"
        style={{ background: "var(--bg-elevated)", borderColor: "var(--border)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between border-b px-6 py-4" style={{ borderColor: "var(--border)" }}>
          <div className="flex items-center gap-2">
            <Webhook className="h-5 w-5 text-orange-400" />
            <h2 id="webhooks-title" className="text-lg font-bold">
              Webhooks
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close webhooks dialog"
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border"
            style={{ borderColor: "var(--border)" }}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-4">
        <form id="webhook-form" onSubmit={handleCreate} className="space-y-3 border-b pb-6" style={{ borderColor: "var(--border)" }}>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Name (e.g. PCCOER Alerts)"
              className="h-11 rounded-xl border px-3 text-xs"
              style={{ background: "var(--bg-card)", borderColor: "var(--border)" }}
            />
            <input
              required
              type="url"
              value={targetUrl}
              onChange={(e) => setTargetUrl(e.target.value)}
              placeholder="https://example.org/hook"
              className="h-11 rounded-xl border px-3 text-xs sm:col-span-2"
              style={{ background: "var(--bg-card)", borderColor: "var(--border)" }}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <select
              value={minSeverity}
              onChange={(e) => setMinSeverity(e.target.value as HazardSeverity)}
              className="h-10 rounded-xl border px-3 text-xs"
              style={{ background: "var(--bg-card)", borderColor: "var(--border)" }}
            >
              {HAZARD_SEVERITIES.map((s) => (
                <option key={s} value={s}>
                  Min severity: {s}
                </option>
              ))}
            </select>
          </div>
        </form>

        {newSecret && (
          <div className="mt-4 rounded-xl bg-amber-500/10 p-3 text-xs">
            <p className="flex items-center gap-2 font-semibold text-amber-300">
              <KeyRound className="h-4 w-4" /> Copy this signing secret now (shown once):
            </p>
            <code className="mt-1 block break-all rounded bg-black/30 p-2 font-mono text-[11px] text-amber-100">
              {newSecret}
            </code>
          </div>
        )}

        <div className="mt-6 space-y-2 border-b pb-6" style={{ borderColor: "var(--border)" }}>
          <h3 className="text-xs font-semibold uppercase tracking-wide" style={{ color: "var(--text-muted)" }}>
            Active Subscriptions ({subs.length})
          </h3>
          {subs.length === 0 ? (
            <p className="text-xs" style={{ color: "var(--text-subtle)" }}>
              No webhooks registered yet. Internal/local URLs are blocked by SSRF guard.
            </p>
          ) : (
            <div className="divide-y" style={{ borderColor: "var(--border)" }}>
              {subs.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between gap-2 py-3 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-semibold">{s.name} <span className="text-[10px] uppercase text-orange-400">≥ {s.minSeverity}</span></p>
                    <p className="truncate" style={{ color: "var(--text-muted)" }}>{s.targetUrl}</p>
                  </div>
                  <button
                    type="button"
                    disabled={deletingId === s.id}
                    onClick={() => handleDelete(s.id)}
                    aria-label="Delete webhook"
                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border text-red-400 hover:bg-red-500/10 disabled:opacity-50"
                    style={{ borderColor: "var(--border)" }}
                  >
                    {deletingId === s.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="mt-6 space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide" style={{ color: "var(--text-muted)" }}>
            Deliveries ({deliveries.length})
          </h3>
          {deliveries.length === 0 ? (
            <p className="text-xs" style={{ color: "var(--text-subtle)" }}>No deliveries logged yet.</p>
          ) : (
            <div className="max-h-40 divide-y overflow-y-auto" style={{ borderColor: "var(--border)" }}>
              {deliveries.map((d) => (
                <div
                  key={d.id}
                  className="flex items-center justify-between gap-2 py-2 text-[11px]"
                >
                  <span className="truncate font-mono">{d.event_type} → {d.hazard_id}</span>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className={d.status === "delivered" ? "font-semibold text-emerald-400" : "font-semibold text-red-400"}>
                      {d.status}{d.response_status ? ` (${d.response_status})` : ""}
                    </span>
                    {d.status !== "delivered" && (
                      <button
                        type="button"
                        disabled={retryingId === d.id}
                        onClick={() => handleRetry(d.id)}
                        className="inline-flex items-center gap-1 rounded border px-2 py-0.5 font-semibold text-orange-400 hover:bg-orange-500/10 disabled:opacity-50"
                        style={{ borderColor: "var(--border)" }}
                      >
                        {retryingId === d.id && <Loader2 className="h-3 w-3 animate-spin" />}
                        {retryingId === d.id ? "Retrying..." : "Retry"}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
        </div>

        <div className="flex shrink-0 items-center justify-end border-t px-6 py-4" style={{ borderColor: "var(--border)" }}>
          <button
            type="submit"
            form="webhook-form"
            disabled={submitting}
            className="inline-flex h-11 items-center gap-2 rounded-xl bg-orange-500 px-5 text-xs font-semibold text-white hover:bg-orange-600 disabled:opacity-50"
          >
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            {submitting ? "Saving..." : "Register Webhook"}
          </button>
        </div>
      </div>
    </div>
  );
}
