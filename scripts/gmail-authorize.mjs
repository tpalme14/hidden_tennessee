#!/usr/bin/env node
/* global process, console, Buffer, URL, URLSearchParams, AbortSignal, fetch, setTimeout, clearTimeout -- Node.js 22 built-ins; the shared ESLint config declares no Node globals for plain .mjs scripts. */
/**
 * Gmail API authorization for Hidden Tennessee password-reset mail
 * (M07-T05 Increment 1c; developer decision Z5 as amended 2026-11-28).
 *
 * Run it LOCALLY, privately, by the developer only:
 *     node scripts/gmail-authorize.mjs
 *
 * It obtains a refresh token for the dedicated Gmail account through the
 * Google "Personal mode" DESKTOP OAuth client, using the OAuth 2.0 loopback
 * flow for installed apps:
 *   - redirect to http://127.0.0.1:<random port>/ (this machine only);
 *   - PKCE (S256) and a random `state`, compared in constant time;
 *   - `access_type=offline`, `prompt=consent`, and ONLY the gmail.send scope;
 *   - the granted scope is checked to be exactly gmail.send.
 *
 * Secrets never appear on the command line, in the repository, or in full
 * on screen:
 *   - the client ID and secret come from the client JSON you downloaded from
 *     Google (its path is typed at a prompt, or set in HT_GMAIL_CLIENT_FILE),
 *     or are typed at prompts (the secret with echo off);
 *   - a client file inside this repository is refused;
 *   - the refresh token is copied to the clipboard (Windows `clip`), shown
 *     only masked, and then verified by one token renewal (no email is sent).
 *     Paste it straight into Render (GMAIL_REFRESH_TOKEN) and your password
 *     manager, then clear the clipboard.
 *
 * Re-run it to renew or recover (revoked access, password change, six months
 * unused): see DEPLOYMENT.md §11. No dependencies beyond Node.js 22.
 */
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { spawn } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath, pathToFileURL } from "node:url";

export const AUTHORIZATION_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth";
export const TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
export const GMAIL_SEND_SCOPE = "https://www.googleapis.com/auth/gmail.send";
export const CALLBACK_TIMEOUT_MS = 5 * 60_000;
export const REPOSITORY_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const base64url = (buffer) => Buffer.from(buffer).toString("base64url");

/** PKCE (RFC 7636): a 64-byte random verifier and its S256 challenge. */
export function createPkcePair() {
  const verifier = base64url(randomBytes(64));
  const challenge = base64url(createHash("sha256").update(verifier).digest());
  return { verifier, challenge };
}

/** An unguessable value tying the browser callback to this run. */
export function createState() {
  return base64url(randomBytes(32));
}

/** True when `candidate` is `directory` or inside it (case-insensitive on Windows). */
export function isInside(candidate, directory) {
  const norm = (p) =>
    process.platform === "win32" ? path.resolve(p).toLowerCase() : path.resolve(p);
  const relative = path.relative(norm(directory), norm(candidate));
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

/**
 * Reads the client ID and secret from Google's downloaded client JSON. Only
 * a Desktop ("installed") client is accepted — a web client would need a
 * registered redirect URI and is not what was created for this project.
 */
export function parseClientFile(text) {
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error("The client file is not valid JSON.");
  }
  if (json && json.web) {
    throw new Error("This is a Web application client. Use the Desktop app OAuth client.");
  }
  const installed = json && json.installed;
  if (
    !installed ||
    typeof installed.client_id !== "string" ||
    typeof installed.client_secret !== "string"
  ) {
    throw new Error(
      'Expected a Desktop OAuth client file with "installed.client_id" and "installed.client_secret".',
    );
  }
  return { clientId: installed.client_id, clientSecret: installed.client_secret };
}

export function buildAuthorizationUrl({ clientId, redirectUri, state, codeChallenge }) {
  const url = new URL(AUTHORIZATION_ENDPOINT);
  url.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: GMAIL_SEND_SCOPE,
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "false",
    state,
    code_challenge: codeChallenge,
    code_challenge_method: "S256",
  }).toString();
  return url.toString();
}

/** Constant-time comparison of two strings of possibly different length. */
export function safeEqual(a, b) {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  return left.length === right.length && timingSafeEqual(left, right);
}

/**
 * Classifies a request reaching the loopback server:
 *   { kind: "ignore" }               — not the callback (e.g. /favicon.ico); answer 404
 *   { kind: "code", code }           — the authorization code for THIS run
 *   { kind: "denied", error }        — the user declined or Google returned an error
 *   { kind: "invalid" }              — the callback without a matching state; abort the run
 */
export function classifyCallback(requestUrl, expectedState) {
  const url = new URL(requestUrl, "http://127.0.0.1");
  if (url.pathname !== "/") return { kind: "ignore" };
  const state = url.searchParams.get("state");
  if (!state || !safeEqual(state, expectedState)) return { kind: "invalid" };
  const error = url.searchParams.get("error");
  if (error) return { kind: "denied", error: /^[a-z_]{1,40}$/.test(error) ? error : "error" };
  const code = url.searchParams.get("code");
  if (!code) return { kind: "invalid" };
  return { kind: "code", code };
}

