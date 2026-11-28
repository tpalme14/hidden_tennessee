import { randomUUID } from "node:crypto";
import { safeAuthLog } from "../auth/log-sanitizer.js";
import {
  MailError,
  providerErrorCode,
  type MailMessage,
  type MailTransport,
} from "./mail-transport.js";
import {
  DEFAULT_MAX_IN_FLIGHT,
  DEFAULT_SEND_TIMEOUT_MS,
  DEFAULT_VERIFY_BACKOFF_MS,
} from "./smtp-transport.js";

/**
 * Password-reset delivery through the Gmail API (M07-T05 Increment 1c;
 * developer decision Z5 as amended 2026-11-28; Specification 3 §10.2
 * decision 3). The $0 hosting plan cannot open outbound SMTP ports, so each
 * message is one HTTPS request, sent as the dedicated Gmail account that
 * authorized a Google "Personal mode" OAuth client.
 *
 * - OAuth: a long-lived refresh token (obtained once, locally, with
 *   scripts/gmail-authorize.mjs) is exchanged for short-lived access tokens,
 *   cached until shortly before they expire. Only the `gmail.send` scope is
 *   accepted: a token response granting anything else is refused.
 * - Same safeguards as the SMTP transport: plain text only; at most
 *   `maxInFlight` sends at once, each slot held until its requests settle;
 *   bounded per-request timeouts and an application deadline.
 * - Logs carry stable codes only — an HTTP status, an OAuth error code such
 *   as `invalid_grant`, or an error class — never the client secret, refresh
 *   or access token, recipient, subject, body, reset link, or response text.
 * - Readiness is availability, not delivery: a successful token refresh marks
 *   the transport ready. `gmail.send` cannot read the mailbox, so no message
 *   is sent to check it. A revoked or expired refresh token (`invalid_grant`)
 *   makes it unready; password-reset requests then answer 503, as with any
 *   unavailable transport, until the operator re-authorizes (DEPLOYMENT.md).
 */

export const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
export const GMAIL_SEND_URL = "https://gmail.googleapis.com/gmail/v1/users/me/messages/send";
export const GMAIL_SEND_SCOPE = "https://www.googleapis.com/auth/gmail.send";
/** Per-request network timeout. */
export const GMAIL_REQUEST_TIMEOUT_MS = 30_000;
/** Refresh an access token this long before Google says it expires. */
export const ACCESS_TOKEN_SAFETY_MARGIN_MS = 60_000;

export interface FetchResponseLike {
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}
export type FetchLike = (
  url: string,
  init: { method: string; headers: Record<string, string>; body?: string; signal?: AbortSignal },
) => Promise<FetchResponseLike>;

export interface GmailTransportOptions {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  /** `MAIL_FROM`: the authorized Gmail address, optionally `Display Name <address>`. */
  from: string;
  fetch?: FetchLike;
  maxInFlight?: number;
  sendTimeoutMs?: number;
  requestTimeoutMs?: number;
  verifyBackoffMs?: number;
  now?: () => number;
}

/** A failure obtaining an access token; `code` is safe to log. */
class TokenError extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = "TokenError";
  }
}

const OAUTH_ERROR_CODE = /^[a-z_]{1,40}$/;
const ADDRESS = /^[^\s<>@",;:\\]+@[^\s<>@",;:\\]+$/;

/** Rejects header values that could inject further headers. */
function assertHeaderSafe(value: string): void {
  if (/[\r\n\0]/.test(value)) throw new MailError("MAIL_SEND_FAILED", "invalid_header");
}

/** RFC 2047 encoded-word for non-ASCII header text; ASCII is used as is. */
export function encodeHeaderText(text: string): string {
  return /^[\x20-\x7e]*$/.test(text)
    ? text
    : `=?UTF-8?B?${Buffer.from(text, "utf8").toString("base64")}?=`;
}

/** Validates `MAIL_FROM` once at construction: an address or `Name <address>`. */
export function formatFrom(from: string): string {
  assertHeaderSafe(from);
  const named = /^\s*(.*?)\s*<\s*([^<>\s]+)\s*>\s*$/.exec(from);
  if (named) {
    const name = named[1]!.replace(/^"|"$/g, "").trim();
    if (!ADDRESS.test(named[2]!))
      throw new Error("MAIL_FROM must be an email address or 'Name <address>'");
    return name ? `${encodeHeaderText(name)} <${named[2]}>` : named[2]!;
  }
  if (!ADDRESS.test(from.trim()))
    throw new Error("MAIL_FROM must be an email address or 'Name <address>'");
  return from.trim();
}

