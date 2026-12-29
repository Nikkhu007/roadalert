import { beforeEach, describe, expect, it } from "vitest";
import { closeDb, getDb } from "@/db";
import { resetRateLimitsForTest } from "@/lib/rate-limit";
import { hashPassword } from "@/lib/security";
import { POST as signupPost } from "@/app/api/v1/auth/signup/route";
import { POST as loginPost } from "@/app/api/v1/auth/login/route";
import { GET as auditGet } from "@/app/api/v1/audit/route";
import { POST as hazardPost } from "@/app/api/v1/hazards/route";
import { PATCH as hazardPatch } from "@/app/api/v1/hazards/[id]/route";
import { POST as votePost } from "@/app/api/v1/hazards/[id]/vote/route";
import { GET as exportGet } from "@/app/api/v1/hazards/export/route";

function extractCookie(res: Response): string {
  const raw = res.headers.get("set-cookie") ?? "";
  return raw.split(";")[0];
}

function jsonReq(url: string, method: string, body: unknown, headers: Record<string, string> = {}) {
  return new Request(url, {
    method,
    headers: {
      "Content-Type": "application/json",
      host: "localhost:3000",
      origin: "http://localhost:3000",
      ...headers,
    },
    body: JSON.stringify(body),
  });
}

describe("API route integration tests", () => {
  beforeEach(() => {
    closeDb();
    resetRateLimitsForTest();
    process.env.DATABASE_PATH = ":memory:";
    getDb(":memory:");
  });

  it("handles signup, sets HttpOnly SameSite cookie, and gives generic login errors", async () => {
    const signupRes = await signupPost(
      jsonReq("http://localhost:3000/api/v1/auth/signup", "POST", {
        email: "rider1@pccoer.edu.in",
        password: "SafePassword123",
        displayName: "Rider One",
      }),
    );
    expect(signupRes.status).toBe(201);
    const setCookie = signupRes.headers.get("set-cookie") ?? "";
    expect(setCookie.toLowerCase()).toContain("httponly");
    expect(setCookie.toLowerCase()).toContain("samesite=lax");

    const missingEmailRes = await loginPost(
      jsonReq("http://localhost:3000/api/v1/auth/login", "POST", {
        email: "nobody@pccoer.edu.in",
        password: "SafePassword123",
      }),
    );
    const wrongPassRes = await loginPost(
      jsonReq("http://localhost:3000/api/v1/auth/login", "POST", {
        email: "rider1@pccoer.edu.in",
        password: "WrongPassword999",
      }),
    );
    expect(missingEmailRes.status).toBe(401);
    expect(wrongPassRes.status).toBe(401);
    expect(await missingEmailRes.json()).toEqual(await wrongPassRes.json());
  });

  it("enforces auth, CSRF, idempotency replay, RBAC, and CSV formula neutralization", async () => {
    // Seed a moderator user
    const db = getDb(":memory:");
    db.prepare(
      "INSERT INTO users (id, email, password_hash, display_name, role) VALUES (?, ?, ?, ?, 'moderator')",
    ).run("mod-1", "mod@test.local", hashPassword("ModPass!2026"), "Mod User");

    // 1. Unauthenticated hazard creation -> 401
    const unauthRes = await hazardPost(
      jsonReq("http://localhost:3000/api/v1/hazards", "POST", {
        title: "Pothole test",
        category: "pothole",
        severity: "high",
        lat: 18.6517,
        lng: 73.7616,
        area: "Ravet",
      }),
    );
    expect(unauthRes.status).toBe(401);

    // 2. Cross-origin CSRF attempt -> 403
    const csrfRes = await hazardPost(
      jsonReq(
        "http://localhost:3000/api/v1/hazards",
        "POST",
        { title: "CSRF attempt" },
        { origin: "https://attacker.example" },
      ),
    );
    expect(csrfRes.status).toBe(403);

    // Sign up 3 riders + login moderator
    const r1 = await signupPost(
      jsonReq("http://localhost:3000/api/v1/auth/signup", "POST", {
        email: "r1@test.local",
        password: "SafePassword123",
        displayName: "Rider 1",
      }),
    );
    const r2 = await signupPost(
      jsonReq("http://localhost:3000/api/v1/auth/signup", "POST", {
        email: "r2@test.local",
        password: "SafePassword123",
        displayName: "Rider 2",
      }),
    );
    const r3 = await signupPost(
      jsonReq("http://localhost:3000/api/v1/auth/signup", "POST", {
        email: "r3@test.local",
        password: "SafePassword123",
        displayName: "Rider 3",
      }),
    );
    const modRes = await loginPost(
      jsonReq("http://localhost:3000/api/v1/auth/login", "POST", {
        email: "mod@test.local",
        password: "ModPass!2026",
      }),
    );

    const c1 = extractCookie(r1);
    const c2 = extractCookie(r2);
    const c3 = extractCookie(r3);
    const cMod = extractCookie(modRes);

    // 3. Idempotent hazard creation
    const idemKey = "idem-test-key-001";
    const hBody = {
      title: "=SUM(A1) slippery patch near Akurdi",
      description: "Testing formula neutralization",
      category: "oil_spill",
      severity: "critical",
      lat: 18.6476,
      lng: 73.7858,
      area: "Akurdi",
    };
    const create1 = await hazardPost(
      jsonReq("http://localhost:3000/api/v1/hazards", "POST", hBody, {
        cookie: c1,
        "idempotency-key": idemKey,
      }),
    );
    const create2 = await hazardPost(
      jsonReq("http://localhost:3000/api/v1/hazards", "POST", hBody, {
        cookie: c1,
        "idempotency-key": idemKey,
      }),
    );
    expect(create1.status).toBe(201);
    expect(create2.status).toBe(201);
    expect(create2.headers.get("x-idempotent-replay")).toBe("true");
    const createdJson = (await create1.json()) as { hazard: { id: string } };
    const hazardId = createdJson.hazard.id;

    // 4. RBAC: rider denied audit log & cannot remove hazard
    expect((await auditGet(new Request("http://localhost:3000/api/v1/audit", { headers: { cookie: c1 } }))).status).toBe(403);
    expect((await auditGet(new Request("http://localhost:3000/api/v1/audit", { headers: { cookie: cMod } }))).status).toBe(200);
    expect(
      (
        await hazardPatch(
          jsonReq(`http://localhost:3000/api/v1/hazards/${hazardId}`, "PATCH", { status: "removed" }, { cookie: c2 }),
          { params: Promise.resolve({ id: hazardId }) },
        )
      ).status,
    ).toBe(403);

    // 5. CSV formula-injection neutralization
    const csvRes = await exportGet(new Request("http://localhost:3000/api/v1/hazards/export?format=csv"));
    const csvText = await csvRes.text();
    expect(csvText).toContain('"\'=SUM(A1) slippery patch near Akurdi"');

    // 6. Consensus auto-clear at 3+ 'clear' votes
    await votePost(
      jsonReq(`http://localhost:3000/api/v1/hazards/${hazardId}/vote`, "POST", { vote: "clear" }, { cookie: c1 }),
      { params: Promise.resolve({ id: hazardId }) },
    );
    await votePost(
      jsonReq(`http://localhost:3000/api/v1/hazards/${hazardId}/vote`, "POST", { vote: "clear" }, { cookie: c2 }),
      { params: Promise.resolve({ id: hazardId }) },
    );
    const v3 = await votePost(
      jsonReq(`http://localhost:3000/api/v1/hazards/${hazardId}/vote`, "POST", { vote: "clear" }, { cookie: c3 }),
      { params: Promise.resolve({ id: hazardId }) },
    );
    const v3Json = (await v3.json()) as { autoResolved: boolean; hazard: { status: string } };
    expect(v3Json.autoResolved).toBe(true);
    expect(v3Json.hazard.status).toBe("resolved");
  });
});
