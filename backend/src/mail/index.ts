import { BrevoMailTransport } from "./brevo-transport.js";
import { DisabledMailTransport } from "./disabled-transport.js";
import type { MailTransport } from "./mail-transport.js";
import { createSmtpMailTransport } from "./smtp-transport.js";

export type MailTransportKind = "smtp" | "brevo" | "disabled";

export interface MailConfig {
  transport: MailTransportKind;
  smtpUrl?: string;
  /** Brevo transactional API key (M07-T05, Z5); carries credentials and is never logged. */
  brevoApiKey?: string;
  from?: string;
}

/** Selects the transport from validated configuration (see src/config/env.ts). */
export function createMailTransport(config: MailConfig): MailTransport {
  if (config.transport === "brevo") {
    if (!config.brevoApiKey || !config.from) {
      throw new Error("MAIL_TRANSPORT=brevo requires BREVO_API_KEY and MAIL_FROM");
    }
    return new BrevoMailTransport({ apiKey: config.brevoApiKey, from: config.from });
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