/**
 * The RFC 2822 message Gmail sends: plain text, UTF-8, base64 body (so no
 * line of user-influenced text can be read as a header or a dot-terminator),
 * then base64url-encoded as the API's `raw` field.
 */
export function buildRawMessage(from: string, message: MailMessage): string {
  assertHeaderSafe(message.to);
  assertHeaderSafe(message.subject);
  if (!ADDRESS.test(message.to)) throw new MailError("MAIL_SEND_FAILED", "invalid_recipient");
  const body = Buffer.from(message.text, "utf8").toString("base64").replace(/.{76}/g, "$&\r\n");
  const lines = [
    `From: ${from}`,
    `To: ${message.to}`,
    `Subject: ${encodeHeaderText(message.subject)}`,
    `Message-ID: <${randomUUID()}@hidden-tennessee.invalid>`,
    "MIME-Version: 1.0",
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    body,
  ];
  return Buffer.from(lines.join("\r\n"), "utf8").toString("base64url");
}

/** The OAuth `error` code from a token error body, if it is a plain code; never its description. */
async function oauthErrorCode(response: FetchResponseLike): Promise<string> {
  try {
    const body = (await response.json()) as { error?: unknown };
    if (typeof body?.error === "string" && OAUTH_ERROR_CODE.test(body.error)) return body.error;
  } catch {
    // Unparseable body: fall back to the status alone.
  }
  return String(response.status);
}

export class GmailApiMailTransport implements MailTransport {
  readonly kind = "gmail";
  private readonly clientId: string;
  private readonly clientSecret: string;
  private readonly refreshToken: string;
  private readonly from: string;
  private readonly fetchImpl: FetchLike;
  private readonly maxInFlight: number;
  private readonly sendTimeoutMs: number;
  private readonly requestTimeoutMs: number;
  private readonly verifyBackoffMs: number;
  private readonly now: () => number;
  private inFlight = 0;
  private ready = false;
  private lastVerifyAttempt = Number.NEGATIVE_INFINITY;
  private verifying: Promise<boolean> | null = null;
  private accessToken: { value: string; expiresAt: number } | null = null;
  private refreshing: Promise<string> | null = null;

  constructor(options: GmailTransportOptions) {
    if (!options.clientId || !options.clientSecret || !options.refreshToken) {
      throw new Error(
        "MAIL_TRANSPORT=gmail requires GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, and GMAIL_REFRESH_TOKEN",
      );
    }
    this.clientId = options.clientId;
    this.clientSecret = options.clientSecret;
    this.refreshToken = options.refreshToken;
    this.from = formatFrom(options.from);
    this.fetchImpl = options.fetch ?? (globalThis.fetch as unknown as FetchLike);
    this.maxInFlight = options.maxInFlight ?? DEFAULT_MAX_IN_FLIGHT;
    this.sendTimeoutMs = options.sendTimeoutMs ?? DEFAULT_SEND_TIMEOUT_MS;
    this.requestTimeoutMs = options.requestTimeoutMs ?? GMAIL_REQUEST_TIMEOUT_MS;
    this.verifyBackoffMs = options.verifyBackoffMs ?? DEFAULT_VERIFY_BACKOFF_MS;
    this.now = options.now ?? Date.now;
  }

  /** Sends currently holding a slot (diagnostic; used by tests). */
  get inFlightCount(): number {
    return this.inFlight;
  }

  /** A valid access token: cached, or refreshed once for all concurrent callers. */
  private accessTokenValue(): Promise<string> {
    if (this.accessToken && this.now() < this.accessToken.expiresAt) {
      return Promise.resolve(this.accessToken.value);
    }
    this.refreshing ??= this.refreshAccessToken().finally(() => {
      this.refreshing = null;
    });
    return this.refreshing;
  }

