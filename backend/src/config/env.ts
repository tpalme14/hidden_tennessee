import { REGISTRATION_ENABLED_VARIABLE, resolveRegistrationEnabled } from "./registration.js";
import { TRIP_SHARING_ENABLED_VARIABLE, resolveTripSharingEnabled } from "./trip-sharing.js";

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

function optionalBoolean(name: string): boolean | undefined {
  const value = process.env[name];
  if (value === undefined || value === "") return undefined;
  if (value === "true" || value === "1") return true;
  if (value === "false" || value === "0") return false;
  throw new Error(`Environment variable ${name} must be "true" or "false"`);
}

/** A non-negative integer, defaulting to 0 when unset. Anything else is a startup error. */
function nonNegativeInteger(name: string): number {
  const value = process.env[name];
  if (value === undefined || value === "") return 0;
  if (!/^\d+$/.test(value)) {
    throw new Error(`Environment variable ${name} must be a non-negative integer`);
  }
  return Number(value);
}

const nodeEnv = process.env.NODE_ENV ?? "development";

/**
 * Mail transport selection (M03-T02 Increment 6; "brevo" added in M07-T05,
 * decision Z5 — an HTTPS API, because the $0 hosting plan blocks outbound
 * SMTP ports). Production must choose explicitly; elsewhere the default is
 * "disabled", under which password-reset requests answer 503 and create
 * nothing.
 */
function mailTransportKind(): "smtp" | "brevo" | "disabled" {
  const value = process.env.MAIL_TRANSPORT;
  if (value === undefined || value === "") {
    if (nodeEnv === "production") {
      throw new Error('MAIL_TRANSPORT must be set to "smtp", "brevo", or "disabled" in production');
    }
    return "disabled";
  }
  if (value === "smtp" || value === "brevo" || value === "disabled") return value;
  throw new Error('Environment variable MAIL_TRANSPORT must be "smtp", "brevo", or "disabled"');
}

const mailTransport = mailTransportKind();

export const env = {
  nodeEnv,
  port: Number(process.env.PORT ?? 3000),
  databaseUrl: required("DATABASE_URL"),
  auth: {
    // Required in EVERY environment (developer decision, M03-T02 Increment 2):
    // Better Auth would otherwise fall back to a built-in default secret
    // outside production. Never log or expose this value.
    secret: required("BETTER_AUTH_SECRET"),
    // Public origin the auth endpoints are served from (ADR-008 single
    // origin), e.g. http://localhost:3000 locally.
    baseUrl: required("BETTER_AUTH_URL"),
    // The Vite dev server (frontend/vite.config.ts) proxies /api to the
    // backend, so browser requests carry its origin in development only.
    trustedOrigins: nodeEnv === "development" ? ["http://localhost:5173"] : [],
    // Rate limiting (M03-T02 Increment 5): on in production, off elsewhere
    // unless AUTH_RATE_LIMIT_ENABLED says otherwise (the tests enable it on
    // a dedicated instance instead).
    rateLimitEnabled: optionalBoolean("AUTH_RATE_LIMIT_ENABLED") ?? nodeEnv === "production",
    // Number of reverse-proxy hops between the client and this process whose
    // X-Forwarded-For entries are trusted (Express `trust proxy`). DEFAULT 0:
    // the socket peer is the client. A production value is set only after
    // the deployed proxy chain has been verified — see
    // src/auth/client-ip.ts. An over-count trusts client-supplied entries.
    trustedProxyHops: nonNegativeInteger("AUTH_TRUSTED_PROXY_HOPS"),
    // M07-T05 Increment 1b: new-account registration — off by default in
    // production, on elsewhere (src/config/registration.ts). A release gate's
    // enforcement mechanism, not an approval to open registration.
    registrationEnabled: resolveRegistrationEnabled(
      process.env[REGISTRATION_ENABLED_VARIABLE],
      nodeEnv,
    ),
  },
  mail: {
    transport: mailTransport,
    // SMTP connection URL (carries credentials — never log it) and the
    // verified sender identity; both required only when transport is "smtp".
    smtpUrl: mailTransport === "smtp" ? required("SMTP_URL") : undefined,
    // Brevo transactional API key (Z5) — a secret; never log it.
    brevoApiKey: mailTransport === "brevo" ? required("BREVO_API_KEY") : undefined,
    from: mailTransport === "smtp" || mailTransport === "brevo" ? required("MAIL_FROM") : undefined,
  },
  trips: {
    // M05-T03 (spec v1.1 §10.6; ADR-014 decision 10): off by default in
    // production, on elsewhere; explicit values are respected. Enforces the
    // production sharing release gate but does not satisfy it.
    sharingEnabled: resolveTripSharingEnabled(process.env[TRIP_SHARING_ENABLED_VARIABLE], nodeEnv),
  },
};
