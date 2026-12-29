"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bell,
  BellOff,
  CheckCircle2,
  Clock,
  Command,
  Download,
  Droplets,
  Flame,
  Info,
  KeyRound,
  Loader2,
  LocateFixed,
  LogOut,
  MapPin,
  Moon,
  Plus,
  RefreshCw,
  Search,
  Shield,
  ShieldAlert,
  SlidersHorizontal,
  Smartphone,
  Sun,
  ThumbsUp,
  Trash2,
  Undo2,
  User,
  Volume2,
  VolumeX,
  Webhook,
  Wifi,
  WifiOff,
  X,
  Zap,
} from "lucide-react";
import {
  CATEGORY_META,
  CORRIDOR_LANDMARKS,
  HAZARD_CATEGORIES,
  HAZARD_SEVERITIES,
  MAP_BOUNDS,
  SEVERITY_META,
  type HazardCategory,
  type HazardSeverity,
  type HazardStatus,
  type UserRole,
} from "@/lib/constants";
import { LOCALE_LABELS, MESSAGES, type Locale } from "@/lib/i18n";
import { buildHazardAnnouncement, isSpeechSupported, speakText, stopSpeaking } from "@/lib/voice";
import {
  createCloudHazard,
  isFirebaseConfigured,
  observeFirebaseAuth,
  signInWithGooglePopup,
  signOutFirebase,
  subscribeToCloudHazards,
  voteCloudHazard,
  type CloudHazard,
} from "@/lib/firebase-client";
import { AnalyticsModal } from "./AnalyticsModal";
import { CorridorRadarMap } from "./CorridorRadarMap";
import { CorridorScoresStrip } from "./CorridorScoresStrip";
import { HazardDetailModal } from "./HazardDetailModal";
import { OpsConsoleModal } from "./OpsConsoleModal";
import { RouteAndSosBar } from "./RouteAndSosBar";
import { WeatherBanner } from "./WeatherBanner";
import { WebhooksModal } from "./WebhooksModal";

interface HazardItem {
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
  updatedAt: string;
  expiresAt: string;
  resolvedAt: string | null;
  version: number;
  myVote?: "confirm" | "clear" | null;
}

interface CurrentUser {
  id: string;
  email: string;
  displayName: string;
  role: UserRole;
  trustScore: number;
}

interface SessionItem {
  id: string;
  deviceLabel: string;
  ipPrefix: string;
  createdAt: string;
  lastSeenAt: string;
  isCurrent: boolean;
}

interface AuditItem {
  id: string;
  actorName: string;
  actorRole: string;
  action: string;
  targetType: string;
  targetId: string;
  metadata: Record<string, unknown>;
  ipPrefix: string;
  createdAt: string;
}

interface Stats {
  activeCount: number;
  criticalCount: number;
  resolvedToday: number;
  totalConfirmations: number;
}

interface ToastMessage {
  id: number;
  text: string;
  kind: "success" | "error" | "info";
  undoAction?: () => Promise<void>;
}

const DRAFT_STORAGE_KEY = "roadalert-report-draft";

