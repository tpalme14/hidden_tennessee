import { afterEach, describe, expect, it, vi } from "vitest";
import express, { type Request, type Response } from "express";
import request from "supertest";
import {
  CLIENT_IP_HEADER,
  createClientIpMiddleware,
  singleAddressFromHeader,
} from "../src/auth/client-ip.js";
import { resolveClientIpHeader } from "../src/config/client-ip-source.js";

/**
 * M03-T02 Increment 5 — the client-IP trust boundary (unit: Express only, no
 * database). What Better Auth would be handed under each proxy topology.
 */

const CHAIN = "1.1.1.1, 2.2.2.2, 3.3.3.3";

function buildApp(trustedProxyHops: number) {
  const app = express();
  app.set("trust proxy", trustedProxyHops);
  app.use(createClientIpMiddleware({ trustedProxyHops }));
  app.get("/", (req: Request, res: Response) => {
    res.json({ handed: req.headers[CLIENT_IP_HEADER] ?? null });
  });
  return app;
}

async function handed(trustedProxyHops: number, headers: Record<string, string> = {}) {
  const response = await request(buildApp(trustedProxyHops)).get("/").set(headers);
  return response.body.handed as string | null;
}

describe("client-ip middleware (unit)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("zero hops (default): the socket peer, and any forwarding chain is ignored", async () => {
    const socket = await handed(0);
    expect(socket).toMatch(/^(::ffff:)?127\.0\.0\.1$|^::1$/);
    expect(await handed(0, { "x-forwarded-for": CHAIN })).toBe(socket);
  });

  it("a correctly configured chain: N hops hands the address N entries from the right", async () => {
    expect(await handed(1, { "x-forwarded-for": CHAIN })).toBe("3.3.3.3");
    expect(await handed(2, { "x-forwarded-for": CHAIN })).toBe("2.2.2.2");
    expect(await handed(3, { "x-forwarded-for": CHAIN })).toBe("1.1.1.1");
  });

  it("attacker-supplied extra entries never change the identity under the correct hop count", async () => {
    // The proxy appends the real address LAST; whatever the client sent sits to its left.
    expect(await handed(1, { "x-forwarded-for": "9.9.9.9, 8.8.8.8, 203.0.113.7" })).toBe(
      "203.0.113.7",
    );
    expect(await handed(1, { "x-forwarded-for": "garbage, 203.0.113.7" })).toBe("203.0.113.7");
  });

  it("an OVER-counted hop value would trust a client-supplied entry (why the production count needs evidence)", async () => {
    expect(await handed(5, { "x-forwarded-for": CHAIN })).toBe("1.1.1.1");
  });

  it("malformed or port-suffixed values fall back to the socket peer instead of a bogus identity", async () => {
    const socket = await handed(0);
    expect(await handed(1, { "x-forwarded-for": "garbage" })).toBe(socket);
    expect(await handed(1, { "x-forwarded-for": "203.0.113.7:1234" })).toBe(socket);
    expect(await handed(1, { "x-forwarded-for": "" })).toBe(socket);
  });

  it("a direct request that bypassed the proxy chain gets the socket peer", async () => {
    const socket = await handed(0);
    expect(await handed(1)).toBe(socket);
  });

  it("a client-supplied copy of the private header is discarded", async () => {
    expect(
      await handed(1, { "x-forwarded-for": "203.0.113.7", [CLIENT_IP_HEADER]: "6.6.6.6" }),
    ).toBe("203.0.113.7");
    const socket = await handed(0);
    expect(await handed(0, { [CLIENT_IP_HEADER]: "6.6.6.6" })).toBe(socket);
  });

  it("IPv6 clients pass through unchanged", async () => {
    expect(await handed(1, { "x-forwarded-for": "2001:db8::1" })).toBe("2001:db8::1");
  });

  it("warns ONCE (event code only) when hops are positive but a request carries no forwarding header", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const app = buildApp(1);
    await request(app).get("/").set("x-forwarded-for", "203.0.113.7");
    expect(warn).not.toHaveBeenCalled();
    await request(app).get("/");
    await request(app).get("/");
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]![0])).toContain("AUTH_PROXY_CHAIN_MISSING");
    expect(String(warn.mock.calls[0]![0])).not.toContain("127.0.0.1");
  });
});

/**
 * M07-T05 Phase 2 — the `cf-connecting-ip` header source. Local tests show the
 * APPLICATION's handling only; they cannot prove that Cloudflare refuses
 * client-supplied values on the hosted service (verified separately there).
 */
