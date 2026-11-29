import net from "node:net";
import type { NextFunction, Request, Response } from "express";
import { safeAuthLog } from "./log-sanitizer.js";

/**
 * Client-IP trust boundary for rate limiting (M03-T02 Increment 5).
 *
 * Better Auth reads the client address from the headers it is told to trust
 * and, when it cannot resolve one, falls back to ONE shared bucket for the
 * whole path — so a client that merely sends its own `X-Forwarded-For` could
 * exhaust the sign-in budget for everyone. Instead, the address is derived
 * HERE from Express's `trust proxy` setting (the configured number of
 * trusted hops, default 0), validated, and written to a private header that
 * the library is configured to read exclusively (`ipAddressHeaders`). Any
 * inbound copy of that header is discarded first. The library therefore
 * always sees exactly one server-derived, syntactically valid address and
 * never reads a forwarding header itself.
 *
 * DEPLOYMENT BLOCKER (developer decision, 2026-11-10): the production value of
 * AUTH_TRUSTED_PROXY_HOPS must be established from evidence on the deployed
 * platform, never assumed. Verification procedure: with the candidate hop
 * count deployed, make one sign-in attempt from a machine whose public
 * address is known, (a) with no forwarding header and (b) with a deliberately
 * spoofed `X-Forwarded-For: 203.0.113.9`; in both cases the `rate_limits` row
 * key must be `<known public address>|/sign-in/email` — not the proxy's
 * address (hop count too LOW: everyone shares one bucket) and not
 * `203.0.113.9` (hop count too HIGH: clients control their own identity).
 * Until that check passes, the default 0 stays, which can only under-count.
 *
 * M07-T05 Phase 2 (ADR-008 amendment, 2026-11-28): on Render the hop count is
 * not usable — the chain (Cloudflare → Render edge → internal hops) is
 * undocumented and its intermediate addresses vary per request (measured).
 * The alternative is an explicit header source, `cf-connecting-ip`, which
 * Cloudflare sets and refuses from clients on public requests. In that mode:
 * - the header is used only if it occurs EXACTLY ONCE and is ONE valid IP
 *   literal (no list, no port, no zone, no whitespace); duplicates or
 *   anything else are rejected;
 * - otherwise the address is the SOCKET PEER (on Render: a proxy, i.e. one
 *   shared bucket — fail safe), and no forwarding header is consulted;
 * - `AUTH_TRUSTED_PROXY_HOPS` must be 0 (enforced at startup).
 * Trust boundary: valid only while every request reaches the process through
 * Cloudflare; requests over Render's private network bypass Cloudflare and
 * could set the header (no other private-network services exist). Better
 * Auth's IPv6 /64 normalization applies to the handed address as before.
 */

/** Private header carrying the server-derived client address; never trusted from the wire. */
export const CLIENT_IP_HEADER = "x-app-client-ip";

export interface ClientIpOptions {
  /** The same value given to Express `trust proxy`; used only for the diagnostic below. */
  trustedProxyHops: number;
  /** Optional header source of the client address (see client-ip-source.ts). Requires hops 0. */
  clientIpHeader?: "cf-connecting-ip";
}

/** Longest textual IPv6 address (45 characters, e.g. IPv4-mapped forms). */
const MAX_IP_LENGTH = 45;

/**
 * The single address carried by `name`, or null. Rejects a missing header, a
 * header sent more than once, and any value that is not exactly one IP
 * literal (lists, ports, zone identifiers, whitespace, overlong values).
 */
export function singleAddressFromHeader(req: Request, name: string): string | null {
  const values = req.headersDistinct[name];
  if (!values || values.length !== 1) return null;
  const value = values[0]!;
  if (value.length === 0 || value.length > MAX_IP_LENGTH) return null;
  if (/[\s,%]/.test(value)) return null;
  return net.isIP(value) !== 0 ? value : null;
}

export function createClientIpMiddleware(options: ClientIpOptions) {
  if (options.clientIpHeader && options.trustedProxyHops !== 0) {
    throw new Error("clientIpHeader requires trustedProxyHops 0");
  }
  let warnedMissingChain = false;
  let warnedMissingHeader = false;

  return function clientIp(req: Request, _res: Response, next: NextFunction) {
    // 1. Never trust a client-supplied copy of the private header.
    delete req.headers[CLIENT_IP_HEADER];

    // 1b. Header source (M07-T05 Phase 2): exactly one valid address, or the
    //     socket peer — never any forwarding header.
    if (options.clientIpHeader) {
      const fromHeader = singleAddressFromHeader(req, options.clientIpHeader);
      if (fromHeader) {
        req.headers[CLIENT_IP_HEADER] = fromHeader;
      } else {
        const peer = req.socket.remoteAddress ?? "";
        if (peer) req.headers[CLIENT_IP_HEADER] = peer;
        if (!warnedMissingHeader) {
          warnedMissingHeader = true;
          safeAuthLog(
            "warn",
            "AUTH_CLIENT_IP_HEADER_UNAVAILABLE: a request had no single valid client-address header; it was rate-limited in the shared bucket",
            { code: "AUTH_CLIENT_IP_HEADER_UNAVAILABLE" },
          );
        }
      }
      next();
      return;
    }

    // 2. Express applies `trust proxy`: with N hops it returns the address N
    //    entries from the right of X-Forwarded-For (the socket peer with 0).
    //    The value is not validated by Express, so validate it here and fall
    //    back to the socket peer for anything that is not an IP literal.
    const derived = req.ip ?? "";
    const address = net.isIP(derived) !== 0 ? derived : (req.socket.remoteAddress ?? "");
    if (address) req.headers[CLIENT_IP_HEADER] = address;

    // 3. Diagnostic, once per process: a positive hop count means every
    //    request should arrive through a proxy that appends a forwarding
    //    header. One without it reached this process by another path, or the
    //    chain is not what was configured. No request values are logged.
    if (
      options.trustedProxyHops > 0 &&
      !warnedMissingChain &&
      req.headers["x-forwarded-for"] === undefined
    ) {
      warnedMissingChain = true;
      safeAuthLog(
        "warn",
        "AUTH_PROXY_CHAIN_MISSING: a request arrived without X-Forwarded-For although AUTH_TRUSTED_PROXY_HOPS is positive; verify the deployed proxy chain",
        {
          code: "AUTH_PROXY_CHAIN_MISSING",
        },
      );
    }
    next();
  };
}
