import { describe, expect, it } from "vitest";
import { resolveProductionOffFlag } from "../src/config/production-off-flag.js";
import {
  REGISTRATION_ENABLED_VARIABLE,
  resolveRegistrationEnabled,
} from "../src/config/registration.js";
import { buildAuthOptions } from "../src/auth/auth-options.js";
import { DisabledMailTransport } from "../src/mail/disabled-transport.js";
import type { PrismaClient } from "@prisma/client";

/**
 * M07-T05 Increment 1b — `REGISTRATION_ENABLED` resolution and its mapping to
 * Better Auth's built-in `disableSignUp`. Unit tests only; the HTTP behavior
 * (including direct API requests) is in registration-gate.integration.test.ts.
 */

describe("resolveRegistrationEnabled", () => {
  it("defaults to OFF in production and ON in development and test", () => {
    expect(resolveRegistrationEnabled(undefined, "production")).toBe(false);
    expect(resolveRegistrationEnabled("", "production")).toBe(false);
    expect(resolveRegistrationEnabled(undefined, "development")).toBe(true);
    expect(resolveRegistrationEnabled(undefined, "test")).toBe(true);
  });

  it.each([
    ["true", true],
    ["1", true],
    ["false", false],
    ["0", false],
  ])("respects an explicit %s in every environment", (value, expected) => {
    for (const nodeEnv of ["production", "development", "test"]) {
      expect(resolveRegistrationEnabled(value, nodeEnv)).toBe(expected);
    }
  });

  it.each(["yes", "TRUE", "on", " true"])(
    "rejects %j at startup with the variable named",
    (value) => {
      expect(() => resolveRegistrationEnabled(value, "production")).toThrow(
        `Environment variable ${REGISTRATION_ENABLED_VARIABLE} must be "true" or "false"`,
      );
    },
  );

  it("shares its parsing with the other production-off gates", () => {
    expect(resolveProductionOffFlag("X", undefined, "production")).toBe(false);
    expect(resolveProductionOffFlag("X", undefined, "development")).toBe(true);
    expect(() => resolveProductionOffFlag("X", "maybe", "test")).toThrow(/X must be/);
  });
});

describe("buildAuthOptions registration mapping", () => {
  const base = {
    prisma: {} as PrismaClient,
    baseUrl: "http://localhost:3000",
    secret: "unit-test-secret-0123456789abcdefghijklmnopqrstuvwxyz",
    trustedOrigins: [],
    rateLimitEnabled: false,
    mailTransport: new DisabledMailTransport(),
  };

  it("maps registrationEnabled=false to disableSignUp=true, leaving email/password sign-in enabled", () => {
    const options = buildAuthOptions({ ...base, registrationEnabled: false });
    expect(options.emailAndPassword.disableSignUp).toBe(true);
    expect(options.emailAndPassword.enabled).toBe(true);
  });

  it("maps registrationEnabled=true to disableSignUp=false", () => {
    const options = buildAuthOptions({ ...base, registrationEnabled: true });
    expect(options.emailAndPassword.disableSignUp).toBe(false);
  });
});
