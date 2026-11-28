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
 * Password-reset delivery through Brevo's transactional email HTTPS API
 * (M07-T05, developer decision Z5; Specification 3 §10.2 decision 3 as amended
 * 2026-11-28). The $0 hosting plan's web service cannot open outbound SMTP
 * ports, so mail is sent with one HTTPS request per message instead.
 *
 * Same contract and safeguards as the SMTP transport:
 * - plain text only (`textContent`), no HTML, no tracking content of ours;
 * - at most `maxInFlight` sends at once; a slot is released only when the
 *   request settles, and each request is aborted after a bounded timeout;
 * - only stable codes reach the logs: the provider's HTTP status or the error
 *   class name — never the API key, the recipient, the message, the reset
 *   link, or the provider's response text;
 * - readiness is availability, not delivery: a successful authenticated
 *   account check marks the transport ready, re-checked at most once per
 *   backoff window while not ready.
 * The endpoint is a fixed HTTPS constant; the API key is supplied only via the
 * hosting environment (`BREVO_API_KEY`) and is never logged.
 */

export const BREVO_SEND_URL = "https://api.brevo.com/v3/smtp/email";
export const BREVO_ACCOUNT_URL = "https://api.brevo.com/v3/account";
/** Per-request network timeout; the application deadline is the same as the SMTP transport's. */
export const BREVO_REQUEST_TIMEOUT_MS = 30_000;

export type FetchLike = (
  url: string,
  init: { method: string; headers: Record<string, string>; body?: string; signal?: AbortSignal },
) => Promise<{ ok: boolean; status: number }>;

export interface BrevoTransportOptions {
  apiKey: string;
  /** `MAIL_FROM`: an address, or `Display Name <address>`; must be a Brevo-verified sender. */
  from: string;
  fetch?: FetchLike;
  maxInFlight?: number;
  sendTimeoutMs?: number;
  requestTimeoutMs?: number;
  verifyBackoffMs?: number;
  now?: () => number;
}

/** Splits `Name <address>` into Brevo's `{ name, email }`; a bare address has no name. */
export function parseSender(from: string): { email: string; name?: string } {
  const match = /^\s*(.*?)\s*<\s*([^<>\s]+@[^<>\s]+)\s*>\s*$/.exec(from);
  if (match) {
    const name = match[1]!.replace(/^"|"$/g, "").trim();
    return name ? { email: match[2]!, name } : { email: match[2]! };
  }
  const email = from.trim();
  if (!/^[^<>\s]+@[^<>\s]+$/.test(email)) {
    throw new Error("MAIL_FROM must be an email address or 'Name <address>'");
  }
  return { email };
}

export class BrevoMailTransport implements MailTransport {
  readonly kind = "brevo";
  private readonly apiKey: string;
  private readonly sender: { email: string; name?: string };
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

  constructor(options: BrevoTransportOptions) {
    if (!options.apiKey) throw new Error("MAIL_TRANSPORT=brevo requires BREVO_API_KEY");
    this.apiKey = options.apiKey;
    this.sender = parseSender(options.from);
    this.fetchImpl = options.fetch ?? (globalThis.fetch as unknown as FetchLike);
    this.maxInFlight = options.maxInFlight ?? DEFAULT_MAX_IN_FLIGHT;
    this.sendTimeoutMs = options.sendTimeoutMs ?? DEFAULT_SEND_TIMEOUT_MS;
    this.requestTimeoutMs = options.requestTimeoutMs ?? BREVO_REQUEST_TIMEOUT_MS;
    this.verifyBackoffMs = options.verifyBackoffMs ?? DEFAULT_VERIFY_BACKOFF_MS;
    this.now = options.now ?? Date.now;
  }

  /** Sends currently holding a slot (diagnostic; used by tests). */
  get inFlightCount(): number {
    return this.inFlight;
  }

  private headers(): Record<string, string> {
    return {
      accept: "application/json",
      "content-type": "application/json",
      "api-key": this.apiKey,
    };
  }

  async isReady(): Promise<boolean> {
    if (this.ready) return true;
    if (this.verifying) return this.verifying;
    if (this.now() - this.lastVerifyAttempt < this.verifyBackoffMs) return false;
    this.lastVerifyAttempt = this.now();
    this.verifying = this.fetchImpl(BREVO_ACCOUNT_URL, {
      method: "GET",
      headers: this.headers(),
      signal: AbortSignal.timeout(this.requestTimeoutMs),
    })
      .then((response) => {
        if (!response.ok) {
          safeAuthLog("warn", "MAIL_TRANSPORT_UNAVAILABLE", {
            provider: this.kind,
            code: String(response.status),
          });
          return false;
        }
        this.ready = true;
        return true;
      })
      .catch((error: unknown) => {
        safeAuthLog("warn", "MAIL_TRANSPORT_UNAVAILABLE", {
          provider: this.kind,
          code: providerErrorCode(error),
        });
        return false;
      })
      .finally(() => {
        this.verifying = null;
      });
    return this.verifying;
  }

  async send(message: MailMessage): Promise<void> {
    if (this.inFlight >= this.maxInFlight) {
      throw new MailError("MAIL_QUEUE_FULL");
    }
    this.inFlight += 1;
    let timedOut = false;

    const delivery = this.fetchImpl(BREVO_SEND_URL, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify({
        sender: this.sender,
        to: [{ email: message.to }],
        subject: message.subject,
        textContent: message.text,
      }),
      signal: AbortSignal.timeout(this.requestTimeoutMs),
    })
      .then(
        (response) => {
          if (!response.ok) {
            this.ready = false;
            throw new MailError("MAIL_SEND_FAILED", String(response.status));
          }
          if (timedOut)
            safeAuthLog("warn", "MAIL_SEND_SETTLED_AFTER_TIMEOUT", { provider: this.kind });
          return "sent" as const;
        },
        (error: unknown) => {
          this.ready = false;
          throw new MailError("MAIL_SEND_FAILED", providerErrorCode(error));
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