/** Exactly gmail.send — the least privilege the application needs. */
export function grantedOnlyGmailSend(scope) {
  const scopes = String(scope ?? "")
    .split(/\s+/)
    .filter(Boolean);
  return scopes.length === 1 && scopes[0] === GMAIL_SEND_SCOPE;
}

/** "1//0g…wxyz (103 characters)" — enough to recognize a token, never enough to use it. */
export function mask(secret) {
  const value = String(secret);
  return value.length <= 10
    ? "(hidden)"
    : `${value.slice(0, 4)}…${value.slice(-4)} (${value.length} characters)`;
}

async function postForm(fetchImpl, body) {
  const response = await fetchImpl(TOKEN_ENDPOINT, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: new URLSearchParams(body).toString(),
    signal: AbortSignal.timeout(30_000),
  });
  let json = {};
  try {
    json = await response.json();
  } catch {
    // Reported below by status.
  }
  return { ok: response.ok, status: response.status, json };
}

/** Exchanges the authorization code (with the PKCE verifier) for tokens. */
export async function exchangeCode(
  fetchImpl,
  { clientId, clientSecret, code, redirectUri, codeVerifier },
) {
  const { ok, status, json } = await postForm(fetchImpl, {
    client_id: clientId,
    client_secret: clientSecret,
    code,
    code_verifier: codeVerifier,
    redirect_uri: redirectUri,
    grant_type: "authorization_code",
  });
  if (!ok)
    throw new Error(`Google refused the authorization code (${safeOAuthError(json, status)}).`);
  if (!grantedOnlyGmailSend(json.scope)) {
    throw new Error(
      "Google granted a different scope than gmail.send only; the token was discarded.",
    );
  }
  if (typeof json.refresh_token !== "string" || json.refresh_token === "") {
    throw new Error(
      "Google returned no refresh token. Remove the app's access at https://myaccount.google.com/permissions, then run this script again.",
    );
  }
  return json.refresh_token;
}

/** Proves the refresh token works by renewing an access token once (no email is sent). */
export async function verifyRefreshToken(fetchImpl, { clientId, clientSecret, refreshToken }) {
  const { ok, status, json } = await postForm(fetchImpl, {
    client_id: clientId,
    client_secret: clientSecret,
    refresh_token: refreshToken,
    grant_type: "refresh_token",
  });
  if (!ok)
    throw new Error(
      `The new refresh token could not be renewed (${safeOAuthError(json, status)}).`,
    );
  if (!grantedOnlyGmailSend(json.scope))
    throw new Error("The renewed token's scope is not gmail.send only.");
}

function safeOAuthError(json, status) {
  return typeof json?.error === "string" && /^[a-z_]{1,40}$/.test(json.error)
    ? json.error
    : `HTTP ${status}`;
}

// ---------------------------------------------------------------------------
// Interactive run (not executed when imported by the tests).

function ask(question, { hidden = false } = {}) {
  return new Promise((resolve, reject) => {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
      terminal: true,
    });
    let answered = false;
    if (hidden) {
      rl._writeToOutput = (text) => {
        if (text.includes(question)) process.stdout.write(question);
      };
    }
    // Input closed without an answer (e.g. Ctrl+C, or stdin is not a terminal).
    rl.on("close", () => {
      if (!answered)
        reject(new Error("No input received; run the script in an interactive terminal."));
    });
    rl.question(question, (answer) => {
      answered = true;
      rl.close();
      if (hidden) process.stdout.write("\n");
      resolve(answer.trim());
    });
  });
}

async function readClientCredentials() {
  let file = process.env.HT_GMAIL_CLIENT_FILE?.trim();
  if (!file) {
    console.log("Client credentials: the JSON file you downloaded for the Desktop OAuth client.");
    console.log(
      "Keep it OUTSIDE this repository (for example in Documents\\HiddenTennesseeSecrets).",
    );
    file = await ask(
      "Path to the client JSON file (leave empty to type the ID and secret instead): ",
    );
  }
  if (file) {
    const resolved = path.resolve(file.replace(/^"|"$/g, ""));
    if (isInside(resolved, REPOSITORY_ROOT)) {
      throw new Error(
        "Refusing a client file inside the repository. Move it outside the project folder first.",
      );
    }
    return parseClientFile(readFileSync(resolved, "utf8"));
  }
  const clientId = await ask("Client ID: ");
  const clientSecret = await ask("Client secret (input hidden): ", { hidden: true });
  if (!clientId.endsWith(".apps.googleusercontent.com") || !clientSecret) {
    throw new Error(
      "A client ID ending in .apps.googleusercontent.com and a client secret are required.",
    );
  }
  return { clientId, clientSecret };
}

