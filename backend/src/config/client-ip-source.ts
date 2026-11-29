/**
 * `AUTH_CLIENT_IP_HEADER` (M07-T05 Phase 2; ADR-008 amendment 2026-11-28).
 *
 * Optional source of the client address used for rate limiting. Empty (the
 * default) keeps the hop-count mechanism of `AUTH_TRUSTED_PROXY_HOPS`. The only
 * supported value is `cf-connecting-ip`: the header Cloudflare sets in front
 * of Render web services, which Cloudflare refuses to accept from clients on
 * public requests (Render documentation; to be verified on the deployed
 * service — local tests cannot prove it).
 *
 * The two mechanisms are mutually exclusive: with a header source configured,
 * `AUTH_TRUSTED_PROXY_HOPS` must be 0 so no forwarding header is ever trusted.
 * Any other value, or the combination, is a startup error.
 *
 * Dependency-free so it can be unit-tested without the application's required
 * environment.
 */
export const CLIENT_IP_HEADER_VARIABLE = "AUTH_CLIENT_IP_HEADER";
export const SUPPORTED_CLIENT_IP_HEADERS = ["cf-connecting-ip"] as const;
export type ClientIpSourceHeader = (typeof SUPPORTED_CLIENT_IP_HEADERS)[number];

export function resolveClientIpHeader(
  value: string | undefined,
  trustedProxyHops: number,
): ClientIpSourceHeader | undefined {
  if (value === undefined || value === "") return undefined;
  if (!(SUPPORTED_CLIENT_IP_HEADERS as readonly string[]).includes(value)) {
    throw new Error(
      `Environment variable ${CLIENT_IP_HEADER_VARIABLE} must be empty or one of: ${SUPPORTED_CLIENT_IP_HEADERS.join(", ")}`,
    );
  }
  if (trustedProxyHops !== 0) {
    throw new Error(
      `${CLIENT_IP_HEADER_VARIABLE} requires AUTH_TRUSTED_PROXY_HOPS=0: a header source and trusted forwarding hops are mutually exclusive`,
    );
  }
  return value as ClientIpSourceHeader;
}