describe("client-ip middleware: cf-connecting-ip header source (unit)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  function headerApp() {
    const app = express();
    app.set("trust proxy", 0);
    app.use(createClientIpMiddleware({ trustedProxyHops: 0, clientIpHeader: "cf-connecting-ip" }));
    app.get("/", (req: Request, res: Response) => {
      res.json({ handed: req.headers[CLIENT_IP_HEADER] ?? null });
    });
    return app;
  }

  async function fromHeader(headers: Record<string, string | string[]> = {}) {
    const response = await request(headerApp()).get("/").set(headers);
    return response.body.handed as string | null;
  }

  it.each([
    ["203.0.113.7", "203.0.113.7"],
    ["2001:db8::1", "2001:db8::1"],
    ["::ffff:203.0.113.7", "::ffff:203.0.113.7"],
  ])(
    "a single valid address %s is handed on unchanged (normalization stays with Better Auth)",
    async (value, expected) => {
      vi.spyOn(console, "warn").mockImplementation(() => {});
      expect(await fromHeader({ "cf-connecting-ip": value })).toBe(expected);
    },
  );

  it.each([
    "garbage",
    "203.0.113.7:1234",
    "203.0.113.7, 198.51.100.1",
    "203.0.113.7,198.51.100.1",
    "203.0.113.7 198.51.100.1",
    "fe80::1%eth0",
    "999.1.1.1",
    `${"1".repeat(46)}`,
  ])("a malformed or multi-value header %j falls back to the socket peer", async (value) => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const socket = await fromHeader();
    expect(socket).toMatch(/^(::ffff:)?127\.0\.0\.1$|^::1$/);
    expect(await fromHeader({ "cf-connecting-ip": value })).toBe(socket);
  });

  it("a header sent twice (duplicate lines) is rejected, even if both values are valid", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const socket = await fromHeader();
    expect(await fromHeader({ "cf-connecting-ip": ["203.0.113.7", "203.0.113.7"] })).toBe(socket);
    expect(await fromHeader({ "cf-connecting-ip": ["203.0.113.7", "198.51.100.1"] })).toBe(socket);
  });

  it("the duplicate rule itself: two header lines are rejected even when identical (headersDistinct)", () => {
    const req = (values: string[] | undefined) =>
      ({ headersDistinct: { "cf-connecting-ip": values } }) as unknown as Request;
    expect(singleAddressFromHeader(req(["203.0.113.7"]), "cf-connecting-ip")).toBe("203.0.113.7");
    expect(
      singleAddressFromHeader(req(["203.0.113.7", "203.0.113.7"]), "cf-connecting-ip"),
    ).toBeNull();
    expect(singleAddressFromHeader(req([]), "cf-connecting-ip")).toBeNull();
    expect(singleAddressFromHeader(req(undefined), "cf-connecting-ip")).toBeNull();
  });

  it("forwarding headers are never consulted: spoofed X-Forwarded-For changes nothing", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(
      await fromHeader({ "cf-connecting-ip": "203.0.113.7", "x-forwarded-for": "198.51.100.66" }),
    ).toBe("203.0.113.7");
    const socket = await fromHeader();
    expect(await fromHeader({ "x-forwarded-for": "198.51.100.66" })).toBe(socket);
  });

  it("a client-supplied copy of the private header is still discarded", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(
      await fromHeader({ "cf-connecting-ip": "203.0.113.7", [CLIENT_IP_HEADER]: "6.6.6.6" }),
    ).toBe("203.0.113.7");
    const socket = await fromHeader();
    expect(await fromHeader({ [CLIENT_IP_HEADER]: "6.6.6.6" })).toBe(socket);
  });

  it("warns ONCE, with the event code only, when the header is unavailable", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const app = headerApp();
    await request(app).get("/").set("cf-connecting-ip", "203.0.113.7");
    expect(warn).not.toHaveBeenCalled();
    await request(app).get("/").set("cf-connecting-ip", "198.51.100.1, 203.0.113.9");
    await request(app).get("/");
    expect(warn).toHaveBeenCalledTimes(1);
    const line = String(warn.mock.calls[0]![0]);
    expect(line).toContain("AUTH_CLIENT_IP_HEADER_UNAVAILABLE");
    for (const leaked of ["198.51.100.1", "203.0.113.9", "127.0.0.1"]) {
      expect(line).not.toContain(leaked);
    }
  });

  it("refuses to combine a header source with trusted forwarding hops", () => {
    expect(() =>
      createClientIpMiddleware({ trustedProxyHops: 1, clientIpHeader: "cf-connecting-ip" }),
    ).toThrow(/trustedProxyHops 0/);
  });
});

describe("AUTH_CLIENT_IP_HEADER configuration", () => {
  it("empty or unset keeps the hop-count mechanism", () => {
    expect(resolveClientIpHeader(undefined, 0)).toBeUndefined();
    expect(resolveClientIpHeader("", 3)).toBeUndefined();
  });

  it("accepts exactly cf-connecting-ip with zero hops", () => {
    expect(resolveClientIpHeader("cf-connecting-ip", 0)).toBe("cf-connecting-ip");
  });

  it.each(["CF-Connecting-IP", "x-forwarded-for", "x-real-ip", "true", " cf-connecting-ip"])(
    "rejects the unsupported value %j at startup",
    (value) => {
      expect(() => resolveClientIpHeader(value, 0)).toThrow(
        /AUTH_CLIENT_IP_HEADER must be empty or one of/,
      );
    },
  );

  it("rejects cf-connecting-ip combined with positive hops", () => {
    expect(() => resolveClientIpHeader("cf-connecting-ip", 1)).toThrow(
      /requires AUTH_TRUSTED_PROXY_HOPS=0/,
    );
  });
});