function formatRelative(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return "just now";
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

function formatTtl(expiresAt: string): string {
  const diffMin = Math.floor((new Date(expiresAt).getTime() - Date.now()) / 60_000);
  if (diffMin <= 0) return "Expiring";
  if (diffMin < 60) return `${diffMin}m left`;
  const h = Math.floor(diffMin / 60);
  const m = diffMin % 60;
  return m > 0 ? `${h}h ${m}m left` : `${h}h left`;
}

function CategoryIcon({ category, className = "h-4 w-4" }: { category: HazardCategory; className?: string }) {
  switch (category) {
    case "waterlogging":
      return <Droplets className={className} />;
    case "oil_spill":
      return <Flame className={className} />;
    case "fallen_wire":
      return <Zap className={className} />;
    case "accident":
      return <ShieldAlert className={className} />;
    default:
      return <AlertTriangle className={className} />;
  }
}

export function RoadAlertApp() {
  const [hazards, setHazards] = useState<HazardItem[]>([]);
  const [stats, setStats] = useState<Stats>({
    activeCount: 0,
    criticalCount: 0,
    resolvedToday: 0,
    totalConfirmations: 0,
  });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [streamState, setStreamState] = useState<"live" | "reconnecting" | "offline">("reconnecting");
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [cloudUser, setCloudUser] = useState<{ uid: string; email: string | null; displayName: string } | null>(null);
  const [cloudHazards, setCloudHazards] = useState<CloudHazard[]>([]);
  const [popupFallbackUrl, setPopupFallbackUrl] = useState<string | null>(null);
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [locale, setLocale] = useState<Locale>("en");
  const [alertsEnabled, setAlertsEnabled] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(false);
  const [activeRouteAreas, setActiveRouteAreas] = useState<string[]>([]);
  const [offlineQueueCount, setOfflineQueueCount] = useState(0);
  const [gpsLoading, setGpsLoading] = useState(false);
  const t = MESSAGES[locale];

  // Filters synced to URL
  const [searchInput, setSearchInput] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<HazardCategory | "all">("all");
  const [severityFilter, setSeverityFilter] = useState<HazardSeverity | "all">("all");
  const [statusFilter, setStatusFilter] = useState<HazardStatus | "all">("active");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [selectedHazardId, setSelectedHazardId] = useState<string | null>(null);
  const [detailHazardId, setDetailHazardId] = useState<string | null>(null);

  // Modals
  const [reportOpen, setReportOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [auditOpen, setAuditOpen] = useState(false);
  const [analyticsOpen, setAnalyticsOpen] = useState(false);
  const [webhooksOpen, setWebhooksOpen] = useState(false);
  const [opsOpen, setOpsOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<"live" | "corridors">("live");
  const [cmdOpen, setCmdOpen] = useState(false);
  const [cmdQuery, setCmdQuery] = useState("");

  // Toast queue
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const toastIdRef = useRef(0);

  // Report form state (autosaved draft)
  const [draft, setDraft] = useState({
    title: "",
    description: "",
    category: "waterlogging" as HazardCategory,
    severity: "high" as HazardSeverity,
    area: "Ravet",
    landmark: "Near PCCOER Campus Rd",
    lat: 18.6517,
    lng: 73.7616,
  });
  const [reportSubmitting, setReportSubmitting] = useState(false);
  const [reportErrors, setReportErrors] = useState<Record<string, string>>({});
  const [duplicateConflict, setDuplicateConflict] = useState<{
    hazard: HazardItem;
    distanceMeters: number;
  } | null>(null);
  const [pickOnMap, setPickOnMap] = useState(false);
  const reportIdemKeyRef = useRef<string>("");

  // Auth modal state
  const [authTab, setAuthTab] = useState<"login" | "signup" | "devices">("login");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authName, setAuthName] = useState("");
  const [authError, setAuthError] = useState("");
  const [authLoading, setAuthLoading] = useState(false);
  const [sessions, setSessions] = useState<SessionItem[]>([]);

  // Audit logs state
  const [auditLogs, setAuditLogs] = useState<AuditItem[]>([]);
  const [auditLoading, setAuditLoading] = useState(false);

  // Per-action loading locks
  const [busyHazardId, setBusyHazardId] = useState<string | null>(null);
  const [revokingSessionId, setRevokingSessionId] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  const pushToast = useCallback(
    (text: string, kind: ToastMessage["kind"] = "info", undoAction?: () => Promise<void>) => {
      const id = ++toastIdRef.current;
      setToasts((prev) => [...prev.slice(-3), { id, text, kind, undoAction }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, kind === "error" ? 7000 : undoAction ? 6500 : 3800);
    },
    [],
  );

  // Sync theme on mount
  useEffect(() => {
    const current = document.documentElement.getAttribute("data-theme");
    if (current === "light" || current === "dark") {
      setTheme(current);
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === "dark" ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", next);
      try {
        localStorage.setItem("roadalert-theme", next);
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  useEffect(() => {
    try {
      const savedLocale = localStorage.getItem("roadalert-locale");
      if (savedLocale === "en" || savedLocale === "mr" || savedLocale === "hi") {
        setLocale(savedLocale);
      }
    } catch {
      // ignore
    }
  }, []);

  const changeLocale = useCallback((next: Locale) => {
    setLocale(next);
    try {
      localStorage.setItem("roadalert-locale", next);
    } catch {
      // ignore
    }
  }, []);

  const toggleVoice = useCallback(() => {
    if (voiceEnabled) {
      setVoiceEnabled(false);
      stopSpeaking();
      pushToast("Voice alerts muted.", "info");
      return;
    }
    if (!isSpeechSupported()) {
      pushToast("Voice alerts aren't supported in this browser.", "error");
      return;
    }
    setVoiceEnabled(true);
    speakText(
      locale === "mr"
        ? "रोडअलर्ट व्हॉइस अलर्ट सुरू झाले आहेत."
        : locale === "hi"
          ? "रोडअलर्ट वॉइस अलर्ट चालू हो गए हैं।"
          : "RoadAlert voice alerts enabled. Ride safe.",
      locale,
    );
    pushToast("Hands-free voice alerts active!", "success");
  }, [voiceEnabled, locale, pushToast]);

  const handleChangeRoute = useCallback((areas: string[]) => {
    setActiveRouteAreas(areas);
    try {
      localStorage.setItem("roadalert-route-areas", JSON.stringify(areas));
    } catch {
      // ignore
    }
  }, []);

  // Register PWA Service Worker & restore saved route + offline queue count
  useEffect(() => {
    if (typeof window !== "undefined" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        // ignore SW registration failures in unsupported dev contexts
      });
    }
    try {
      const savedRoute = localStorage.getItem("roadalert-route-areas");
      if (savedRoute) {
        const parsed = JSON.parse(savedRoute);
        if (Array.isArray(parsed)) setActiveRouteAreas(parsed.filter((x) => typeof x === "string"));
      }
      const rawQueue = localStorage.getItem("roadalert-offline-queue");
      if (rawQueue) {
        const q = JSON.parse(rawQueue);
        if (Array.isArray(q)) setOfflineQueueCount(q.length);
      }
    } catch {
      // ignore
    }
  }, []);

  const toggleAlerts = useCallback(async () => {
    if (alertsEnabled) {
      setAlertsEnabled(false);
      pushToast("Browser alerts paused.", "info");
      return;
    }
    if (typeof window === "undefined" || !("Notification" in window)) {
      pushToast("This browser does not support desktop alerts.", "error");
      return;
    }
    if (Notification.permission === "granted") {
      setAlertsEnabled(true);
      pushToast("Critical hazard alerts enabled!", "success");
      return;
    }
    const perm = await Notification.requestPermission();
    if (perm === "granted") {
      setAlertsEnabled(true);
      pushToast("Critical hazard alerts enabled!", "success");
    } else {
      pushToast("Notification permission denied by browser.", "error");
    }
  }, [alertsEnabled, pushToast]);

  const handleDetectGps = useCallback(() => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      pushToast("GPS not available on this device.", "error");
      return;
    }
    setGpsLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(4));
        const lng = Number(pos.coords.longitude.toFixed(4));
        const inCorridor =
          lat >= MAP_BOUNDS.minLat - 0.1 &&
          lat <= MAP_BOUNDS.maxLat + 0.1 &&
          lng >= MAP_BOUNDS.minLng - 0.1 &&
          lng <= MAP_BOUNDS.maxLng + 0.1;

        if (!inCorridor) {
          pushToast("GPS is outside Pune/PCMC corridor — keeping pinned location.", "info");
          setGpsLoading(false);
          return;
        }
        let bestArea = "Ravet";
        let bestDist = Infinity;
        for (const lm of CORRIDOR_LANDMARKS) {
          const d = (lm.lat - lat) ** 2 + (lm.lng - lng) ** 2;
          if (d < bestDist) {
            bestDist = d;
            bestArea = lm.name.replace("PCCOER ", "").replace(" Ph1", "");
          }
        }
        setDraft((d) => ({ ...d, lat, lng, area: bestArea }));
        pushToast(`GPS locked near ${bestArea} (${lat}, ${lng})`, "success");
        setGpsLoading(false);
      },
      () => {
        pushToast("Could not read GPS location. Check permissions.", "error");
        setGpsLoading(false);
      },
      { enableHighAccuracy: true, timeout: 7000 },
    );
  }, [pushToast]);

  // Load initial URL params & saved draft
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const q = params.get("q") ?? "";
    const cat = params.get("category") ?? "all";
    const sev = params.get("severity") ?? "all";
    const st = params.get("status") ?? "active";
    if (q) {
      setSearchInput(q);
      setDebouncedQ(q);
    }
    if (cat === "all" || (HAZARD_CATEGORIES as readonly string[]).includes(cat)) {
      setCategoryFilter(cat as HazardCategory | "all");
    }
    if (sev === "all" || (HAZARD_SEVERITIES as readonly string[]).includes(sev)) {
      setSeverityFilter(sev as HazardSeverity | "all");
    }
    if (["all", "active", "resolved", "expired", "removed"].includes(st)) {
      setStatusFilter(st as HazardStatus | "all");
    }
    const deepHazard = params.get("hazard");
    if (deepHazard) {
      setSelectedHazardId(deepHazard);
      setDetailHazardId(deepHazard);
    }

    try {
      const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed.title === "string") {
          setDraft((prev) => ({ ...prev, ...parsed }));
        }
      }
    } catch {
      // ignore corrupted draft
    }
  }, []);

  // Persist report draft automatically
  useEffect(() => {
    try {
      if (draft.title || draft.description) {
        localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft));
      } else {
        localStorage.removeItem(DRAFT_STORAGE_KEY);
      }
    } catch {
      // ignore storage quota errors
    }
  }, [draft]);

  // Debounce search input (300ms)
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQ(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // Sync filters into URL without reloading
  useEffect(() => {
    const params = new URLSearchParams();
    if (debouncedQ) params.set("q", debouncedQ);
    if (categoryFilter !== "all") params.set("category", categoryFilter);
    if (severityFilter !== "all") params.set("severity", severityFilter);
    if (statusFilter !== "active") params.set("status", statusFilter);
    const qs = params.toString();
    const nextUrl = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
    window.history.replaceState(null, "", nextUrl);
  }, [debouncedQ, categoryFilter, severityFilter, statusFilter]);

  // Keyboard shortcuts: Ctrl+K command palette, Escape closes modals
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdOpen((v) => !v);
      } else if (e.key === "Escape") {
        setCmdOpen(false);
        setReportOpen(false);
        setAuthOpen(false);
        setAuditOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // Fetch current session
  const fetchMe = useCallback(async () => {
    try {
      const res = await fetch("/api/v1/auth/me", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      setUser(data.user ?? null);
    } catch {
      // keep previous state
    }
  }, []);

  useEffect(() => {
    fetchMe();
  }, [fetchMe]);

  // Observe Firebase Auth (Google Sign-In) & attach live Firestore onSnapshot listener
  useEffect(() => {
    if (!isFirebaseConfigured()) return;
    let unsubHazards: (() => void) | null = null;
    const unsubAuth = observeFirebaseAuth((fbUser) => {
      if (fbUser) {
        setCloudUser({
          uid: fbUser.uid,
          email: fbUser.email,
          displayName: fbUser.displayName || fbUser.email?.split("@")[0] || "Google Rider",
        });
      } else {
        setCloudUser(null);
      }
      unsubHazards?.();
      unsubHazards = subscribeToCloudHazards(
        (docs) => setCloudHazards(docs),
        () => {
          // Graceful fallback to local SSE stream if Firestore query is unavailable
        },
      );
    });
    return () => {
      unsubAuth();
      unsubHazards?.();
    };
  }, []);

  const handleGoogleSignIn = useCallback(async () => {
    setAuthError("");
    setPopupFallbackUrl(null);
    setAuthLoading(true);
    try {
      const fbUser = await signInWithGooglePopup();
      if (fbUser) {
        setAuthOpen(false);
        pushToast(`Signed in with Google as ${fbUser.displayName || fbUser.email}! Cloud Sync active.`, "success");
      }
    } catch (err) {
      const code = (err as { code?: string })?.code ?? "";
      const msg = (err as Error).message || "Google Sign-In failed";
      console.error("Google Sign-In error:", code || msg, err);
      if (
        code === "auth/popup-blocked" ||
        code === "auth/popup-closed-by-user" ||
        code === "auth/cancelled-popup-request" ||
        code === "auth/unauthorized-domain" ||
        msg.includes("popup-blocked") ||
        msg.includes("popup-closed-by-user") ||
        msg.includes("cancelled-popup-request") ||
        msg.includes("unauthorized-domain")
      ) {
        setPopupFallbackUrl(window.location.href);
        setAuthError("Popup was blocked or closed. Open in a standalone browser tab to sign in with Google.");
      } else if (code === "auth/internal-error" || msg.includes("internal-error")) {
        setPopupFallbackUrl(window.location.href);
        setAuthError(
          "Google Sign-In could not load in this browser window (popup or apis.google.com blocked). Refresh once or open in a standalone browser tab (disable shields/adblock if needed).",
        );
      } else {
        setAuthError(msg);
      }
    } finally {
      setAuthLoading(false);
    }
  }, [pushToast]);

  // Fetch hazards with AbortController so stale responses never overwrite newer ones
  const fetchHazards = useCallback(
    async (signal?: AbortSignal) => {
      setLoadError(null);
      const params = new URLSearchParams({
        status: statusFilter,
        category: categoryFilter,
        severity: severityFilter,
        page: String(page),
        pageSize: "12",
      });
      if (debouncedQ) params.set("q", debouncedQ);

      try {
        const res = await fetch(`/api/v1/hazards?${params.toString()}`, {
          signal,
          cache: "no-store",
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.error || "Failed to load hazards");
        }
        const data = await res.json();
        setHazards(data.items ?? []);
        setStats(data.stats ?? { activeCount: 0, criticalCount: 0, resolvedToday: 0, totalConfirmations: 0 });
        setTotalPages(data.totalPages ?? 1);
      } catch (err) {
        if ((err as Error).name === "AbortError") return;
        setLoadError((err as Error).message || "Could not reach RoadAlert server");
      } finally {
        setLoading(false);
      }
    },
    [statusFilter, categoryFilter, severityFilter, debouncedQ, page],
  );

  useEffect(() => {
    const controller = new AbortController();
    fetchHazards(controller.signal);
    return () => controller.abort();
  }, [fetchHazards]);

  // Live SSE Stream subscription
  useEffect(() => {
    let es: EventSource | null = null;
    let closed = false;

    const connect = () => {
      if (closed) return;
      es = new EventSource("/api/v1/hazards/stream");

      es.addEventListener("connected", () => {
        setStreamState("live");
      });

      const refreshOnEvent = (type: string) => (ev: MessageEvent) => {
        setStreamState("live");
        try {
          const payload = JSON.parse(ev.data) as { data?: HazardItem };
          const h = payload.data;
          if (!h || !h.id) {
            fetchHazards();
            return;
          }

          if (type === "hazard:created") {
            fetchHazards();
            const matchesRoute =
              activeRouteAreas.length === 0 ||
              activeRouteAreas.some((a) => h.area.toLowerCase().includes(a.toLowerCase()));
            pushToast(`New ${SEVERITY_META[h.severity].label} alert in ${h.area}: ${h.title}`, "info");
            if (matchesRoute && (h.severity === "critical" || h.severity === "high")) {
              if (voiceEnabled) {
                speakText(buildHazardAnnouncement(h, locale), locale);
              }
              if (
                alertsEnabled &&
                typeof window !== "undefined" &&
                "Notification" in window &&
                Notification.permission === "granted"
              ) {
                new Notification(`RoadAlert • ${h.area} (${SEVERITY_META[h.severity].label})`, {
                  body: h.title,
                  tag: h.id,
                });
              }
            }
          } else if (type === "hazard:voted" || type === "hazard:status" || type === "hazard:expired") {
            setHazards((prev) =>
              prev.map((item) => (item.id === h.id ? { ...item, ...h, myVote: item.myVote } : item)),
            );
            fetchHazards();
          }
        } catch {
          fetchHazards();
        }
      };

      es.addEventListener("hazard:created", refreshOnEvent("hazard:created"));
      es.addEventListener("hazard:voted", refreshOnEvent("hazard:voted"));
      es.addEventListener("hazard:status", refreshOnEvent("hazard:status"));
      es.addEventListener("hazard:expired", refreshOnEvent("hazard:expired"));

      es.onerror = () => {
        setStreamState(navigator.onLine ? "reconnecting" : "offline");
      };
    };

    connect();

    const flushOfflineQueue = async () => {
      try {
        const raw = localStorage.getItem("roadalert-offline-queue");
        if (!raw) return;
        const queue = JSON.parse(raw) as Array<{ key: string; body: Record<string, unknown> }>;
        if (!Array.isArray(queue) || queue.length === 0) return;
        const remaining: typeof queue = [];
        let sent = 0;
        for (const item of queue) {
          try {
            const res = await fetch("/api/v1/hazards", {
              method: "POST",
              headers: { "Content-Type": "application/json", "Idempotency-Key": item.key },
              body: JSON.stringify(item.body),
            });
            if (res.ok) sent++;
            else remaining.push(item);
          } catch {
            remaining.push(item);
          }
        }
        localStorage.setItem("roadalert-offline-queue", JSON.stringify(remaining));
        setOfflineQueueCount(remaining.length);
        if (sent > 0) {
          pushToast(`Synced ${sent} queued offline report${sent > 1 ? "s" : ""}!`, "success");
          fetchHazards();
        }
      } catch {
        // ignore storage errors
      }
    };

    const onOnline = () => {
      setStreamState("reconnecting");
      fetchHazards();
      flushOfflineQueue();
    };
    const onOffline = () => setStreamState("offline");
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);

    return () => {
      closed = true;
      es?.close();
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [fetchHazards, pushToast, voiceEnabled, alertsEnabled, activeRouteAreas, locale]);

  const fetchSessions = useCallback(async () => {
    try {
      const res = await fetch("/api/v1/sessions", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      setSessions(data.sessions ?? []);
    } catch {
      // ignore
    }
  }, []);

  const fetchAuditLogs = useCallback(async () => {
    setAuditLoading(true);
    try {
      const res = await fetch("/api/v1/audit", { cache: "no-store" });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || "Access denied");
      }
      const data = await res.json();
      setAuditLogs(data.logs ?? []);
    } catch (err) {
      pushToast((err as Error).message, "error");
    } finally {
      setAuditLoading(false);
    }
  }, [pushToast]);

  const openReportModal = useCallback(() => {
    if (!user && !cloudUser) {
      setAuthTab("login");
      setAuthOpen(true);
      pushToast("Sign in first to post a verified hazard alert.", "info");
      return;
    }
    reportIdemKeyRef.current = crypto.randomUUID();
    setReportErrors({});
    setDuplicateConflict(null);
    setReportOpen(true);
  }, [user, cloudUser, pushToast]);

  const submitReport = async (forceCreate = false) => {
    setReportSubmitting(true);
    setReportErrors({});

    // Persist directly to Firestore (roadalert-db) when signed in with Google
    if (cloudUser && isFirebaseConfigured()) {
      try {
        const cloudId = `cf-${crypto.randomUUID().slice(0, 8)}`;
        await createCloudHazard({ id: cloudId, ...draft });
        if (!user) {
          setDraft({
            title: "",
            description: "",
            category: "waterlogging",
            severity: "high",
            area: "Ravet",
            landmark: "Near PCCOER Campus Rd",
            lat: 18.6517,
            lng: 73.7616,
          });
          setReportOpen(false);
          setPickOnMap(false);
          pushToast("Hazard saved permanently to Firestore Cloud!", "success");
          setReportSubmitting(false);
          return;
        }
      } catch (err) {
        if (!user) {
          pushToast((err as Error).message || "Could not save to Firestore", "error");
          setReportSubmitting(false);
          return;
        }
      }
    }

    try {
      const res = await fetch("/api/v1/hazards", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": forceCreate
            ? crypto.randomUUID()
            : reportIdemKeyRef.current || crypto.randomUUID(),
        },
        body: JSON.stringify(forceCreate ? { ...draft, forceCreate: true } : draft),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 409 && data.duplicate) {
        setDuplicateConflict({
          hazard: data.duplicate as HazardItem,
          distanceMeters: Number(data.distanceMeters ?? 0),
        });
        return;
      }
      if (!res.ok) {
        if (data.fieldErrors) {
          const mapped: Record<string, string> = {};
          for (const [k, v] of Object.entries(data.fieldErrors as Record<string, string[]>)) {
            if (Array.isArray(v) && v[0]) mapped[k] = v[0];
          }
          setReportErrors(mapped);
        }
        pushToast(data.error || "Could not submit hazard", "error");
        return;
      }
      setDuplicateConflict(null);

      setDraft({
        title: "",
        description: "",
        category: "waterlogging",
        severity: "high",
        area: "Ravet",
        landmark: "Near PCCOER Campus Rd",
        lat: 18.6517,
        lng: 73.7616,
      });
      try {
        localStorage.removeItem(DRAFT_STORAGE_KEY);
      } catch {
        // ignore
      }
      setReportOpen(false);
      setPickOnMap(false);
      pushToast("Hazard broadcast live to riders!", "success");
      fetchHazards();
    } catch {
      try {
        const raw = localStorage.getItem("roadalert-offline-queue");
        const queue = raw ? (JSON.parse(raw) as Array<{ key: string; body: typeof draft }>) : [];
        queue.push({ key: reportIdemKeyRef.current || crypto.randomUUID(), body: { ...draft } });
        localStorage.setItem("roadalert-offline-queue", JSON.stringify(queue));
        setOfflineQueueCount(queue.length);
        setReportOpen(false);
        pushToast("Offline — report queued and will auto-send when back online.", "info");
      } catch {
        pushToast("Network error — your draft is saved safely.", "error");
      }
    } finally {
      setReportSubmitting(false);
    }
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitReport(false);
  };

  // Optimistic consensus vote with rollback if server rejects
  const handleVote = async (hazard: HazardItem, vote: "confirm" | "clear") => {
    if (!user && !cloudUser) {
      setAuthTab("login");
      setAuthOpen(true);
      pushToast("Sign in to confirm or clear hazards.", "info");
      return;
    }

    if (cloudUser && hazard.id.startsWith("cf-")) {
      setBusyHazardId(hazard.id);
      try {
        await voteCloudHazard(hazard.id, vote);
        pushToast(vote === "confirm" ? "Confirmed in Firestore Cloud!" : "Marked cleared in Firestore Cloud!", "success");
      } catch (err) {
        pushToast((err as Error).message || "Could not record cloud vote", "error");
      } finally {
        setBusyHazardId(null);
      }
      return;
    }

    if (!user) {
      pushToast("Sign in with a local rider account to vote on local seed hazards.", "info");
      return;
    }

    const prevSnapshot = hazards;
    setHazards((curr) =>
      curr.map((h) => {
        if (h.id !== hazard.id || h.myVote === vote) return h;
        let confirmCount = h.confirmCount;
        let clearCount = h.clearCount;
        if (h.myVote === "confirm") confirmCount = Math.max(0, confirmCount - 1);
        if (h.myVote === "clear") clearCount = Math.max(0, clearCount - 1);
        if (vote === "confirm") confirmCount += 1;
        if (vote === "clear") clearCount += 1;
        return { ...h, confirmCount, clearCount, myVote: vote };
      }),
    );

    setBusyHazardId(hazard.id);
    try {
      const res = await fetch(`/api/v1/hazards/${hazard.id}/vote`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ vote }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setHazards(prevSnapshot);
        pushToast(data.error || "Could not record vote", "error");
        return;
      }
      if (data.hazard) {
        setHazards((curr) => curr.map((h) => (h.id === hazard.id ? data.hazard : h)));
      }
      if (data.autoResolved) {
        pushToast("Consensus reached — hazard marked cleared!", "success");
        fetchHazards();
      } else {
        pushToast(vote === "confirm" ? "Confirmed hazard is still there." : "Marked as cleared.", "success");
      }
    } catch {
      setHazards(prevSnapshot);
      pushToast("Connection error — vote reverted.", "error");
    } finally {
      setBusyHazardId(null);
    }
  };

  // Status update with Undo Toast
  const handleStatusChange = async (hazard: HazardItem, nextStatus: "resolved" | "removed" | "active") => {
    const prevStatus = hazard.status;
    setBusyHazardId(hazard.id);
    try {
      const res = await fetch(`/api/v1/hazards/${hazard.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus, reason: `Updated via dashboard` }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        pushToast(data.error || "Could not update status", "error");
        return;
      }
      fetchHazards();
      pushToast(
        nextStatus === "resolved"
          ? "Hazard marked resolved."
          : nextStatus === "removed"
            ? "Report removed by moderation."
            : "Hazard restored to live stream.",
        "success",
        nextStatus !== "active"
          ? async () => {
              await fetch(`/api/v1/hazards/${hazard.id}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ status: prevStatus === "active" ? "active" : "resolved", reason: "Undo action" }),
              });
              fetchHazards();
              pushToast("Change undone.", "info");
            }
          : undefined,
      );
    } catch {
      pushToast("Network error while updating hazard.", "error");
    } finally {
      setBusyHazardId(null);
    }
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError("");
    setAuthLoading(true);
    try {
      const endpoint = authTab === "signup" ? "/api/v1/auth/signup" : "/api/v1/auth/login";
      const payload =
        authTab === "signup"
          ? { email: authEmail, password: authPassword, displayName: authName }
          : { email: authEmail, password: authPassword };
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setAuthError(data.error || "Authentication failed");
        return;
      }
      setUser(data.user);
      setAuthPassword("");
      setAuthOpen(false);
      pushToast(`Welcome back, ${data.user.displayName}!`, "success");
      fetchHazards();
    } catch {
      setAuthError("Could not reach server. Try again.");
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = async () => {
    setSigningOut(true);
    try {
      await fetch("/api/v1/auth/logout", { method: "POST" }).catch(() => {});
      await signOutFirebase().catch(() => {});
      setUser(null);
      setCloudUser(null);
      setAuthOpen(false);
      pushToast("Signed out safely.", "info");
      fetchHazards();
    } finally {
      setSigningOut(false);
    }
  };

  const handleRevokeSession = async (id: string | "all") => {
    setRevokingSessionId(id);
    try {
      const query = id === "all" ? "all=true" : `id=${encodeURIComponent(id)}`;
      const res = await fetch(`/api/v1/sessions?${query}`, { method: "DELETE" });
      if (res.ok) {
        pushToast(id === "all" ? "Signed out all other devices." : "Device session revoked.", "success");
        fetchSessions();
      } else {
        pushToast("Could not revoke session.", "error");
      }
    } catch {
      pushToast("Network error while revoking session.", "error");
    } finally {
      setRevokingSessionId(null);
    }
  };

  const commandActions = useMemo(() => {
    const list = [
      { label: "Report a New Road Hazard", hint: "Post live alert", action: () => openReportModal() },
      { label: "Filter: Critical Only", hint: "High risk", action: () => setSeverityFilter("critical") },
      { label: "Filter: Waterlogging", hint: "Monsoon alerts", action: () => setCategoryFilter("waterlogging") },
      { label: "Filter: Oil / Diesel Spills", hint: "Skid risk", action: () => setCategoryFilter("oil_spill") },
      { label: "Clear All Filters", hint: "Reset view", action: () => { setSearchInput(""); setCategoryFilter("all"); setSeverityFilter("all"); setStatusFilter("active"); } },
      { label: `Switch to ${theme === "dark" ? "Light" : "Dark"} Mode`, hint: "Appearance", action: toggleTheme },
      { label: user ? "Manage Devices / Sign Out" : "Sign In / Create Account", hint: "Account", action: () => { setAuthTab(user ? "devices" : "login"); setAuthOpen(true); if (user) fetchSessions(); } },
    ];
    if (user && (user.role === "moderator" || user.role === "admin")) {
      list.push({
        label: "Open Moderation Audit Log",
        hint: "Security",
        action: () => {
          setAuditOpen(true);
          fetchAuditLogs();
        },
      });
    }
    const q = cmdQuery.trim().toLowerCase();
    return q ? list.filter((a) => a.label.toLowerCase().includes(q) || a.hint.toLowerCase().includes(q)) : list;
  }, [cmdQuery, theme, user, openReportModal, toggleTheme, fetchSessions, fetchAuditLogs]);

  const isMod = user?.role === "moderator" || user?.role === "admin";
  const visibleHazards = useMemo(() => {
    const mergedMap = new Map<string, HazardItem>();
    for (const h of hazards) {
      mergedMap.set(h.id, h);
    }
    for (const ch of cloudHazards) {
      if (!mergedMap.has(ch.id)) {
        mergedMap.set(ch.id, {
          ...ch,
          resolvedAt: null,
          version: 1,
          myVote: null,
        });
      }
    }
    const merged = [...mergedMap.values()];
    if (activeRouteAreas.length === 0) return merged;
    return merged.filter((h) =>
      activeRouteAreas.some((a) => h.area.toLowerCase().includes(a.toLowerCase())),
    );
  }, [hazards, cloudHazards, activeRouteAreas]);

  return (
    <div className="min-h-screen pb-16">
      {/* Sleek Minimal Glass Navbar */}
      <header
        className="sticky top-0 z-30 border-b backdrop-blur-xl"
        style={{ background: "color-mix(in srgb, var(--bg) 78%, transparent)", borderColor: "var(--border)" }}
      >
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-500 text-white">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div className="leading-tight">
              <div className="flex items-center gap-2">
                <h1 className="text-[15px] font-extrabold tracking-tight sm:text-base">RoadAlert</h1>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                    streamState === "live"
                      ? "bg-emerald-500/15 text-emerald-400"
                      : streamState === "reconnecting"
                        ? "bg-amber-500/15 text-amber-400"
                        : "bg-red-500/15 text-red-400"
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      streamState === "live" ? "bg-emerald-400 animate-pulse" : streamState === "reconnecting" ? "bg-amber-400" : "bg-red-400"
                    }`}
                  />
                  {streamState === "live" ? t.live : streamState === "reconnecting" ? t.syncing : t.offline}
                </span>
              </div>
              <p className="hidden text-[11px] sm:block" style={{ color: "var(--text-subtle)" }}>
                {t.subtitle}
              </p>
            </div>
          </div>

          <nav
            aria-label="Primary view"
            className="hidden items-center rounded-full border p-1 text-xs md:inline-flex"
            style={{ background: "var(--bg-card)", borderColor: "var(--border)" }}
          >
            <button
              type="button"
              onClick={() => setActiveTab("live")}
              className={`rounded-full px-4 py-1.5 font-semibold transition ${
                activeTab === "live" ? "bg-white/10 text-white shadow-sm" : "opacity-65 hover:opacity-100"
              }`}
              style={activeTab === "live" && theme === "light" ? { background: "#0f172a", color: "#fff" } : undefined}
            >
              Live Feed
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("corridors")}
              className={`rounded-full px-4 py-1.5 font-semibold transition ${
                activeTab === "corridors" ? "bg-white/10 text-white shadow-sm" : "opacity-65 hover:opacity-100"
              }`}
              style={activeTab === "corridors" && theme === "light" ? { background: "#0f172a", color: "#fff" } : undefined}
            >
              Corridors
            </button>
            <button
              type="button"
              onClick={() => setAnalyticsOpen(true)}
              className="rounded-full px-4 py-1.5 font-semibold opacity-65 transition hover:opacity-100"
            >
              Analytics
            </button>
          </nav>

          <div className="relative flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              aria-label="Open controls menu"
              className={`inline-flex h-10 w-10 items-center justify-center rounded-full border transition ${
                menuOpen ? "border-orange-500/60 bg-orange-500/10 text-orange-400" : ""
              }`}
              style={menuOpen ? undefined : { background: "var(--bg-card)", borderColor: "var(--border)" }}
            >
              <SlidersHorizontal className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => {
                setAuthTab(user ? "devices" : "login");
                setAuthOpen(true);
                if (user) fetchSessions();
              }}
              className="inline-flex h-10 items-center gap-2 rounded-full border px-4 text-xs font-semibold transition hover:opacity-90"
              style={{ background: "var(--bg-card)", borderColor: "var(--border)" }}
            >
              <User className="h-4 w-4 text-orange-400" />
              <span className="hidden max-w-[96px] truncate sm:inline">
                {user ? user.displayName : cloudUser ? cloudUser.displayName : t.signIn}
              </span>
            </button>

            <button
              type="button"
              onClick={openReportModal}
              className="inline-flex h-10 items-center gap-2 rounded-full bg-orange-500 px-4 text-xs font-bold text-white transition hover:bg-orange-600 sm:text-sm"
            >
              <Plus className="h-4 w-4" />
              <span>{t.report}</span>
            </button>

            {menuOpen && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setMenuOpen(false)} />
                <div
                  className="animate-slide-up absolute right-0 top-12 z-50 w-64 space-y-1 rounded-2xl border p-3 shadow-2xl backdrop-blur-2xl"
                  style={{ background: "var(--bg-card-solid)", borderColor: "var(--border-strong)" }}
                >
                  <div className="mb-1 flex items-center justify-between px-2 py-1 text-[11px] font-semibold uppercase tracking-wider" style={{ color: "var(--text-subtle)" }}>
                    <span>Language</span>
                    <div className="inline-flex gap-1">
                      {(["en", "mr", "hi"] as Locale[]).map((loc) => (
                        <button
                          key={loc}
                          type="button"
                          onClick={() => changeLocale(loc)}
                          className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                            locale === loc ? "bg-orange-500 text-white" : "opacity-60 hover:opacity-100"
                          }`}
                        >
                          {LOCALE_LABELS[loc]}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="my-1 border-t" style={{ borderColor: "var(--border)" }} />
                  <button
                    type="button"
                    onClick={() => { toggleTheme(); setMenuOpen(false); }}
                    className="flex h-9 w-full items-center gap-2 rounded-xl px-3 text-xs font-medium transition hover:bg-white/5"
                  >
                    {theme === "dark" ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
                    {theme === "dark" ? "Light Mode" : "Dark Mode"}
                  </button>
                  <button
                    type="button"
                    onClick={() => { toggleVoice(); setMenuOpen(false); }}
                    className="flex h-9 w-full items-center justify-between rounded-xl px-3 text-xs font-medium transition hover:bg-white/5"
                  >
                    <span className="flex items-center gap-2">
                      {voiceEnabled ? <Volume2 className="h-4 w-4 text-orange-400" /> : <VolumeX className="h-4 w-4" />}
                      Voice Alerts
                    </span>
                    <span className={`text-[10px] font-bold ${voiceEnabled ? "text-emerald-400" : "opacity-50"}`}>
                      {voiceEnabled ? "ON" : "OFF"}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => { toggleAlerts(); setMenuOpen(false); }}
                    className="flex h-9 w-full items-center justify-between rounded-xl px-3 text-xs font-medium transition hover:bg-white/5"
                  >
                    <span className="flex items-center gap-2">
                      {alertsEnabled ? <Bell className="h-4 w-4 text-emerald-400" /> : <BellOff className="h-4 w-4" />}
                      Push Alerts
                    </span>
                    <span className={`text-[10px] font-bold ${alertsEnabled ? "text-emerald-400" : "opacity-50"}`}>
                      {alertsEnabled ? "ON" : "OFF"}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => { setAnalyticsOpen(true); setMenuOpen(false); }}
                    className="flex h-9 w-full items-center gap-2 rounded-xl px-3 text-xs font-medium transition hover:bg-white/5"
                  >
                    <BarChart3 className="h-4 w-4 text-orange-400" /> Hotspot Analytics
                  </button>
                  <button
                    type="button"
                    onClick={() => { setCmdOpen(true); setMenuOpen(false); }}
                    className="flex h-9 w-full items-center justify-between rounded-xl px-3 text-xs font-medium transition hover:bg-white/5"
                  >
                    <span className="flex items-center gap-2">
                      <Command className="h-4 w-4 text-orange-400" /> Command Palette
                    </span>
                    <kbd className="rounded border px-1.5 py-0.5 text-[10px] opacity-60" style={{ borderColor: "var(--border-strong)" }}>
                      ^K
                    </kbd>
                  </button>
                  <a
                    href={`/api/v1/hazards/export?format=csv&status=${encodeURIComponent(statusFilter)}&category=${encodeURIComponent(categoryFilter)}&severity=${encodeURIComponent(severityFilter)}`}
                    onClick={() => setMenuOpen(false)}
                    className="flex h-9 w-full items-center gap-2 rounded-xl px-3 text-xs font-medium transition hover:bg-white/5"
                  >
                    <Download className="h-4 w-4 text-orange-400" /> {t.exportCsv}
                  </a>
                  {isMod && (
                    <>
                      <div className="my-1 border-t" style={{ borderColor: "var(--border)" }} />
                      <div className="px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-orange-400">
                        Moderation &amp; Ops
                      </div>
                      <button
                        type="button"
                        onClick={() => { setOpsOpen(true); setMenuOpen(false); }}
                        className="flex h-9 w-full items-center gap-2 rounded-xl px-3 text-xs font-medium transition hover:bg-white/5"
                      >
                        <Activity className="h-4 w-4 text-emerald-400" /> Live Ops Console
                      </button>
                      <button
                        type="button"
                        onClick={() => { setWebhooksOpen(true); setMenuOpen(false); }}
                        className="flex h-9 w-full items-center gap-2 rounded-xl px-3 text-xs font-medium transition hover:bg-white/5"
                      >
                        <Webhook className="h-4 w-4 text-orange-400" /> Signed Webhooks
                      </button>
                      <button
                        type="button"
                        onClick={() => { setAuditOpen(true); fetchAuditLogs(); setMenuOpen(false); }}
                        className="flex h-9 w-full items-center gap-2 rounded-xl px-3 text-xs font-medium transition hover:bg-white/5"
                      >
                        <Shield className="h-4 w-4 text-orange-400" /> Audit Log
                      </button>
                    </>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 pt-6 sm:px-6">
        {/* Mobile Tab Bar */}
        <nav
          aria-label="Mobile view switcher"
          className="glass-panel grid grid-cols-3 gap-1 rounded-2xl p-1 text-xs md:hidden"
        >
          <button
            type="button"
            onClick={() => setActiveTab("live")}
            className={`h-9 rounded-xl font-semibold transition ${
              activeTab === "live" ? "bg-orange-500 text-white" : "opacity-70"
            }`}
          >
            Live Feed
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("corridors")}
            className={`h-9 rounded-xl font-semibold transition ${
              activeTab === "corridors" ? "bg-orange-500 text-white" : "opacity-70"
            }`}
          >
            Corridors
          </button>
          <button
            type="button"
            onClick={() => setAnalyticsOpen(true)}
            className="h-9 rounded-xl font-semibold opacity-70"
          >
            Analytics
          </button>
        </nav>

        <section className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="glass-panel flex flex-wrap items-center gap-x-6 gap-y-2 rounded-2xl px-4 py-3 text-xs">
            <span className="inline-flex items-center gap-2 font-semibold">
              <span className="h-2 w-2 rounded-full bg-orange-400" />
              <strong className="tabular-nums">{stats.activeCount}</strong>
              <span style={{ color: "var(--text-muted)" }}>Active</span>
            </span>
            <span className="inline-flex items-center gap-2 font-semibold">
              <span className="h-2 w-2 rounded-full bg-red-500" />
              <strong className="tabular-nums">{stats.criticalCount}</strong>
              <span style={{ color: "var(--text-muted)" }}>High / Critical</span>
            </span>
            <span className="inline-flex items-center gap-2 font-semibold">
              <span className="h-2 w-2 rounded-full bg-emerald-400" />
              <strong className="tabular-nums">{stats.resolvedToday}</strong>
              <span style={{ color: "var(--text-muted)" }}>Cleared 24h</span>
            </span>
            <span className="hidden items-center gap-2 font-semibold sm:inline-flex">
              <ThumbsUp className="h-4 w-4 text-orange-400" />
              <strong className="tabular-nums">{stats.totalConfirmations}</strong>
              <span style={{ color: "var(--text-muted)" }}>Confirms</span>
            </span>
          </div>
          <WeatherBanner />
        </section>

        {offlineQueueCount > 0 && (
          <div
            role="status"
            className="flex items-center justify-between rounded-2xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs font-medium text-amber-300"
          >
            <span>
              {offlineQueueCount} report{offlineQueueCount > 1 ? "s" : ""} queued offline — will auto-sync when connection returns.
            </span>
          </div>
        )}

        {activeTab === "corridors" && (
          <div className="animate-slide-up space-y-4">
            <div className="flex items-end justify-between">
              <div>
                <h2 className="text-xl font-bold tracking-tight">Corridor Safety</h2>
                <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                  Live 0–100 score combining active hazard density, severity weights, staleness decay, and rain skid risk.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab("live")}
                className="rounded-full border px-4 py-1.5 text-xs font-semibold"
                style={{ borderColor: "var(--border)", color: "var(--text-muted)" }}
              >
                ← Back to Map
              </button>
            </div>
            <CorridorScoresStrip
              onSelectCorridor={(areas) => {
                handleChangeRoute(areas);
                setActiveTab("live");
                pushToast("Filtered live feed & map to selected corridor.", "info");
              }}
            />
          </div>
        )}

        <div className={`grid grid-cols-1 gap-6 lg:grid-cols-12 ${activeTab === "corridors" ? "hidden md:grid" : ""}`}>
          <div className="space-y-3 lg:sticky lg:top-20 lg:col-span-6 lg:self-start">
            <CorridorRadarMap
              hazards={visibleHazards}
              selectedId={selectedHazardId}
              onSelect={(id) => {
                setSelectedHazardId(id);
                setDetailHazardId(id);
              }}
              pickMode={pickOnMap}
              pickedCoords={pickOnMap ? { lat: draft.lat, lng: draft.lng } : null}
              onPickCoords={(coords) => {
                setDraft((d) => ({ ...d, lat: coords.lat, lng: coords.lng, area: coords.area }));
                setPickOnMap(false);
                setReportOpen(true);
                pushToast(`Pinned near ${coords.area} (${coords.lat}, ${coords.lng})`, "info");
              }}
            />

            <RouteAndSosBar
              activeRouteAreas={activeRouteAreas}
              onChangeRoute={handleChangeRoute}
              onToast={pushToast}
            />
          </div>

          {/* Live Hazard Feed Column */}
          <div className="space-y-4 lg:col-span-6">
            {/* Search & Filters */}
            <div className="glass-panel space-y-3 rounded-2xl p-4">
              {(debouncedQ || categoryFilter !== "all" || severityFilter !== "all" || statusFilter !== "active" || activeRouteAreas.length > 0) && (
                <div className="flex items-center justify-between text-[11px]">
                  <span style={{ color: "var(--text-muted)" }}>
                    Showing <strong className="tabular-nums" style={{ color: "var(--text)" }}>{visibleHazards.length}</strong> hazard{visibleHazards.length === 1 ? "" : "s"} matching filters
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchInput("");
                      setCategoryFilter("all");
                      setSeverityFilter("all");
                      setStatusFilter("active");
                      handleChangeRoute([]);
                      setPage(1);
                    }}
                    className="font-semibold text-orange-400 hover:underline"
                  >
                    Clear filters
                  </button>
                </div>
              )}
              <div className="flex flex-col gap-2 sm:flex-row">
                <div className="relative flex-1">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2"
                    style={{ color: "var(--text-subtle)" }}
                  />
                  <input
                    type="search"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="Search landmark, area (Ravet, Wakad, Akurdi)..."
                    className="h-11 w-full rounded-xl border pl-9 pr-3 text-sm"
                    style={{ background: "var(--bg-elevated)", borderColor: "var(--border)", color: "var(--text)" }}
                  />
                </div>
                <select
                  aria-label="Filter by status"
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value as HazardStatus | "all");
                    setPage(1);
                  }}
                  className="h-11 rounded-xl border px-3 text-sm"
                  style={{ background: "var(--bg-elevated)", borderColor: "var(--border)", color: "var(--text)" }}
                >
                  <option value="active">Active Only</option>
                  <option value="resolved">Resolved</option>
                  <option value="expired">Expired</option>
                  {isMod && <option value="removed">Removed</option>}
                  <option value="all">All Statuses</option>
                </select>
                <select
                  aria-label="Filter by severity"
                  value={severityFilter}
                  onChange={(e) => {
                    setSeverityFilter(e.target.value as HazardSeverity | "all");
                    setPage(1);
                  }}
                  className="h-11 rounded-xl border px-3 text-sm"
                  style={{ background: "var(--bg-elevated)", borderColor: "var(--border)", color: "var(--text)" }}
                >
                  <option value="all">All Severities</option>
                  {HAZARD_SEVERITIES.map((s) => (
                    <option key={s} value={s}>
                      {SEVERITY_META[s].label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setCategoryFilter("all");
                    setPage(1);
                  }}
                  className={`h-9 shrink-0 rounded-lg px-3 text-xs font-semibold transition ${
                    categoryFilter === "all" ? "bg-orange-500 text-white" : "border"
                  }`}
                  style={
                    categoryFilter === "all"
                      ? undefined
                      : { background: "var(--bg-elevated)", borderColor: "var(--border)", color: "var(--text-muted)" }
                  }
                >
                  All
                </button>
                {HAZARD_CATEGORIES.map((cat) => {
                  const active = categoryFilter === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => {
                        setCategoryFilter(cat);
                        setPage(1);
                      }}
                      className={`inline-flex h-9 shrink-0 items-center gap-2 rounded-lg px-3 text-xs font-semibold transition ${
                        active ? "bg-orange-500 text-white" : "border"
                      }`}
                      style={
                        active
                          ? undefined
                          : { background: "var(--bg-elevated)", borderColor: "var(--border)", color: "var(--text-muted)" }
                      }
                    >
                      <CategoryIcon category={cat} className="h-4 w-4" />
                      {CATEGORY_META[cat].short}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Feed List */}
            {loading ? (
              <div className="space-y-3" aria-label="Loading hazards">
                {[1, 2, 3].map((n) => (
                  <div
                    key={n}
                    className="h-32 animate-pulse rounded-2xl border p-4"
                    style={{ background: "var(--bg-card)", borderColor: "var(--border)" }}
                  />
                ))}
              </div>
            ) : loadError ? (
              <div
                className="rounded-2xl border p-8 text-center"
                style={{ background: "var(--bg-card)", borderColor: "var(--border)" }}
              >
                <AlertTriangle className="mx-auto mb-2 h-8 w-8 text-red-400" />
                <p className="font-semibold">Couldn&apos;t load live hazards</p>
                <p className="mt-1 text-sm" style={{ color: "var(--text-muted)" }}>
                  {loadError}
                </p>
                <button
                  type="button"
                  onClick={() => fetchHazards()}
                  className="mt-4 inline-flex h-11 items-center gap-2 rounded-xl bg-orange-500 px-5 text-sm font-semibold text-white hover:bg-orange-600"
                >
                  <RefreshCw className="h-4 w-4" /> Retry
                </button>
              </div>
            ) : visibleHazards.length === 0 ? (
              <div
                className="rounded-2xl border p-10 text-center"
                style={{ background: "var(--bg-card)", borderColor: "var(--border)" }}
              >
                <CheckCircle2 className="mx-auto mb-2 h-8 w-8 text-emerald-400" />
                <p className="text-base font-semibold">Roads look clear for this filter</p>
                <p className="mt-1 text-sm" style={{ color: "var(--text-muted)" }}>
                  Spotted a pothole, spill, or waterlogging? Warn riders behind you.
                </p>
                <div className="mt-6 flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    onClick={openReportModal}
                    className="inline-flex h-11 items-center gap-2 rounded-xl bg-orange-500 px-5 text-sm font-semibold text-white hover:bg-orange-600"
                  >
                    <Plus className="h-4 w-4" /> Report Hazard
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchInput("");
                      setCategoryFilter("all");
                      setSeverityFilter("all");
                      setStatusFilter("active");
                    }}
                    className="inline-flex h-11 items-center rounded-xl border px-4 text-sm font-semibold"
                    style={{ borderColor: "var(--border)", color: "var(--text-muted)" }}
                  >
                    Reset Filters
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {visibleHazards.map((h) => {
                  const cat = CATEGORY_META[h.category];
                  const sev = SEVERITY_META[h.severity];
                  const isSelected = selectedHazardId === h.id;
                  const isOwner = user?.id === h.reporterId;

                  return (
                    <article
                      key={h.id}
                      onMouseEnter={() => setSelectedHazardId(h.id)}
                      onClick={() => {
                        setSelectedHazardId(h.id);
                        setDetailHazardId(h.id);
                      }}
                      className="glass-panel animate-slide-up cursor-pointer rounded-2xl p-4 transition duration-150 hover:-translate-y-0.5"
                      style={{
                        borderColor: isSelected ? "var(--accent)" : "var(--border)",
                        borderLeftWidth: "3px",
                        borderLeftColor: h.status === "active" ? sev.color : "var(--border-strong)",
                        boxShadow: isSelected ? "0 0 0 1px var(--accent), var(--shadow-card)" : undefined,
                      }}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className="inline-flex items-center gap-1 rounded-lg px-3 py-1 text-xs font-semibold"
                            style={{ background: cat.bg, color: cat.color }}
                          >
                            <CategoryIcon category={h.category} className="h-4 w-4" />
                            {cat.label}
                          </span>
                          <span
                            className="rounded-lg px-2 py-1 text-[11px] font-bold uppercase tracking-wide"
                            style={{ background: sev.ring, color: sev.color }}
                          >
                            {sev.label}
                          </span>
                          {h.status !== "active" && (
                            <span
                              className="rounded-lg border px-2 py-0.5 text-[11px] font-semibold uppercase"
                              style={{ borderColor: "var(--border-strong)", color: "var(--text-muted)" }}
                            >
                              {h.status}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 text-[11px]" style={{ color: "var(--text-muted)" }}>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-4 w-4" />
                            {h.status === "active" ? formatTtl(h.expiresAt) : formatRelative(h.updatedAt)}
                          </span>
                        </div>
                      </div>

                      <h2 className="mt-3 text-base font-semibold leading-snug">{h.title}</h2>
                      {h.description && (
                        <p className="mt-1 text-sm leading-relaxed" style={{ color: "var(--text-muted)" }}>
                          {h.description}
                        </p>
                      )}

                      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs" style={{ color: "var(--text-subtle)" }}>
                        <span className="inline-flex items-center gap-1 font-medium" style={{ color: "var(--text-muted)" }}>
                          <MapPin className="h-4 w-4 text-orange-400" />
                          {h.area}
                          {h.landmark ? ` • ${h.landmark}` : ""}
                        </span>
                        <span>Reported {formatRelative(h.createdAt)} by {h.reporterName}</span>
                      </div>

                      {/* Actions Row */}
                      <div
                        className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t pt-3"
                        style={{ borderColor: "var(--border)" }}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={h.status !== "active" || busyHazardId === h.id}
                            onClick={() => handleVote(h, "confirm")}
                            className={`inline-flex h-10 items-center gap-2 rounded-xl border px-3 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-45 ${
                              h.myVote === "confirm" ? "border-orange-500 bg-orange-500/15 text-orange-400" : ""
                            }`}
                            style={
                              h.myVote === "confirm"
                                ? undefined
                                : { background: "var(--bg-elevated)", borderColor: "var(--border)" }
                            }
                          >
                            {busyHazardId === h.id ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <ThumbsUp className="h-4 w-4" />
                            )}
                            Still here ({h.confirmCount})
                          </button>

                          <button
                            type="button"
                            disabled={h.status !== "active" || busyHazardId === h.id}
                            onClick={() => handleVote(h, "clear")}
                            className={`inline-flex h-10 items-center gap-2 rounded-xl border px-3 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-45 ${
                              h.myVote === "clear" ? "border-emerald-500 bg-emerald-500/15 text-emerald-400" : ""
                            }`}
                            style={
                              h.myVote === "clear"
                                ? undefined
                                : { background: "var(--bg-elevated)", borderColor: "var(--border)" }
                            }
                          >
                            {busyHazardId === h.id ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <CheckCircle2 className="h-4 w-4" />
                            )}
                            Cleared ({h.clearCount})
                          </button>
                        </div>

                        {(isOwner || isMod) && (
                          <div className="flex items-center gap-2">
                            {h.status === "active" ? (
                              <button
                                type="button"
                                disabled={busyHazardId === h.id}
                                onClick={() => handleStatusChange(h, "resolved")}
                                className="inline-flex h-10 items-center gap-1 rounded-xl border px-3 text-xs font-semibold text-emerald-400 hover:bg-emerald-500/10 disabled:cursor-not-allowed disabled:opacity-45"
                                style={{ borderColor: "var(--border)" }}
                              >
                                {busyHazardId === h.id ? (
                                  <Loader2 className="h-4 w-4 animate-spin" />
                                ) : (
                                  <CheckCircle2 className="h-4 w-4" />
                                )}
                                Resolve
                              </button>
                            ) : isMod ? (
                              <button
                                type="button"
                                disabled={busyHazardId === h.id}
                                onClick={() => handleStatusChange(h, "active")}
                                className="inline-flex h-10 items-center gap-1 rounded-xl border px-3 text-xs font-semibold text-orange-400 hover:bg-orange-500/10 disabled:cursor-not-allowed disabled:opacity-45"
                                style={{ borderColor: "var(--border)" }}
                              >
                                {busyHazardId === h.id && <Loader2 className="h-4 w-4 animate-spin" />}
                                Restore
                              </button>
                            ) : null}

                            {isMod && h.status !== "removed" && (
                              <button
                                type="button"
                                disabled={busyHazardId === h.id}
                                onClick={() => handleStatusChange(h, "removed")}
                                aria-label="Remove report"
                                className="inline-flex h-10 w-10 items-center justify-center rounded-xl border text-red-400 hover:bg-red-500/10 disabled:cursor-not-allowed disabled:opacity-45"
                                style={{ borderColor: "var(--border)" }}
                              >
                                {busyHazardId === h.id ? (
                                  <Loader2 className="h-4 w-4 animate-spin" />
                                ) : (
                                  <Trash2 className="h-4 w-4" />
                                )}
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </article>
                  );
                })}

                {/* Pagination */}
                {totalPages > 1 && (
                  <div className="flex items-center justify-between pt-2 text-xs">
                    <button
                      type="button"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      className="h-10 rounded-xl border px-4 font-semibold disabled:opacity-40"
                      style={{ background: "var(--bg-card)", borderColor: "var(--border)" }}
                    >
                      Previous
                    </button>
                    <span style={{ color: "var(--text-muted)" }}>
                      Page {page} of {totalPages}
                    </span>
                    <button
                      type="button"
                      disabled={page >= totalPages}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      className="h-10 rounded-xl border px-4 font-semibold disabled:opacity-40"
                      style={{ background: "var(--bg-card)", borderColor: "var(--border)" }}
                    >
                      Next
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </main>

      {/* Report Hazard Modal */}
      {reportOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="report-modal-title"
          onClick={() => setReportOpen(false)}
        >
          <div
            className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border shadow-2xl"
            style={{ background: "var(--bg-elevated)", borderColor: "var(--border)" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex shrink-0 items-center justify-between border-b px-6 py-4" style={{ borderColor: "var(--border)" }}>
              <h2 id="report-modal-title" className="text-lg font-bold">
                Report Hazard
              </h2>
              <button
                type="button"
                onClick={() => setReportOpen(false)}
                aria-label="Close report dialog"
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl border"
                style={{ borderColor: "var(--border)" }}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form id="report-hazard-form" onSubmit={handleSubmitReport} className="flex min-h-0 flex-1 flex-col">
              <div className="flex-1 space-y-4 overflow-y-auto px-6 py-4">
              <div>
                <label className="mb-1 block text-xs font-semibold">Short Warning Title *</label>
                <input
                  required
                  minLength={5}
                  maxLength={100}
                  value={draft.title}
                  onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                  placeholder="e.g., Slippery oil patch near Wakad bridge turn"
                  className="h-11 w-full rounded-xl border px-3 text-sm"
                  style={{ background: "var(--bg-card)", borderColor: reportErrors.title ? "var(--danger)" : "var(--border)" }}
                />
                {reportErrors.title && <p className="mt-1 text-xs text-red-400">{reportErrors.title}</p>}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold">Hazard Type</label>
                  <select
                    value={draft.category}
                    onChange={(e) => setDraft({ ...draft, category: e.target.value as HazardCategory })}
                    className="h-11 w-full rounded-xl border px-3 text-sm"
                    style={{ background: "var(--bg-card)", borderColor: "var(--border)" }}
                  >
                    {HAZARD_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {CATEGORY_META[c].label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold">Risk Severity</label>
                  <select
                    value={draft.severity}
                    onChange={(e) => setDraft({ ...draft, severity: e.target.value as HazardSeverity })}
                    className="h-11 w-full rounded-xl border px-3 text-sm"
                    style={{ background: "var(--bg-card)", borderColor: "var(--border)" }}
                  >
                    {HAZARD_SEVERITIES.map((s) => (
                      <option key={s} value={s}>
                        {SEVERITY_META[s].label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold">Area *</label>
                  <select
                    value={draft.area}
                    onChange={(e) => {
                      const areaName = e.target.value;
                      const lm = CORRIDOR_LANDMARKS.find((l) => l.name.includes(areaName));
                      setDraft((d) => ({
                        ...d,
                        area: areaName,
                        lat: lm ? lm.lat : d.lat,
                        lng: lm ? lm.lng : d.lng,
                      }));
                    }}
                    className="h-11 w-full rounded-xl border px-3 text-sm"
                    style={{ background: "var(--bg-card)", borderColor: "var(--border)" }}
                  >
                    {["Ravet", "Nigdi", "Akurdi", "Chinchwad", "Pimpri", "Wakad", "Hinjewadi", "Nashik Phata", "Baner", "Bhosari", "Aundh", "Dapodi"].map((a) => (
                      <option key={a} value={a}>
                        {a}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold">Exact Pin</label>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={gpsLoading}
                      onClick={handleDetectGps}
                      className="inline-flex h-11 shrink-0 items-center justify-center gap-1 rounded-xl border px-3 text-xs font-semibold text-emerald-400 disabled:opacity-50"
                      style={{ background: "var(--bg-card)", borderColor: "var(--border)" }}
                      title="Detect current GPS location"
                    >
                      <LocateFixed className="h-4 w-4" />
                      {gpsLoading ? "..." : t.useGps}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setReportOpen(false);
                        setPickOnMap(true);
                        pushToast("Tap anywhere on the radar map to move the pin.", "info");
                      }}
                      className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl border px-2 text-xs font-semibold text-orange-400"
                      style={{ background: "var(--bg-card)", borderColor: "var(--border)" }}
                    >
                      <MapPin className="h-4 w-4" />
                      {t.pickOnMap}
                    </button>
                  </div>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold">Landmark</label>
                <input
                  maxLength={120}
                  value={draft.landmark}
                  onChange={(e) => setDraft({ ...draft, landmark: e.target.value })}
                  placeholder="e.g., Opp. petrol pump / under metro pillar 42"
                  className="h-11 w-full rounded-xl border px-3 text-sm"
                  style={{ background: "var(--bg-card)", borderColor: "var(--border)" }}
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold">Rider Guidance (optional)</label>
                <textarea
                  rows={2}
                  maxLength={400}
                  value={draft.description}
                  onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                  placeholder="Which lane is safer? Any diversion?"
                  className="w-full rounded-xl border p-3 text-sm"
                  style={{ background: "var(--bg-card)", borderColor: "var(--border)" }}
                />
              </div>

              {duplicateConflict && (
                <div
                  role="alert"
                  className="space-y-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs"
                >
                  <p className="font-semibold text-amber-300">
                    Similar hazard active ~{duplicateConflict.distanceMeters}m away
                  </p>
                  <p style={{ color: "var(--text-muted)" }}>
                    <strong>{duplicateConflict.hazard.title}</strong> ({duplicateConflict.hazard.area})
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        const target = duplicateConflict.hazard;
                        setDuplicateConflict(null);
                        setReportOpen(false);
                        setSelectedHazardId(target.id);
                        await handleVote(target, "confirm");
                      }}
                      className="inline-flex h-9 items-center gap-2 rounded-lg bg-emerald-600 px-3 font-semibold text-white hover:bg-emerald-700"
                    >
                      <ThumbsUp className="h-4 w-4" />
                      Confirm Existing
                    </button>
                    <button
                      type="button"
                      disabled={reportSubmitting}
                      onClick={() => submitReport(true)}
                      className="inline-flex h-9 items-center rounded-lg border px-3 font-semibold hover:bg-white/10 disabled:opacity-50"
                      style={{ borderColor: "var(--border-strong)" }}
                    >
                      Post Anyway
                    </button>
                  </div>
                </div>
              )}

              </div>
              <div className="flex shrink-0 items-center justify-between gap-3 border-t px-6 py-4" style={{ borderColor: "var(--border)" }}>
                <span className="text-[11px]" style={{ color: "var(--text-subtle)" }}>
                  Draft autosaved locally
                </span>
                <button
                  type="submit"
                  disabled={reportSubmitting}
                  className="inline-flex h-11 items-center gap-2 rounded-xl bg-orange-500 px-5 text-sm font-semibold text-white hover:bg-orange-600 disabled:opacity-50"
                >
                  {reportSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
                  {reportSubmitting ? "Broadcasting..." : "Broadcast Alert"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Auth & Connected Devices Modal */}
      {authOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="auth-modal-title"
          onClick={() => setAuthOpen(false)}
        >
          <div
            className="flex max-h-[90vh] w-full max-w-md flex-col overflow-hidden rounded-2xl border shadow-2xl"
            style={{ background: "var(--bg-elevated)", borderColor: "var(--border)" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex shrink-0 items-center justify-between border-b px-6 py-4" style={{ borderColor: "var(--border)" }}>
              <h2 id="auth-modal-title" className="text-lg font-bold">
                {user ? "Account & Active Devices" : authTab === "signup" ? "Create Rider Account" : "Sign In to RoadAlert"}
              </h2>
              <button
                type="button"
                onClick={() => setAuthOpen(false)}
                aria-label="Close account dialog"
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl border"
                style={{ borderColor: "var(--border)" }}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-6 py-4">

            {user ? (
              <div className="divide-y" style={{ borderColor: "var(--border)" }}>
                <div className="pb-4 text-sm">
                  <p className="font-semibold">{user.displayName}</p>
                  <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                    {user.email} • Role: <strong className="uppercase">{user.role}</strong>
                  </p>
                </div>

                <div className="space-y-2 py-4">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className="inline-flex items-center gap-2">
                      <Smartphone className="h-4 w-4 text-orange-400" />
                      Active Sessions ({sessions.length})
                    </span>
                    {sessions.length > 1 && (
                      <button
                        type="button"
                        disabled={revokingSessionId !== null}
                        onClick={() => handleRevokeSession("all")}
                        className="inline-flex items-center gap-1 text-red-400 hover:underline disabled:opacity-50"
                      >
                        {revokingSessionId === "all" && <Loader2 className="h-4 w-4 animate-spin" />}
                        {revokingSessionId === "all" ? "Logging out..." : "Log out others"}
                      </button>
                    )}
                  </div>
                  <div className="max-h-48 divide-y overflow-y-auto" style={{ borderColor: "var(--border)" }}>
                    {sessions.map((s) => (
                      <div
                        key={s.id}
                        className="flex items-center justify-between py-3 text-xs"
                      >
                        <div>
                          <p className="font-medium">
                            {s.deviceLabel}{" "}
                            {s.isCurrent && <span className="text-emerald-400">(this device)</span>}
                          </p>
                          <p style={{ color: "var(--text-subtle)" }}>
                            IP {s.ipPrefix} • seen {formatRelative(s.lastSeenAt)}
                          </p>
                        </div>
                        {!s.isCurrent && (
                          <button
                            type="button"
                            disabled={revokingSessionId !== null}
                            onClick={() => handleRevokeSession(s.id)}
                            className="inline-flex items-center gap-1 text-red-400 hover:underline disabled:opacity-50"
                          >
                            {revokingSessionId === s.id && <Loader2 className="h-4 w-4 animate-spin" />}
                            {revokingSessionId === s.id ? "Revoking..." : "Revoke"}
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={signingOut}
                  onClick={handleLogout}
                  className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 text-sm font-semibold text-red-400 hover:bg-red-500/20 disabled:opacity-50"
                >
                  {signingOut ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogOut className="h-4 w-4" />}
                  {signingOut ? "Signing out..." : "Sign Out"}
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                {cloudUser && (
                  <div className="flex items-center justify-between rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3 text-xs">
                    <div>
                      <p className="font-semibold text-emerald-300">Google Cloud Sync Active</p>
                      <p style={{ color: "var(--text-muted)" }}>{cloudUser.displayName} ({cloudUser.email})</p>
                    </div>
                    <button
                      type="button"
                      disabled={signingOut}
                      onClick={handleLogout}
                      className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 px-3 py-1 font-semibold text-red-400 hover:bg-red-500/10 disabled:opacity-50"
                    >
                      {signingOut && <Loader2 className="h-4 w-4 animate-spin" />}
                      {signingOut ? "Signing out..." : "Sign out"}
                    </button>
                  </div>
                )}

                {isFirebaseConfigured() && !cloudUser && (
                  <div className="space-y-2">
                    <button
                      type="button"
                      disabled={authLoading}
                      onClick={handleGoogleSignIn}
                      className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl border bg-white text-sm font-semibold text-slate-900 shadow-sm transition hover:bg-slate-100 disabled:opacity-50"
                    >
                      <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M21.8 12.2c0-.7-.1-1.4-.2-2H12v3.9h5.5c-.2 1.2-.9 2.3-2 3v2.5h3.2c1.9-1.7 3.1-4.3 3.1-7.4z"/><path d="M12 22c2.8 0 5.1-.9 6.8-2.4l-3.2-2.5c-.9.6-2.1 1-3.6 1-2.8 0-5.1-1.9-5.9-4.4H2.7v2.6C4.4 19.7 7.9 22 12 22z"/><path d="M6.1 13.7c-.2-.6-.3-1.1-.3-1.7s.1-1.1.3-1.7V7.7H2.7C2 9 1.6 10.5 1.6 12s.4 3 1.1 4.3l3.4-2.6z"/><path d="M12 5.9c1.5 0 2.9.5 4 1.5l3-3C17.1 2.7 14.8 2 12 2 7.9 2 4.4 4.3 2.7 7.7l3.4 2.6c.8-2.5 3.1-4.4 5.9-4.4z"/></svg>
                      Continue with Google (Cloud Sync)
                    </button>
                    {popupFallbackUrl && (
                      <a
                        href={popupFallbackUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block text-center text-xs font-semibold text-orange-400 hover:underline"
                      >
                        Open in Browser to Sign In
                      </a>
                    )}
                    <div className="flex items-center gap-2 text-[10px] uppercase tracking-wider" style={{ color: "var(--text-subtle)" }}>
                      <span className="h-px flex-1" style={{ background: "var(--border)" }} />
                      <span>or local rider account</span>
                      <span className="h-px flex-1" style={{ background: "var(--border)" }} />
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-1 rounded-xl border p-1" style={{ background: "var(--bg-card)", borderColor: "var(--border)" }}>
                  <button
                    type="button"
                    onClick={() => { setAuthTab("login"); setAuthError(""); }}
                    className={`h-9 rounded-lg text-xs font-semibold ${authTab === "login" ? "bg-orange-500 text-white" : ""}`}
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => { setAuthTab("signup"); setAuthError(""); }}
                    className={`h-9 rounded-lg text-xs font-semibold ${authTab === "signup" ? "bg-orange-500 text-white" : ""}`}
                  >
                    Create Account
                  </button>
                </div>

                <form id="auth-form" onSubmit={handleAuthSubmit} className="space-y-3">
                  {authTab === "signup" && (
                    <div>
                      <label className="mb-1 block text-xs font-semibold">Display Name</label>
                      <input
                        required
                        minLength={2}
                        value={authName}
                        onChange={(e) => setAuthName(e.target.value)}
                        placeholder="e.g., Omkar P."
                        className="h-11 w-full rounded-xl border px-3 text-sm"
                        style={{ background: "var(--bg-card)", borderColor: "var(--border)" }}
                      />
                    </div>
                  )}
                  <div>
                    <label className="mb-1 block text-xs font-semibold">Email</label>
                    <input
                      required
                      type="email"
                      value={authEmail}
                      onChange={(e) => setAuthEmail(e.target.value)}
                      placeholder="rider@roadalert.local"
                      className="h-11 w-full rounded-xl border px-3 text-sm"
                      style={{ background: "var(--bg-card)", borderColor: "var(--border)" }}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold">Password</label>
                    <input
                      required
                      type="password"
                      minLength={authTab === "signup" ? 8 : 1}
                      value={authPassword}
                      onChange={(e) => setAuthPassword(e.target.value)}
                      placeholder="••••••••"
                      className="h-11 w-full rounded-xl border px-3 text-sm"
                      style={{ background: "var(--bg-card)", borderColor: "var(--border)" }}
                    />
                  </div>
                  {authError && (
                    <p role="alert" className="rounded-lg bg-red-500/10 px-3 py-2 text-xs text-red-400">
                      {authError}
                    </p>
                  )}
                </form>

                {authTab === "login" && (
                  <div className="border-t pt-4 text-[11px]" style={{ borderColor: "var(--border)", color: "var(--text-muted)" }}>
                    <div className="mb-2 flex items-center gap-2 font-semibold" style={{ color: "var(--text)" }}>
                      <KeyRound className="h-4 w-4 text-amber-400" />
                      Local demo accounts (dev only)
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => { setAuthEmail("rider@roadalert.local"); setAuthPassword("RiderPass!2026"); }}
                        className="rounded-md border px-2 py-1 hover:border-orange-400"
                        style={{ borderColor: "var(--border-strong)" }}
                      >
                        Fill Rider
                      </button>
                      <button
                        type="button"
                        onClick={() => { setAuthEmail("mod@roadalert.local"); setAuthPassword("ModPass!2026"); }}
                        className="rounded-md border px-2 py-1 hover:border-orange-400"
                        style={{ borderColor: "var(--border-strong)" }}
                      >
                        Fill Moderator
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
            </div>

            {!user && (
              <div className="shrink-0 border-t px-6 py-4" style={{ borderColor: "var(--border)" }}>
                <button
                  type="submit"
                  form="auth-form"
                  disabled={authLoading}
                  className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-orange-500 text-sm font-semibold text-white hover:bg-orange-600 disabled:opacity-50"
                >
                  {authLoading && <Loader2 className="h-4 w-4 animate-spin" />}
                  {authLoading ? "Please wait..." : authTab === "signup" ? "Create Account" : "Sign In"}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Moderator Audit Log Modal */}
      {auditOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="audit-modal-title"
          onClick={() => setAuditOpen(false)}
        >
          <div
            className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-2xl border p-6 shadow-2xl"
            style={{ background: "var(--bg-elevated)", borderColor: "var(--border)" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Shield className="h-5 w-5 text-orange-400" />
                <h2 id="audit-modal-title" className="text-lg font-bold">
                  Audit Log
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setAuditOpen(false)}
                aria-label="Close audit dialog"
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl border"
                style={{ borderColor: "var(--border)" }}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {auditLoading ? (
              <p className="py-8 text-center text-sm" style={{ color: "var(--text-muted)" }}>
                Loading audit trail...
              </p>
            ) : (
              <div className="divide-y" style={{ borderColor: "var(--border)" }}>
                {auditLogs.map((l) => (
                  <div
                    key={l.id}
                    className="py-3 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-orange-400">{l.action}</span>
                      <span style={{ color: "var(--text-subtle)" }}>{formatRelative(l.createdAt)}</span>
                    </div>
                    <p className="mt-1" style={{ color: "var(--text-muted)" }}>
                      <strong>{l.actorName}</strong> ({l.actorRole}) → {l.targetType}:{l.targetId} • IP {l.ipPrefix}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Ctrl+K Command Palette */}
      {cmdOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/65 px-4 pt-20 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Command palette"
          onClick={() => setCmdOpen(false)}
        >
          <div
            className="w-full max-w-md overflow-hidden rounded-2xl border shadow-2xl"
            style={{ background: "var(--bg-elevated)", borderColor: "var(--border)" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 border-b px-4" style={{ borderColor: "var(--border)" }}>
              <Search className="h-4 w-4" style={{ color: "var(--text-subtle)" }} />
              <input
                autoFocus
                value={cmdQuery}
                onChange={(e) => setCmdQuery(e.target.value)}
                placeholder="Type a command..."
                className="h-12 w-full bg-transparent text-sm outline-none"
              />
            </div>
            <div className="max-h-72 overflow-y-auto p-2">
              {commandActions.map((act) => (
                <button
                  key={act.label}
                  type="button"
                  onClick={() => {
                    setCmdOpen(false);
                    setCmdQuery("");
                    act.action();
                  }}
                  className="flex h-11 w-full items-center justify-between rounded-xl px-3 text-left text-sm transition hover:bg-orange-500/10"
                >
                  <span className="font-medium">{act.label}</span>
                  <span className="text-[11px]" style={{ color: "var(--text-subtle)" }}>
                    {act.hint}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      <AnalyticsModal open={analyticsOpen} onClose={() => setAnalyticsOpen(false)} />
      <WebhooksModal open={webhooksOpen} onClose={() => setWebhooksOpen(false)} onToast={pushToast} />
      <OpsConsoleModal open={opsOpen} onClose={() => setOpsOpen(false)} />
      <HazardDetailModal
        hazard={hazards.find((h) => h.id === detailHazardId) ?? null}
        canUploadPhoto={Boolean(
          user &&
            (isMod ||
              hazards.find((h) => h.id === detailHazardId)?.reporterId === user.id),
        )}
        onClose={() => setDetailHazardId(null)}
        onVote={async (hazard, vote) => {
          await handleVote(hazard as HazardItem, vote);
        }}
        onToast={pushToast}
      />

      {/* Toast Container */}
      <div
        className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-[calc(100%-2rem)] max-w-sm flex-col gap-2"
        aria-live="polite"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`animate-slide-up pointer-events-auto flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs font-medium shadow-xl ${
              t.kind === "error"
                ? "border-red-500/40 bg-red-950/90 text-red-100"
                : t.kind === "success"
                  ? "border-emerald-500/40 bg-emerald-950/90 text-emerald-100"
                  : "border-slate-700 bg-slate-900/95 text-slate-100"
            }`}
          >
            <span>{t.text}</span>
            {t.undoAction && (
              <button
                type="button"
                onClick={async () => {
                  await t.undoAction?.();
                  setToasts((prev) => prev.filter((item) => item.id !== t.id));
                }}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-white/15 px-3 py-1 font-semibold hover:bg-white/25"
              >
                <Undo2 className="h-4 w-4" /> Undo
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
