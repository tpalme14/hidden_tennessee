import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ACCESS_TOKEN_SAFETY_MARGIN_MS,
  GMAIL_SEND_SCOPE,
  GMAIL_SEND_URL,
  GOOGLE_TOKEN_URL,
  GmailApiMailTransport,
  buildRawMessage,
  formatFrom,
  type FetchLike,
} from "../src/mail/gmail-transport.js";
import { createMailTransport } from "../src/mail/index.js";

/**
 * M07-T05 Increment 1c — password-reset mail through the Gmail API. Unit
 * tests only: synthetic credentials and a fake `fetch`; no network, no Google
 * account, no real email. Covers sending, token renewal, revocation, provider
 * and network failures, timeouts, the concurrency cap, header safety, the
 * least-privilege scope check, and that no secret ever reaches the logs.
 */

const CLIENT_ID = "synthetic-client-id.apps.googleusercontent.com";
const CLIENT_SECRET = "GOCSPX-synthetic-client-secret";
const REFRESH_TOKEN = "1//synthetic-refresh-token-never-logged";
const ACCESS_TOKEN = "ya29.synthetic-access-token-never-logged";
const RECIPIENT = "hiker@example.test";
const RESET_LINK = "https://hidden.example/reset-password?token=secret-token-value";
const SUBJECT = "Reset your Hidden Tennessee password";
const message = { to: RECIPIENT, subject: SUBJECT, text: `Open ${RESET_LINK}\n` };
const SECRETS = [
  CLIENT_SECRET,
  REFRESH_TOKEN,
  ACCESS_TOKEN,
  RECIPIENT,
  RESET_LINK,
  "secret-token-value",
  SUBJECT,
  "Token has been expired or revoked.",
];

interface Call {
  url: string;
  init: Parameters<FetchLike>[1];
}
type Reply = { status: number; body?: unknown } | { error: unknown } | "hold";

/** A fake fetch answering token and send requests from per-endpoint queues (default: success). */
function fakeGoogle() {
  const calls: Call[] = [];
  const queues: Record<string, Reply[]> = { [GOOGLE_TOKEN_URL]: [], [GMAIL_SEND_URL]: [] };
  const held: { resolve: (r: Awaited<ReturnType<FetchLike>>) => void }[] = [];
  let tokenCount = 0;
  const defaults: Record<string, () => { status: number; body?: unknown }> = {
    [GOOGLE_TOKEN_URL]: () => ({
      status: 200,
      body: {
        access_token: `${ACCESS_TOKEN}-${++tokenCount}`,
        expires_in: 3599,
        scope: GMAIL_SEND_SCOPE,
        token_type: "Bearer",
      },
    }),
    [GMAIL_SEND_URL]: () => ({ status: 200, body: { id: "m1", threadId: "t1" } }),
  };
  const respond = ({ status, body }: { status: number; body?: unknown }) => ({
    ok: status >= 200 && status < 300,
    status,
    json: async () => {
      if (body === undefined) throw new SyntaxError("Unexpected end of JSON input");
      return body;
    },
  });
  const fetch: FetchLike = (url, init) => {
    calls.push({ url, init });
    const next = queues[url]?.shift();
    if (next === "hold") return new Promise((resolve) => held.push({ resolve }));
    if (next && "error" in next) return Promise.reject(next.error);
    return Promise.resolve(respond(next ?? defaults[url]!()));
  };
  return {
    fetch,
    calls,
    held,
    respond,
    tokenCalls: () => calls.filter((c) => c.url === GOOGLE_TOKEN_URL),
    sendCalls: () => calls.filter((c) => c.url === GMAIL_SEND_URL),
    queue(url: string, ...replies: Reply[]) {
      queues[url]!.push(...replies);
    },
  };
}

function transport(google: ReturnType<typeof fakeGoogle>, extra: Record<string, unknown> = {}) {
  return new GmailApiMailTransport({
    clientId: CLIENT_ID,
    clientSecret: CLIENT_SECRET,
    refreshToken: REFRESH_TOKEN,
    from: "Hidden Tennessee <hidden.tennessee.mail@gmail.com>",
    fetch: google.fetch,
    ...extra,
  });
}

