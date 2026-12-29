# RoadAlert — Demo & Architecture Guide

**Live URL:** https://roadalert-pune.cloud.run  
**Repository:** https://github.com/Nikkhu007/roadalert

---

## 1. 30-Second Elevator Pitch
> "Most navigation apps show traffic, not sudden **two-wheeler killers** like waterlogging, diesel spills, unlit barricades, or snapped wires. I built **RoadAlert** — a live, crowd-verified hazard stream for Pune & PCMC riders. When one rider reports a hazard, every rider on that route sees it instantly on a live radar/street map and can even hear hands-free voice alerts in **English, Marathi, or Hindi**. When 3+ riders confirm the road is clear, it resolves itself automatically."

---

## 2. System Architecture

```mermaid
flowchart LR
  Rider["Rider Browser / Android PWA"] -->|"HTTPS + HttpOnly Cookie"| MW["Next.js Middleware (X-Request-Id)"]
  MW --> API["App Router API (/api/v1/*)"]
  API --> Sec["Auth (scrypt) + RBAC + CSRF + Rate Limit + Zod"]
  Sec --> DB[("SQLite (WAL + Migrations)")]
  API -->|"publish()"| Bus["In-Process SSE Event Bus"]
  Bus -->|"GET /api/v1/hazards/stream"| Rider
  API -->|"HMAC-SHA256 + SSRF Guard"| Hooks["External Webhook Subscribers"]
  API --> DLQ[("webhook_deliveries (Dead-Letter)")]
```

---

## 3. 2-Minute Live Demo Script (Faculty / Viva / Judges)
Open **`https://roadalert-pune.cloud.run`** in **two windows side by side**:

1. **Corridor Map (`Radar` ↔ `Streets`)**: Show the live SSE pill, pulsing severity beacons around PCCOER Ravet, Akurdi, Wakad, and Hinjewadi, and switch between Radar and OpenStreetMap Streets.
2. **Real-Time Multi-Tab Sync**: Sign in as `rider@roadalert.local` (`RiderPass!2026`) in Window A → click **Report** → pick location with **GPS** or **Tap on Map** → broadcast. Point to Window B: it appears instantly without refreshing.
3. **Hands-Free Voice & Languages**: Switch `EN → मराठी → हिन्दी` and toggle the speaker icon to demo spoken hazard alerts.
4. **Daily Route Watchlist + SOS**: Tap `PCCOER → Hinjewadi` to filter the map & feed to one commute, and click **SOS** to show `112` / `108` / `103` + `Copy GPS`.
5. **Analytics & Security**:
   - Open **Analytics** (bar chart icon) to show danger zones & **Mean Time To Clear (`MTTC`)**.
   - Sign in as `mod@roadalert.local` (`ModPass!2026`) → open **Audit** (append-only trail) and **Webhooks** (HMAC-SHA256 + SSRF guard + dead-letter log).
   - Press **`Ctrl + K`** for the keyboard command palette.

---

## 4. Security Controls Matrix

| Control | Implementation |
| --- | --- |
| Password hashing | Node `crypto.scrypt` with unique 16-byte salt + `timingSafeEqual` + dummy-hash timing guard |
| Sessions | Opaque random tokens, SHA-256 hashed in DB, `HttpOnly`, `SameSite=Lax`, `Secure` (prod), device manager |
| RBAC | Deny-by-default (`rider` / `moderator` / `admin`) enforced on every mutating route & audit/webhooks APIs |
| CSRF | Same-origin `Origin` check on all cookie-authenticated mutations |
| SQL Injection | Parameterized SQLite queries everywhere (tested with `' OR 1=1 --`) |
| Rate Limiting | Sliding window per IP/user returning `429` + `Retry-After` |
| Idempotency | `Idempotency-Key` header cached in DB; prevents duplicate reports on bad networks |
| Uploads | Real magic-byte check (JPEG/PNG/WebP), 2 MB cap, `X-Content-Type-Options: nosniff` |
| Webhooks / SSRF | HMAC-SHA256 signed (`t=...,v1=...`), blocks loopback/private/link-local IPs & non-HTTP schemes |
| CSV Export | Formula-injection neutralization (`=`, `+`, `-`, `@` prefixed with `'`) |
| Audit & Logging | Append-only `audit_logs` with redacted IP prefixes + structured JSON logs with secret redaction |
| Secret Scanning | `.githooks/pre-commit` runs `scripts/scan-secrets.mjs` before every commit |

---

## 5. Quick Viva Q&A
- **Why SSE instead of WebSockets?** Hazard updates flow server→client, while reports/votes use REST with CSRF, Zod, and `Idempotency-Key`. SSE runs over standard HTTP with automatic reconnect and works seamlessly behind Cloud Run/proxies.
- **How do you prevent stale hazards?** Every report gets a category-based TTL timer swept automatically; 3+ `Cleared` votes auto-resolve it early.
- **How would you scale to 100k concurrent riders?** Move SQLite to **PostgreSQL / Cloud SQL** (or Firestore) and swap the in-process event bus for **Redis Pub/Sub** so SSE broadcasts fan out across every horizontal Cloud Run instance.
