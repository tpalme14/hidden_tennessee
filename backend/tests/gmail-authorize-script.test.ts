import { createHash } from "node:crypto";
import http from "node:http";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
// The developer's local authorization script (plain Node ESM, no dependencies).
import {
  GMAIL_SEND_SCOPE,
  REPOSITORY_ROOT,
  TOKEN_ENDPOINT,
  buildAuthorizationUrl,
  classifyCallback,
  createPkcePair,
  createState,
  exchangeCode,
  grantedOnlyGmailSend,
  isInside,
  mask,
  parseClientFile,
  verifyRefreshToken,
  waitForCode,
} from "../../scripts/gmail-authorize.mjs";

/**
 * M07-T05 Increment 1c — scripts/gmail-authorize.mjs. Synthetic values and a
 * fake token endpoint only: no browser, no Google account, no network beyond
 * a loopback server on 127.0.0.1.
 */

const CLIENT_ID = "synthetic.apps.googleusercontent.com";
const CLIENT_SECRET = "GOCSPX-synthetic";

describe("PKCE, state, and the authorization request", () => {
  it("creates an RFC 7636 S256 pair from 64 random bytes", () => {
    const { verifier, challenge } = createPkcePair();
    expect(verifier).toMatch(/^[A-Za-z0-9_-]{43,128}$/);
    expect(challenge).toBe(createHash("sha256").update(verifier).digest("base64url"));
    expect(createPkcePair().verifier).not.toBe(verifier);
  });

  it("creates an unguessable state per run", () => {
    const state = createState();
    expect(state).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(createState()).not.toBe(state);
  });

  it("requests offline access to gmail.send only, with PKCE S256, state, and a loopback redirect", () => {
    const url = new URL(
      buildAuthorizationUrl({
        clientId: CLIENT_ID,
        redirectUri: "http://127.0.0.1:54321/",
        state: "s",
        codeChallenge: "c",
      }),
    );
    expect(url.origin + url.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: CLIENT_ID,
      redirect_uri: "http://127.0.0.1:54321/",
      response_type: "code",
      scope: GMAIL_SEND_SCOPE,
      access_type: "offline",
      prompt: "consent",
      include_granted_scopes: "false",
      state: "s",
      code_challenge: "c",
      code_challenge_method: "S256",
    });
    expect(url.toString()).not.toContain(CLIENT_SECRET);
  });
});

describe("client credentials", () => {
  it("reads a Desktop (installed) client file", () => {
    expect(
      parseClientFile(
        JSON.stringify({ installed: { client_id: CLIENT_ID, client_secret: CLIENT_SECRET } }),
      ),
    ).toEqual({ clientId: CLIENT_ID, clientSecret: CLIENT_SECRET });
  });

  it.each([
    [JSON.stringify({ web: { client_id: "x", client_secret: "y" } }), /Desktop app/],
    [JSON.stringify({ installed: { client_id: "x" } }), /installed\.client_secret/],
    ["not json", /not valid JSON/],
  ])("rejects %s", (text, message) => {
    expect(() => parseClientFile(text)).toThrow(message);
  });

  it("treats paths inside the repository as inside (so a client file there is refused)", () => {
    expect(isInside(path.join(REPOSITORY_ROOT, "client_secret.json"), REPOSITORY_ROOT)).toBe(true);
    expect(isInside(path.join(REPOSITORY_ROOT, "backend", "x.json"), REPOSITORY_ROOT)).toBe(true);
    expect(isInside(path.join(REPOSITORY_ROOT, "..", "secrets", "x.json"), REPOSITORY_ROOT)).toBe(
      false,
    );
  });

  it("masks secrets so they are recognizable but unusable", () => {
    const token = "1//0gAbCdEfGhIjKlMnOpQrStUvWxYz";
    expect(mask(token)).toBe(`1//0…WxYz (${token.length} characters)`);
    expect(mask(token)).not.toContain("AbCdEf");
    expect(mask("short")).toBe("(hidden)");
  });
});

