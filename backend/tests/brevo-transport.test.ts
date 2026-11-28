import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  BREVO_ACCOUNT_URL,
  BREVO_SEND_URL,
  BrevoMailTransport,
  parseSender,
  type FetchLike,
} from "../src/mail/brevo-transport.js";
import { createMailTransport } from "../src/mail/index.js";

/**
 * M07-T05 (developer decision Z5) — password-reset mail over Brevo's HTTPS
 * API. Unit tests only: a fake `fetch`, no network, no real provider. The same
 * safeguards as the SMTP transport: bounded concurrency, a send deadline,
 * plain text only, and logs that carry codes but never the API key, the
 * recipient, the subject, the body, or the provider's response text.
 */

const KEY = "xkeysib-test-secret-key-never-logged";
const RECIPIENT = "hiker@example.test";
const RESET_LINK = "https://hidden.example/reset-password?token=secret-token-value";

interface Call {
  url: string;
  init: { method: string; headers: Record<string, string>; body?: string; signal?: AbortSignal };
}

function fakeFetch() {
  const calls: Call[] = [];
  const pending: {
    resolve: (r: { ok: boolean; status: number }) => void;
    reject: (e: unknown) => void;
  }[] = [];
  let mode: "pending" | { status: number } | { error: unknown } = { status: 201 };
  const fetch: FetchLike = (url, init) => {
    calls.push({ url, init });
    if (mode === "pending") {
      return new Promise((resolve, reject) => pending.push({ resolve, reject }));
    }
    if ("error" in mode) return Promise.reject(mode.error);
    const status = mode.status;
    return Promise.resolve({ ok: status >= 200 && status < 300, status });
  };
  return {
    fetch,
    calls,
    pending,
    respond(status: number) {
      mode = { status };
    },
    fail(error: unknown) {
      mode = { error };
    },
    hold() {
      mode = "pending";
    },
  };
}

const message = { to: RECIPIENT, subject: "Reset your password", text: `Open ${RESET_LINK}` };