function openBrowser(url) {
  try {
    if (process.platform === "win32") {
      // No shell is involved, so the URL's "&" characters are passed intact.
      spawn("rundll32", ["url.dll,FileProtocolHandler", url], {
        detached: true,
        stdio: "ignore",
      }).unref();
    } else if (process.platform === "darwin") {
      spawn("open", [url], { detached: true, stdio: "ignore" }).unref();
    } else {
      spawn("xdg-open", [url], { detached: true, stdio: "ignore" }).unref();
    }
  } catch {
    // The URL is printed as well.
  }
}

/** Resolves with the authorization code from the first valid callback to `server`. */
export function waitForCode(server, expectedState) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error("Timed out after 5 minutes waiting for Google.")),
      CALLBACK_TIMEOUT_MS,
    );
    const page = (res, status, text) => {
      res.writeHead(status, {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store",
        "referrer-policy": "no-referrer",
      });
      res.end(`<!doctype html><meta charset="utf-8"><title>Hidden Tennessee</title><p>${text}</p>`);
    };
    server.on("request", (req, res) => {
      const remote = req.socket.remoteAddress ?? "";
      if (req.method !== "GET" || !["127.0.0.1", "::ffff:127.0.0.1", "::1"].includes(remote)) {
        return page(res, 403, "Forbidden.");
      }
      const result = classifyCallback(req.url ?? "/", expectedState);
      if (result.kind === "ignore") return page(res, 404, "Not found.");
      clearTimeout(timer);
      if (result.kind === "code") {
        page(
          res,
          200,
          "Authorization received. You can close this tab and return to the terminal.",
        );
        return resolve(result.code);
      }
      page(res, 400, "Authorization was not completed. Return to the terminal.");
      return reject(
        new Error(
          result.kind === "denied"
            ? `Google returned "${result.error}" (was access declined?).`
            : "The callback did not match this run (state mismatch); nothing was exchanged.",
        ),
      );
    });
  });
}

function copyToClipboard(text) {
  const commands =
    process.platform === "win32"
      ? [["clip", []]]
      : process.platform === "darwin"
        ? [["pbcopy", []]]
        : [
            ["wl-copy", []],
            ["xclip", ["-selection", "clipboard"]],
          ];
  return commands.reduce(
    (attempt, [command, args]) =>
      attempt.then(
        (done) =>
          done ||
          new Promise((resolve) => {
            const child = spawn(command, args, { stdio: ["pipe", "ignore", "ignore"] });
            child.on("error", () => resolve(false));
            child.on("close", (status) => resolve(status === 0));
            child.stdin.end(text);
          }),
      ),
    Promise.resolve(false),
  );
}

async function main() {
  console.log("Hidden Tennessee — Gmail API authorization (gmail.send only).\n");
  const { clientId, clientSecret } = await readClientCredentials();

  const server = http.createServer();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const redirectUri = `http://127.0.0.1:${server.address().port}/`;
  const state = createState();
  const pkce = createPkcePair();
  const url = buildAuthorizationUrl({
    clientId,
    redirectUri,
    state,
    codeChallenge: pkce.challenge,
  });

  try {
    console.log(
      '\nOpening your browser. Sign in as the DEDICATED Gmail account and allow "Send email on your behalf".',
    );
    console.log("If no browser opens, paste this address into one on THIS computer:\n");
    console.log(url, "\n");
    openBrowser(url);
    const code = await waitForCode(server, state);
    const refreshToken = await exchangeCode(fetch, {
      clientId,
      clientSecret,
      code,
      redirectUri,
      codeVerifier: pkce.verifier,
    });
    await verifyRefreshToken(fetch, { clientId, clientSecret, refreshToken });

    console.log(
      `\nSuccess: a refresh token for gmail.send was issued and renewed once: ${mask(refreshToken)}`,
    );
    console.log(`GMAIL_CLIENT_ID for Render: ${clientId}`);
    if (await copyToClipboard(refreshToken)) {
      console.log("\nThe refresh token is now on your clipboard.");
      console.log(
        "  1. Paste it into Render → hidden-tennessee → Environment → GMAIL_REFRESH_TOKEN.",
      );
      console.log("  2. Paste it into your password manager entry for this account.");
      console.log(
        "  3. Clear the clipboard (copy something else; on Windows also clear Win+V history).",
      );
    } else {
      const fallback = path.join(os.tmpdir(), `ht-gmail-refresh-token-${process.pid}.txt`);
      writeFileSync(fallback, `${refreshToken}\n`, { mode: 0o600 });
      console.log(`\nNo clipboard tool was found. The token was written to ${fallback}`);
      console.log("Copy it into Render and your password manager, then DELETE that file.");
    }
    console.log(
      "\nThe client secret is not shown; use the copy in your password manager for GMAIL_CLIENT_SECRET.",
    );
  } finally {
    server.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((error) => {
    console.error(
      `\nAuthorization failed: ${error instanceof Error ? error.message : "unexpected error"}`,
    );
    process.exitCode = 1;
  });
}