describe("the loopback callback", () => {
  it.each([
    ["/favicon.ico", { kind: "ignore" }],
    ["/?code=abc&state=expected", { kind: "code", code: "abc" }],
    ["/?code=abc&state=forged", { kind: "invalid" }],
    ["/?code=abc", { kind: "invalid" }],
    ["/?state=expected", { kind: "invalid" }],
    ["/?error=access_denied&state=expected", { kind: "denied", error: "access_denied" }],
    ["/?error=<script>&state=expected", { kind: "denied", error: "error" }],
    ["/?error=access_denied&state=forged", { kind: "invalid" }],
  ])("%s is %j", (url, expected) => {
    expect(classifyCallback(url, "expected")).toEqual(expected);
  });

  const servers: http.Server[] = [];
  afterEach(() => {
    for (const server of servers.splice(0)) server.close();
  });

  async function loopback() {
    const server = http.createServer();
    servers.push(server);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    return { server, origin: `http://127.0.0.1:${(server.address() as { port: number }).port}` };
  }

  it("a real loopback server ignores unrelated requests and resolves with the code for this run only", async () => {
    const { server, origin } = await loopback();
    const waiting = waitForCode(server, "expected-state");
    expect((await fetch(`${origin}/favicon.ico`)).status).toBe(404);
    const callback = await fetch(`${origin}/?code=the-code&state=expected-state`);
    expect(callback.status).toBe(200);
    expect(callback.headers.get("cache-control")).toBe("no-store");
    expect(callback.headers.get("referrer-policy")).toBe("no-referrer");
    expect(await callback.text()).not.toContain("the-code");
    await expect(waiting).resolves.toBe("the-code");
  });

  it("a forged state aborts the run without exchanging anything", async () => {
    const { server, origin } = await loopback();
    const waiting = waitForCode(server, "expected-state");
    const outcome = expect(waiting).rejects.toThrow(/state mismatch/);
    expect((await fetch(`${origin}/?code=stolen&state=other`)).status).toBe(400);
    await outcome;
  });

  it("a declined consent is reported", async () => {
    const { server, origin } = await loopback();
    const waiting = waitForCode(server, "s");
    const outcome = expect(waiting).rejects.toThrow(/access_denied/);
    await fetch(`${origin}/?error=access_denied&state=s`);
    await outcome;
  });
});

describe("token endpoint calls", () => {
  function fakeTokenEndpoint(status: number, body: unknown) {
    const calls: { url: string; form: Record<string, string> }[] = [];
    const fetchImpl = async (url: string, init: { body: string }) => {
      calls.push({ url, form: Object.fromEntries(new URLSearchParams(init.body)) });
      return { ok: status < 300, status, json: async () => body };
    };
    return { fetchImpl, calls };
  }
  const exchange = {
    clientId: CLIENT_ID,
    clientSecret: CLIENT_SECRET,
    code: "the-code",
    redirectUri: "http://127.0.0.1:5000/",
    codeVerifier: "the-verifier",
  };

  it("exchanges the code with the PKCE verifier and returns the refresh token", async () => {
    const { fetchImpl, calls } = fakeTokenEndpoint(200, {
      access_token: "a",
      refresh_token: "1//refresh",
      scope: GMAIL_SEND_SCOPE,
    });
    await expect(exchangeCode(fetchImpl, exchange)).resolves.toBe("1//refresh");
    expect(calls[0]).toEqual({
      url: TOKEN_ENDPOINT,
      form: {
        client_id: CLIENT_ID,
        client_secret: CLIENT_SECRET,
        code: "the-code",
        code_verifier: "the-verifier",
        redirect_uri: "http://127.0.0.1:5000/",
        grant_type: "authorization_code",
      },
    });
  });

  it.each([
    [200, { refresh_token: "r", scope: `${GMAIL_SEND_SCOPE} openid` }, /different scope/],
    [200, { access_token: "a", scope: GMAIL_SEND_SCOPE }, /no refresh token/],
    [
      400,
      { error: "invalid_grant", error_description: "Bad Request secret-detail" },
      /invalid_grant/,
    ],
    [500, {}, /HTTP 500/],
  ])("refuses a %s response %j", async (status, body, message) => {
    const { fetchImpl } = fakeTokenEndpoint(status, body);
    const error = await exchangeCode(fetchImpl, exchange).catch((e: Error) => e);
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toMatch(message);
    expect((error as Error).message).not.toContain("secret-detail");
  });

  it("verifies a new refresh token by one renewal limited to gmail.send", async () => {
    const ok = fakeTokenEndpoint(200, { access_token: "a", scope: GMAIL_SEND_SCOPE });
    await verifyRefreshToken(ok.fetchImpl, {
      clientId: CLIENT_ID,
      clientSecret: CLIENT_SECRET,
      refreshToken: "1//r",
    });
    expect(ok.calls[0]!.form.grant_type).toBe("refresh_token");
    const broad = fakeTokenEndpoint(200, { access_token: "a", scope: "openid" });
    await expect(
      verifyRefreshToken(broad.fetchImpl, {
        clientId: CLIENT_ID,
        clientSecret: CLIENT_SECRET,
        refreshToken: "1//r",
      }),
    ).rejects.toThrow(/gmail\.send only/);
  });

  it("grantedOnlyGmailSend accepts exactly the one scope", () => {
    expect(grantedOnlyGmailSend(GMAIL_SEND_SCOPE)).toBe(true);
    expect(grantedOnlyGmailSend(` ${GMAIL_SEND_SCOPE} `)).toBe(true);
    expect(grantedOnlyGmailSend(undefined)).toBe(false);
    expect(grantedOnlyGmailSend(`${GMAIL_SEND_SCOPE} https://mail.google.com/`)).toBe(false);
  });
});
