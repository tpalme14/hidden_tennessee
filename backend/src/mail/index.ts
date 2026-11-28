import { DisabledMailTransport } from "./disabled-transport.js";
import { GmailApiMailTransport } from "./gmail-transport.js";
import type { MailTransport } from "./mail-transport.js";
import { createSmtpMailTransport } from "./smtp-transport.js";

export type MailTransportKind = "smtp" | "gmail" | "disabled";

export interface MailConfig {
  transport: MailTransportKind;
  smtpUrl?: string;
  /**
   * Gmail API OAuth credentials (M07-T05 Increment 1c, decision Z5 as
   * amended): a Google "Personal mode" Desktop client and the refresh token
   * from scripts/gmail-authorize.mjs. Secrets — never logged.
   */
  gmail?: { clientId?: string; clientSecret?: string; refreshToken?: string };
  from?: string;
}

/** Selects the transport from validated configuration (see src/config/env.ts). */
export function createMailTransport(config: MailConfig): MailTransport {
  if (config.transport === "gmail") {
    const { clientId, clientSecret, refreshToken } = config.gmail ?? {};
    if (!clientId || !clientSecret || !refreshToken || !config.from) {
      throw new Error(
        "MAIL_TRANSPORT=gmail requires GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, GMAIL_REFRESH_TOKEN, and MAIL_FROM",
      );
    }
    return new GmailApiMailTransport({ clientId, clientSecret, refreshToken, from: config.from });
  }
  if (config.transport === "smtp") {
    if (!config.smtpUrl || !config.from) {
      throw new Error("MAIL_TRANSPORT=smtp requires SMTP_URL and MAIL_FROM");
    }
    return createSmtpMailTransport({ url: config.smtpUrl, from: config.from });
  }
  return new DisabledMailTransport();
}

export type { MailMessage, MailTransport } from "./mail-transport.js";
