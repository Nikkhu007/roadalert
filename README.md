# RoadAlert — Live Two-Wheeler Hazard Stream

A real-time, crowd-verified road hazard alert platform built for two-wheeler riders across **Pune & PCMC** (centered around PCCOER Ravet, Akurdi, Nigdi, Chinchwad, Wakad, Hinjewadi, Nashik Phata, and Baner).

## Key Features
- **Live SSE Hazard Stream (`/api/v1/hazards/stream`)**: Instant push for new reports, votes, status updates, and automatic TTL expiration sweeps.
- **Interactive Corridor Radar Map**: Live pulsing hazard beacons colored by severity, click-to-inspect, and click-to-pin coordinate picker when reporting.
- **Consensus Auto-Clearing**: Riders tap `Still here` or `Cleared` with optimistic UI & server rollback. When 3+ riders report `Cleared`, the hazard auto-resolves.
- **Production Security Built In**:
  - `scrypt` password hashing with unique random salts + constant-time `timingSafeEqual` verification (dummy hash check on missing email).
  - DB-backed opaque session cookies (`HttpOnly`, `SameSite=Lax`, `Secure` in prod) with SHA-256 token hashing, active device manager, and stricter idle timeout for moderators/admins.
  - CSRF same-origin enforcement on cookie-authenticated mutations.
  - Server-side RBAC (`rider` / `moderator` / `admin`) — deny by default.
  - Zod schema validation on every API route.
  - Sliding-window rate limiting returning `429` with `Retry-After`.
  - `Idempotency-Key` support on `POST /api/v1/hazards`.
  - Parameterized SQLite queries with WAL mode, foreign keys, and versioned SQL migrations (`migrations/001_init.sql`).
  - Append-only `audit_logs` table with redacted IP prefixes and structured JSON logging.
  - Report-only Content Security Policy & hardened security headers in `next.config.ts`.
- **Premium UX**: Responsive (`360px` / `768px` / `1280px+`), flash-free dark/light mode, `Ctrl+K` command palette, debounced URL-synced search & filters, autosaved report draft, undo toasts, skeleton loaders, error boundary, and `prefers-reduced-motion` support.

## Quick Start
```bash
npm install
npm run db:seed
npm run dev
```

Open `http://localhost:3000`.

### Local Demo Accounts (Development Only)
- **Rider:** `rider@roadalert.local` / `RiderPass!2026`
- **Moderator:** `mod@roadalert.local` / `ModPass!2026`
- **Admin:** `admin@roadalert.local` / `AdminPass!2026`

## Tests & Verification
```bash
npm run typecheck
npm test
npm run build
```

## Health Endpoints
- `GET /api/healthz` — Liveness probe
- `GET /api/readyz` — Readiness probe (verifies SQLite connectivity)