/** Decodes the `raw` field of a send call back into its RFC 2822 text. */
function decodedMessage(call: Call) {
  const { raw } = JSON.parse(call.init.body!) as { raw: string };
  expect(raw).toMatch(/^[A-Za-z0-9_-]+$/); // base64url, no padding characters
  const text = Buffer.from(raw, "base64url").toString("utf8");
  const [head, body] = text.split("\r\n\r\n");
  return { head: head!, body: Buffer.from(body!.replace(/\r\n/g, ""), "base64").toString("utf8") };
}

describe("GmailApiMailTransport", () => {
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
    for (const secret of SECRETS) expect(all).not.toContain(secret);
  }

  it("exchanges the refresh token, then sends one plain-text message with the access token in a header only", async () => {
    const google = fakeGoogle();
    await transport(google).send(message);

    const [token] = google.tokenCalls();
    expect(token!.init.method).toBe("POST");
    expect(token!.init.headers["content-type"]).toBe("application/x-www-form-urlencoded");
    expect(Object.fromEntries(new URLSearchParams(token!.init.body))).toEqual({
      client_id: CLIENT_ID,
      client_secret: CLIENT_SECRET,
      refresh_token: REFRESH_TOKEN,
      grant_type: "refresh_token",
    });
    expect(token!.init.signal).toBeInstanceOf(AbortSignal);

    const [send] = google.sendCalls();
    expect(GMAIL_SEND_URL.startsWith("https://")).toBe(true);
    expect(send!.init.headers.authorization).toBe(`Bearer ${ACCESS_TOKEN}-1`);
    expect(send!.init.body).not.toContain(ACCESS_TOKEN);
    expect(send!.init.body).not.toContain(CLIENT_SECRET);
    const { head, body } = decodedMessage(send!);
    expect(head).toContain("From: Hidden Tennessee <hidden.tennessee.mail@gmail.com>");
    expect(head).toContain(`To: ${RECIPIENT}`);
    expect(head).toContain(`Subject: ${SUBJECT}`);
    expect(head).toContain('Content-Type: text/plain; charset="UTF-8"');
    expect(head).toContain("Content-Transfer-Encoding: base64");
    expect(head).not.toMatch(/text\/html/i);
    expect(body).toBe(message.text);
    expectNothingSensitiveLogged();
  });

  it("reuses the access token until shortly before it expires, then renews it", async () => {
    const google = fakeGoogle();
    const gmail = transport(google);
    await gmail.send(message);
    await gmail.send(message);
    expect(google.tokenCalls()).toHaveLength(1);
    vi.advanceTimersByTime(3599_000 - ACCESS_TOKEN_SAFETY_MARGIN_MS);
    await gmail.send(message);
    expect(google.tokenCalls()).toHaveLength(2);
    expect(google.sendCalls()[2]!.init.headers.authorization).toBe(`Bearer ${ACCESS_TOKEN}-2`);
  });

  it("concurrent sends share a single token refresh", async () => {
    const google = fakeGoogle();
    const gmail = transport(google);
    await Promise.all([gmail.send(message), gmail.send(message), gmail.send(message)]);
    expect(google.tokenCalls()).toHaveLength(1);
    expect(google.sendCalls()).toHaveLength(3);
  });

  it("a 401 from Gmail renews the token and retries once", async () => {
    const google = fakeGoogle();
    google.queue(GMAIL_SEND_URL, { status: 401, body: { error: { code: 401 } } });
    await transport(google).send(message);
    expect(google.tokenCalls()).toHaveLength(2);
    expect(google.sendCalls()).toHaveLength(2);
  });

  it("a second 401 is MAIL_SEND_FAILED with the status only", async () => {
    const google = fakeGoogle();
    google.queue(GMAIL_SEND_URL, { status: 401 }, { status: 401 });
    await expect(transport(google).send(message)).rejects.toMatchObject({
      code: "MAIL_SEND_FAILED",
      providerCode: "401",
    });
    expect(google.sendCalls()).toHaveLength(2);
  });

  it("a revoked or expired refresh token (invalid_grant) fails the send and readiness with only the OAuth code logged", async () => {
    const google = fakeGoogle();
    const revoked = {
      status: 400,
      body: { error: "invalid_grant", error_description: "Token has been expired or revoked." },
    };
    google.queue(GOOGLE_TOKEN_URL, revoked, revoked);
    const gmail = transport(google);
    await expect(gmail.send(message)).rejects.toMatchObject({
      code: "MAIL_SEND_FAILED",
      providerCode: "invalid_grant",
    });
    expect(google.sendCalls()).toHaveLength(0);
    expect(await gmail.isReady()).toBe(false);
    expect(logged.join("\n")).toMatch(/MAIL_TRANSPORT_UNAVAILABLE/);
    expect(logged.join("\n")).toMatch(/invalid_grant/);
    expectNothingSensitiveLogged();
  });

  it("refuses a token that grants more than gmail.send (least privilege)", async () => {
    const google = fakeGoogle();
    google.queue(GOOGLE_TOKEN_URL, {
      status: 200,
      body: {
        access_token: ACCESS_TOKEN,
        expires_in: 3599,
        scope: `${GMAIL_SEND_SCOPE} https://www.googleapis.com/auth/gmail.readonly`,
      },
    });
    await expect(transport(google).send(message)).rejects.toMatchObject({
      code: "MAIL_SEND_FAILED",
      providerCode: "scope_mismatch",
    });
    expect(google.sendCalls()).toHaveLength(0);
  });

  it.each([
    [{ status: 200, body: { expires_in: 3599 } }, "invalid_token_response"],
    [{ status: 200 }, "invalid_token_response"],
    [{ status: 500 }, "500"],
    [{ status: 400, body: { error: "Bad request: <script>" } }, "400"],
  ])("an unusable token response %j is MAIL_SEND_FAILED %s", async (reply, providerCode) => {
    const google = fakeGoogle();
    google.queue(GOOGLE_TOKEN_URL, reply);
    await expect(transport(google).send(message)).rejects.toMatchObject({
      code: "MAIL_SEND_FAILED",
      providerCode,
    });
  });

  it("a provider error from Gmail is MAIL_SEND_FAILED with the status only, and clears readiness", async () => {
    const google = fakeGoogle();
    const gmail = transport(google, { verifyBackoffMs: 0 });
    expect(await gmail.isReady()).toBe(true);
    google.queue(GMAIL_SEND_URL, { status: 503, body: { error: { message: "backend error" } } });
    await expect(gmail.send(message)).rejects.toMatchObject({
      code: "MAIL_SEND_FAILED",
      providerCode: "503",
    });
    google.queue(GOOGLE_TOKEN_URL, { status: 400, body: { error: "invalid_client" } });
    // The cached access token is still valid, so readiness re-checks by
    // renewing only after the cache expires; the flag itself was cleared.
    vi.advanceTimersByTime(3600_000);
    expect(await gmail.isReady()).toBe(false);
  });

  it("a network failure is MAIL_SEND_FAILED with a code, never the error text", async () => {
    const google = fakeGoogle();
    google.queue(GMAIL_SEND_URL, {
      error: Object.assign(new TypeError(`fetch failed for ${RECIPIENT} ${ACCESS_TOKEN}`), {
        code: "ECONNRESET",
      }),
    });
    const error = await transport(google)
      .send(message)
      .catch((e: unknown) => e);
    expect(error).toMatchObject({ code: "MAIL_SEND_FAILED", providerCode: "ECONNRESET" });
    expect(String((error as Error).message)).not.toContain(ACCESS_TOKEN);
    expectNothingSensitiveLogged();
  });

  it("the deadline answers MAIL_SEND_TIMEOUT while the request keeps its slot until it settles", async () => {
    const google = fakeGoogle();
    google.queue(GMAIL_SEND_URL, "hold");
    const gmail = transport(google, { sendTimeoutMs: 1000 });
    const sending = gmail.send(message);
    await vi.waitFor(() => expect(google.sendCalls()).toHaveLength(1));
    vi.advanceTimersByTime(1000);
    await expect(sending).rejects.toMatchObject({ code: "MAIL_SEND_TIMEOUT" });
    expect(gmail.inFlightCount).toBe(1);
    google.held[0]!.resolve(google.respond({ status: 200, body: {} }));
    await vi.waitFor(() => expect(gmail.inFlightCount).toBe(0));
    expect(logged.join("\n")).toContain("MAIL_SEND_SETTLED_AFTER_TIMEOUT");
    expectNothingSensitiveLogged();
  });

  it("refuses new sends with MAIL_QUEUE_FULL at the concurrency cap", async () => {
    const google = fakeGoogle();
    google.queue(GMAIL_SEND_URL, "hold", "hold");
    const gmail = transport(google, { maxInFlight: 2 });
    const first = gmail.send(message);
    const second = gmail.send(message);
    await expect(gmail.send(message)).rejects.toMatchObject({ code: "MAIL_QUEUE_FULL" });
    await vi.waitFor(() => expect(google.held).toHaveLength(2));
    for (const h of google.held) h.resolve(google.respond({ status: 200, body: {} }));
    await Promise.all([first, second]);
    expect(gmail.inFlightCount).toBe(0);
  });

  it("readiness: a successful token renewal marks it ready; a failure backs off and logs only the code", async () => {
    const google = fakeGoogle();
    google.queue(GOOGLE_TOKEN_URL, { status: 401, body: { error: "unauthorized_client" } });
    const gmail = transport(google, { verifyBackoffMs: 1000 });
    expect(await gmail.isReady()).toBe(false);
    expect(logged.join("\n")).toMatch(/unauthorized_client/);
    expect(await gmail.isReady()).toBe(false); // within the backoff: no new request
    expect(google.tokenCalls()).toHaveLength(1);
    vi.advanceTimersByTime(1000);
    expect(await gmail.isReady()).toBe(true);
    expect(await gmail.isReady()).toBe(true); // cached
    expect(google.tokenCalls()).toHaveLength(2);
    expect(google.sendCalls()).toHaveLength(0); // readiness never sends mail
    expectNothingSensitiveLogged();
  });

  it.each([
    { ...message, subject: "Reset\r\nBcc: victim@example.test" },
    { ...message, to: "hiker@example.test\r\nBcc: victim@example.test" },
    { ...message, to: "not-an-address" },
  ])("refuses header injection or an invalid recipient before any request (%#)", async (bad) => {
    const google = fakeGoogle();
    await expect(transport(google).send(bad)).rejects.toMatchObject({ code: "MAIL_SEND_FAILED" });
    expect(google.calls).toHaveLength(0);
  });
});

