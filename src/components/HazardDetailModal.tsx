"use client";

import React, { useEffect, useState } from "react";
import {
  Check,
  CheckCircle2,
  ExternalLink,
  ImagePlus,
  Link2,
  Loader2,
  MapPin,
  Share2,
  ThumbsUp,
  X,
} from "lucide-react";
import {
  CATEGORY_META,
  CLEAR_CONSENSUS_THRESHOLD,
  SEVERITY_META,
  type HazardCategory,
  type HazardSeverity,
  type HazardStatus,
} from "@/lib/constants";

export interface DetailHazard {
  id: string;
  title: string;
  description: string;
  category: HazardCategory;
  severity: HazardSeverity;
  status: HazardStatus;
  lat: number;
  lng: number;
  area: string;
  landmark: string;
  reporterId: string;
  reporterName: string;
  confirmCount: number;
  clearCount: number;
  createdAt: string;
  expiresAt: string;
  myVote?: "confirm" | "clear" | null;
}

interface Props {
  hazard: DetailHazard | null;
  canUploadPhoto: boolean;
  onClose: () => void;
  onVote: (hazard: DetailHazard, vote: "confirm" | "clear") => Promise<void>;
  onToast: (text: string, kind?: "success" | "error" | "info") => void;
}

export function HazardDetailModal({ hazard, canUploadPhoto, onClose, onVote, onToast }: Props) {
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [votingAction, setVotingAction] = useState<"confirm" | "clear" | null>(null);

  useEffect(() => {
    if (!hazard) {
      setPhotoUrl(null);
      setCopiedLink(false);
      return;
    }
    const candidate = `/api/v1/hazards/${hazard.id}/photo`;
    fetch(candidate, { method: "HEAD", cache: "no-store" })
      .then((res) => {
        setPhotoUrl(res.ok ? `${candidate}?t=${Date.now()}` : null);
      })
      .catch(() => setPhotoUrl(null));
  }, [hazard]);

  if (!hazard) return null;

  const cat = CATEGORY_META[hazard.category];
  const sev = SEVERITY_META[hazard.severity];
  const clearProgress = Math.min(100, Math.round((hazard.clearCount / CLEAR_CONSENSUS_THRESHOLD) * 100));
  const mapsUrl = `https://maps.google.com/?q=${hazard.lat},${hazard.lng}`;
  const deepLink =
    typeof window !== "undefined"
      ? `${window.location.origin}/?hazard=${encodeURIComponent(hazard.id)}`
      : `https://roadalert-pune.cloud.run/?hazard=${encodeURIComponent(hazard.id)}`;
  const shareText = `RoadAlert (${sev.label}) in ${hazard.area}: ${hazard.title}\nLocation: ${mapsUrl}\nLive updates: ${deepLink}`;
  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(shareText)}`;

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(deepLink);
      setCopiedLink(true);
      onToast("Direct hazard link copied!", "success");
      setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      onToast(deepLink, "info");
    }
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      onToast("Photo must be under 2 MB.", "error");
      return;
    }
    setUploading(true);
    try {
      const form = new FormData();
      form.append("photo", file);
      const res = await fetch(`/api/v1/hazards/${hazard.id}/photo`, {
        method: "POST",
        body: form,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        onToast(data.error || "Upload failed.", "error");
        return;
      }
      setPhotoUrl(`/api/v1/hazards/${hazard.id}/photo?t=${Date.now()}`);
      onToast("Photo proof uploaded & magic-byte verified!", "success");
    } catch {
      onToast("Network error during upload.", "error");
    } finally {
      setUploading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="detail-title"
      onClick={onClose}
    >
      <div
        className="max-h-[88vh] w-full max-w-lg overflow-y-auto rounded-2xl border p-5 shadow-2xl"
        style={{ background: "var(--bg-elevated)", borderColor: "var(--border)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className="rounded-lg px-2.5 py-1 text-xs font-semibold"
              style={{ background: cat.bg, color: cat.color }}
            >
              {cat.label}
            </span>
            <span
              className="rounded-lg px-2 py-1 text-[11px] font-bold uppercase"
              style={{ background: sev.ring, color: sev.color }}
            >
              {sev.label}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close hazard details"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border"
            style={{ borderColor: "var(--border)" }}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <h2 id="detail-title" className="mt-3 text-lg font-bold leading-snug">
          {hazard.title}
        </h2>
        {hazard.description && (
          <p className="mt-1.5 text-sm leading-relaxed" style={{ color: "var(--text-muted)" }}>
            {hazard.description}
          </p>
        )}

        <div className="mt-3 flex items-center gap-1.5 text-xs" style={{ color: "var(--text-muted)" }}>
          <MapPin className="h-3.5 w-3.5 text-orange-400" />
          <span>
            {hazard.area}
            {hazard.landmark ? ` • ${hazard.landmark}` : ""} ({hazard.lat.toFixed(4)}, {hazard.lng.toFixed(4)})
          </span>
        </div>

        {/* Photo Proof Section */}
        <div className="mt-5 border-t pt-4" style={{ borderColor: "var(--border)" }}>
          <div className="flex items-center justify-between text-xs font-semibold">
            <span>Photo Proof</span>
            {canUploadPhoto && (
              <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-orange-500/15 px-2.5 py-1 text-orange-400 hover:bg-orange-500/25">
                <ImagePlus className="h-3.5 w-3.5" />
                <span>{uploading ? "Checking..." : photoUrl ? "Replace" : "Attach Photo"}</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="sr-only"
                  disabled={uploading}
                  onChange={handlePhotoUpload}
                />
              </label>
            )}
          </div>
          {photoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={photoUrl}
              alt={`Verified road hazard photo for ${hazard.title}`}
              className="mt-2.5 max-h-56 w-full rounded-xl object-cover"
            />
          ) : (
            <p className="mt-1.5 text-xs" style={{ color: "var(--text-subtle)" }}>
              No photo attached yet (JPEG, PNG, or WebP up to 2 MB, magic-byte verified).
            </p>
          )}
        </div>

        {/* Consensus Progress */}
        <div className="mt-4 border-t pt-4" style={{ borderColor: "var(--border)" }}>
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold">Auto-Clear Consensus</span>
            <span style={{ color: "var(--text-muted)" }}>
              {hazard.clearCount}/{CLEAR_CONSENSUS_THRESHOLD} clears needed
            </span>
          </div>
          <div className="mt-2 h-2 w-full overflow-hidden rounded-full" style={{ background: "var(--bg-hover)" }}>
            <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${clearProgress}%` }} />
          </div>
        </div>

        {/* Actions */}
        <div className="mt-4 grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={hazard.status !== "active" || votingAction !== null}
            onClick={async () => {
              setVotingAction("confirm");
              try {
                await onVote(hazard, "confirm");
              } finally {
                setVotingAction(null);
              }
            }}
            className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold hover:bg-white/5 disabled:cursor-not-allowed disabled:opacity-45"
            style={{ background: "var(--bg-card)", borderColor: "var(--border)" }}
          >
            {votingAction === "confirm" ? (
              <Loader2 className="h-4 w-4 animate-spin text-orange-400" />
            ) : (
              <ThumbsUp className="h-4 w-4 text-orange-400" />
            )}
            Still here ({hazard.confirmCount})
          </button>
          <button
            type="button"
            disabled={hazard.status !== "active" || votingAction !== null}
            onClick={async () => {
              setVotingAction("clear");
              try {
                await onVote(hazard, "clear");
              } finally {
                setVotingAction(null);
              }
            }}
            className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold hover:bg-white/5 disabled:cursor-not-allowed disabled:opacity-45"
            style={{ background: "var(--bg-card)", borderColor: "var(--border)" }}
          >
            {votingAction === "clear" ? (
              <Loader2 className="h-4 w-4 animate-spin text-emerald-400" />
            ) : (
              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
            )}
            Cleared ({hazard.clearCount})
          </button>
        </div>

        <div className="mt-2.5 grid grid-cols-3 gap-2">
          <a
            href={mapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold text-orange-400"
            style={{ background: "var(--bg-card)", borderColor: "var(--border)" }}
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Maps
          </a>
          <button
            type="button"
            onClick={handleCopyLink}
            className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold"
            style={{ background: "var(--bg-card)", borderColor: "var(--border)" }}
          >
            {copiedLink ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Link2 className="h-3.5 w-3.5" />}
            {copiedLink ? "Copied" : "Copy Link"}
          </button>
          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 text-xs font-semibold text-white hover:bg-emerald-700"
          >
            <Share2 className="h-3.5 w-3.5" />
            WhatsApp
          </a>
        </div>
      </div>
    </div>
  );
}