  private async refreshAccessToken(): Promise<string> {
    let response: FetchResponseLike;
    try {
      response = await this.fetchImpl(GOOGLE_TOKEN_URL, {
        method: "POST",
        headers: {
          "content-type": "application/x-www-form-urlencoded",
          accept: "application/json",
        },
        body: new URLSearchParams({
          client_id: this.clientId,
          client_secret: this.clientSecret,
          refresh_token: this.refreshToken,
          grant_type: "refresh_token",
        }).toString(),
        signal: AbortSignal.timeout(this.requestTimeoutMs),
      });
    } catch (error) {
      throw new TokenError(providerErrorCode(error));
    }
    if (!response.ok) throw new TokenError(await oauthErrorCode(response));
    let body: { access_token?: unknown; expires_in?: unknown; scope?: unknown };
    try {
      body = (await response.json()) as typeof body;
    } catch {
      throw new TokenError("invalid_token_response");
    }
    if (typeof body.access_token !== "string" || body.access_token === "") {
      throw new TokenError("invalid_token_response");
    }
    // Least privilege: the token must grant gmail.send and nothing else.
    if (typeof body.scope === "string") {
      const scopes = body.scope.split(/\s+/).filter(Boolean);
      if (scopes.length !== 1 || scopes[0] !== GMAIL_SEND_SCOPE) {
        throw new TokenError("scope_mismatch");
      }
    }
    const lifetimeMs = (typeof body.expires_in === "number" ? body.expires_in : 3600) * 1000;
    this.accessToken = {
      value: body.access_token,
      expiresAt: this.now() + Math.max(0, lifetimeMs - ACCESS_TOKEN_SAFETY_MARGIN_MS),
    };
    return body.access_token;
  }

  async isReady(): Promise<boolean> {
    if (this.ready) return true;
    if (this.verifying) return this.verifying;
    if (this.now() - this.lastVerifyAttempt < this.verifyBackoffMs) return false;
    this.lastVerifyAttempt = this.now();
    this.verifying = this.accessTokenValue()
      .then(() => {
        this.ready = true;
        return true;
      })
      .catch((error: unknown) => {
        safeAuthLog("warn", "MAIL_TRANSPORT_UNAVAILABLE", {
          provider: this.kind,
          code: error instanceof TokenError ? error.code : providerErrorCode(error),
        });
        return false;
      })
      .finally(() => {
        this.verifying = null;
      });
    return this.verifying;
  }

  /** One send request with the current access token; a 401 refreshes the token and retries once. */
  private async deliver(raw: string): Promise<void> {
    for (let attempt = 0; attempt < 2; attempt++) {
      let token: string;
      try {
        token = await this.accessTokenValue();
      } catch (error) {
        throw new MailError(
          "MAIL_SEND_FAILED",
          error instanceof TokenError ? error.code : providerErrorCode(error),
        );
      }
      let response: FetchResponseLike;
      try {
        response = await this.fetchImpl(GMAIL_SEND_URL, {
          method: "POST",
          headers: {
            authorization: `Bearer ${token}`,
            "content-type": "application/json",
            accept: "application/json",
          },
          body: JSON.stringify({ raw }),
          signal: AbortSignal.timeout(this.requestTimeoutMs),
        });
      } catch (error) {
        throw new MailError("MAIL_SEND_FAILED", providerErrorCode(error));
      }
      if (response.ok) return;
      if (response.status === 401 && attempt === 0) {
        this.accessToken = null; // expired or revoked early: refresh once and retry
        continue;
      }
      throw new MailError("MAIL_SEND_FAILED", String(response.status));
    }
  }

  async send(message: MailMessage): Promise<void> {
    if (this.inFlight >= this.maxInFlight) {
      throw new MailError("MAIL_QUEUE_FULL");
    }
    const raw = buildRawMessage(this.from, message);
    this.inFlight += 1;
    let timedOut = false;

    const delivery = this.deliver(raw)
      .then(
        () => {
          if (timedOut)
            safeAuthLog("warn", "MAIL_SEND_SETTLED_AFTER_TIMEOUT", { provider: this.kind });
          return "sent" as const;
        },
        (error: unknown) => {
          this.ready = false;
          throw error instanceof MailError
            ? error
            : new MailError("MAIL_SEND_FAILED", providerErrorCode(error));
        },
      )
      .finally(() => {
        this.inFlight -= 1;
      });
    delivery.catch(() => {});

    let timer: NodeJS.Timeout | undefined;
    const deadline = new Promise<"timeout">((resolve) => {
      timer = setTimeout(() => resolve("timeout"), this.sendTimeoutMs);
    });
    try {
      const outcome = await Promise.race([delivery, deadline]);
      if (outcome === "timeout") {
        timedOut = true;
        throw new MailError("MAIL_SEND_TIMEOUT");
      }
    } finally {
      clearTimeout(timer);
    }
  }
}
