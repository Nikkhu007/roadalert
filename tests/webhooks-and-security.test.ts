import { describe, expect, it } from "vitest";
import { isSafeWebhookUrl, signWebhookPayload, verifyWebhookSignature } from "@/lib/webhooks";

describe("Webhook SSRF & HMAC-SHA256 security", () => {
  it("blocks loopback, private, link-local, and non-HTTP URLs (SSRF guard)", () => {
    expect(isSafeWebhookUrl("http://127.0.0.1:8080/hook")).toBe(false);
    expect(isSafeWebhookUrl("http://localhost:3000/internal")).toBe(false);
    expect(isSafeWebhookUrl("http://169.254.169.254/latest/meta-data")).toBe(false);
    expect(isSafeWebhookUrl("http://10.0.0.5/admin")).toBe(false);
    expect(isSafeWebhookUrl("http://192.168.1.10/hook")).toBe(false);
    expect(isSafeWebhookUrl("file:///etc/passwd")).toBe(false);
    expect(isSafeWebhookUrl("https://alerts.pccoer.edu.in/webhook")).toBe(true);
  });

  it("signs webhook payloads with HMAC-SHA256 and rejects tampered or stale signatures", () => {
    const secret = "whsec_test_secret_123456";
    const body = JSON.stringify({ event: "hazard.created", id: "hz-99" });
    const nowSec = Math.floor(Date.now() / 1000);
    const sig = signWebhookPayload(secret, nowSec, body);

    expect(verifyWebhookSignature(secret, sig, body)).toBe(true);
    expect(verifyWebhookSignature(secret, sig, body + "tampered")).toBe(false);
    expect(verifyWebhookSignature("wrong_secret", sig, body)).toBe(false);

    const oldSig = signWebhookPayload(secret, nowSec - 600, body);
    expect(verifyWebhookSignature(secret, oldSig, body, 300)).toBe(false);
  });
});