describe("message and configuration helpers", () => {
  it("encodes a non-ASCII subject and sender name as RFC 2047 words and keeps UTF-8 text intact", () => {
    const raw = buildRawMessage(formatFrom("Hidden Tennessée <a@example.test>"), {
      to: "b@example.test",
      subject: "Réinitialiser",
      text: "Café — 漢字",
    });
    const text = Buffer.from(raw, "base64url").toString("utf8");
    expect(text).toContain(
      `Subject: =?UTF-8?B?${Buffer.from("Réinitialiser").toString("base64")}?=`,
    );
    expect(text).toMatch(/^From: =\?UTF-8\?B\?[A-Za-z0-9+/=]+\?= <a@example\.test>/);
    const body = text.split("\r\n\r\n")[1]!.replace(/\r\n/g, "");
    expect(Buffer.from(body, "base64").toString("utf8")).toBe("Café — 漢字");
  });

  it.each([
    "no-reply@example.test",
    "Hidden Tennessee <a@example.test>",
    '"Hidden TN" <a@example.test>',
  ])("accepts MAIL_FROM %s", (from) => {
    expect(() => formatFrom(from)).not.toThrow();
  });

  it.each(["not-an-address", "Name <not-an-address>", "", "a@example.test\r\nBcc: x@example.test"])(
    "rejects MAIL_FROM %j",
    (from) => {
      expect(() => formatFrom(from)).toThrow();
    },
  );

  it("createMailTransport('gmail') requires every credential and MAIL_FROM", () => {
    const full = {
      transport: "gmail" as const,
      gmail: { clientId: CLIENT_ID, clientSecret: CLIENT_SECRET, refreshToken: REFRESH_TOKEN },
      from: "a@example.test",
    };
    expect(createMailTransport(full).kind).toBe("gmail");
    for (const missing of ["clientId", "clientSecret", "refreshToken"] as const) {
      expect(() =>
        createMailTransport({ ...full, gmail: { ...full.gmail, [missing]: undefined } }),
      ).toThrow(/GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, GMAIL_REFRESH_TOKEN, and MAIL_FROM/);
    }
    expect(() => createMailTransport({ ...full, from: undefined })).toThrow(/MAIL_FROM/);
  });
});