describe("BrevoMailTransport", () => {
  let logged: string[];
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    logged = [];
    for (const level of ["warn", "error", "log", "info"] as const) {
      vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
        logged.push(args.map(String).join(" "));
      });
    }
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  function expectNothingSensitiveLogged() {
    const all = logged.join("\n");
    for (const secret of [
      KEY,
      RECIPIENT,
      RESET_LINK,
      "secret-token-value",
      "Reset your password",
    ]) {
      expect(all).not.toContain(secret);
    }
  }

  it("sends one plain-text message to the fixed HTTPS endpoint with the key in a header only", async () => {
    const fake = fakeFetch();
    const transport = new BrevoMailTransport({
      apiKey: KEY,
      from: "Hidden Tennessee <no-reply@example.test>",
      fetch: fake.fetch,
    });
    await transport.send(message);
    expect(fake.calls).toHaveLength(1);
    const [call] = fake.calls;
    expect(call!.url).toBe(BREVO_SEND_URL);
    expect(BREVO_SEND_URL.startsWith("https://")).toBe(true);
    expect(call!.init.method).toBe("POST");
    expect(call!.init.headers["api-key"]).toBe(KEY);
    expect(call!.init.headers["content-type"]).toBe("application/json");
    expect(call!.init.signal).toBeInstanceOf(AbortSignal);
    const body = JSON.parse(call!.init.body!) as Record<string, unknown>;
    expect(body).toEqual({
      sender: { email: "no-reply@example.test", name: "Hidden Tennessee" },
      to: [{ email: RECIPIENT }],
      subject: message.subject,
      textContent: message.text,
    });
    expect(body).not.toHaveProperty("htmlContent");
    expect(call!.init.body).not.toContain(KEY);
    expect(transport.inFlightCount).toBe(0);
    expectNothingSensitiveLogged();
  });

  it("a provider refusal is MAIL_SEND_FAILED with only the HTTP status as the provider code", async () => {
    const fake = fakeFetch();
    fake.respond(401);
    const transport = new BrevoMailTransport({
      apiKey: KEY,
      from: "a@example.test",
      fetch: fake.fetch,
    });
    await expect(transport.send(message)).rejects.toMatchObject({
      code: "MAIL_SEND_FAILED",
      providerCode: "401",
    });
    expect(transport.inFlightCount).toBe(0);
    expectNothingSensitiveLogged();
  });

  it("a network failure is MAIL_SEND_FAILED with a code, never the error text", async () => {
    const fake = fakeFetch();
    fake.fail(
      Object.assign(new TypeError(`fetch failed for ${RECIPIENT} with ${KEY}`), {
        code: "ECONNRESET",
      }),
    );
    const transport = new BrevoMailTransport({
      apiKey: KEY,
      from: "a@example.test",
      fetch: fake.fetch,
    });
    const error = await transport.send(message).catch((e: unknown) => e);
    expect(error).toMatchObject({ code: "MAIL_SEND_FAILED", providerCode: "ECONNRESET" });
    expect(String((error as Error).message)).not.toContain(KEY);
    expectNothingSensitiveLogged();
  });

  it("the deadline answers MAIL_SEND_TIMEOUT while the request keeps its slot until it settles", async () => {
    const fake = fakeFetch();
    fake.hold();
    const transport = new BrevoMailTransport({
      apiKey: KEY,
      from: "a@example.test",
      fetch: fake.fetch,
      sendTimeoutMs: 1000,
    });
    const sending = transport.send(message);
    vi.advanceTimersByTime(1000);
    await expect(sending).rejects.toMatchObject({ code: "MAIL_SEND_TIMEOUT" });
    expect(transport.inFlightCount).toBe(1);
    fake.pending[0]!.resolve({ ok: true, status: 201 });
    await vi.waitFor(() => expect(transport.inFlightCount).toBe(0));
    expect(logged.join("\n")).toContain("MAIL_SEND_SETTLED_AFTER_TIMEOUT");
    expectNothingSensitiveLogged();
  });

  it("refuses new sends with MAIL_QUEUE_FULL at the concurrency cap", async () => {
    const fake = fakeFetch();
    fake.hold();
    const transport = new BrevoMailTransport({
      apiKey: KEY,
      from: "a@example.test",
      fetch: fake.fetch,
      maxInFlight: 2,
    });
    const first = transport.send(message);
    const second = transport.send(message);
    await expect(transport.send(message)).rejects.toMatchObject({ code: "MAIL_QUEUE_FULL" });
    expect(fake.calls).toHaveLength(2);
    for (const p of fake.pending) p.resolve({ ok: true, status: 201 });
    await Promise.all([first, second]);
    expect(transport.inFlightCount).toBe(0);
  });

  it("readiness: an authenticated account check marks it ready; a failure backs off and logs only the status", async () => {
    const fake = fakeFetch();
    fake.respond(401);
    const transport = new BrevoMailTransport({
      apiKey: KEY,
      from: "a@example.test",
      fetch: fake.fetch,
      verifyBackoffMs: 1000,
    });
    expect(await transport.isReady()).toBe(false);
    expect(fake.calls.map((c) => [c.url, c.init.method])).toEqual([[BREVO_ACCOUNT_URL, "GET"]]);
    expect(logged.join("\n")).toMatch(/MAIL_TRANSPORT_UNAVAILABLE/);
    expect(logged.join("\n")).toMatch(/401/);
    expect(await transport.isReady()).toBe(false); // within the backoff: no new request
    expect(fake.calls).toHaveLength(1);
    vi.advanceTimersByTime(1000);
    fake.respond(200);
    expect(await transport.isReady()).toBe(true);
    expect(await transport.isReady()).toBe(true); // cached
    expect(fake.calls).toHaveLength(2);
    expectNothingSensitiveLogged();
  });

  it("a send failure clears readiness so the next check re-verifies", async () => {
    const fake = fakeFetch();
    fake.respond(200);
    const transport = new BrevoMailTransport({
      apiKey: KEY,
      from: "a@example.test",
      fetch: fake.fetch,
      verifyBackoffMs: 0,
    });
    expect(await transport.isReady()).toBe(true);
    fake.respond(503);
    await expect(transport.send(message)).rejects.toMatchObject({ code: "MAIL_SEND_FAILED" });
    fake.respond(401);
    expect(await transport.isReady()).toBe(false);
  });
});

describe("sender parsing and configuration", () => {
  it.each([
    ["no-reply@example.test", { email: "no-reply@example.test" }],
    [
      "Hidden Tennessee <no-reply@example.test>",
      { email: "no-reply@example.test", name: "Hidden Tennessee" },
    ],
    ['"Hidden TN" <a@example.test>', { email: "a@example.test", name: "Hidden TN" }],
    ["<a@example.test>", { email: "a@example.test" }],
  ])("parses %s", (input, expected) => {
    expect(parseSender(input)).toEqual(expected);
  });

  it.each(["not-an-address", "Name <not-an-address>", ""])("rejects %j", (input) => {
    expect(() => parseSender(input)).toThrow();
  });

  it("createMailTransport('brevo') requires both the API key and MAIL_FROM", () => {
    expect(() => createMailTransport({ transport: "brevo", from: "a@example.test" })).toThrow(
      /BREVO_API_KEY and MAIL_FROM/,
    );
    expect(() => createMailTransport({ transport: "brevo", brevoApiKey: KEY })).toThrow(
      /BREVO_API_KEY and MAIL_FROM/,
    );
    const transport = createMailTransport({
      transport: "brevo",
      brevoApiKey: KEY,
      from: "a@example.test",
    });
    expect(transport.kind).toBe("brevo");
  });
});
