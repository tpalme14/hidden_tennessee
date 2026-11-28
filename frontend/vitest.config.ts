import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const SRC_DIR = fileURLToPath(new URL("./src/", import.meta.url));

/** Every CSS Module's source text, keyed by its path under src/ (forward slashes). */
function moduleCssSources(): Record<string, string> {
  const sources: Record<string, string> = {};
  for (const entry of readdirSync(SRC_DIR, { recursive: true, encoding: "utf8" })) {
    const relative = entry.replace(/\\/g, "/");
    if (relative.endsWith(".module.css")) {
      sources[relative] = readFileSync(`${SRC_DIR}${relative}`, "utf8");
    }
  }
  return sources;
}
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// Scoped explicitly to this workspace's own src/ directory so this never
// discovers backend or e2e files.
export default defineConfig({
  plugins: [react()],
  // M07-T03: the design tokens' source text for src/styles/tokens.contrast.test.ts
  // (CSS imports are blanked in unit tests, and src/ has no Node types).
  define: {
    __DESIGN_TOKENS_CSS__: JSON.stringify(
      readFileSync(fileURLToPath(new URL("./src/styles/tokens.css", import.meta.url)), "utf8"),
    ),
    // M07-T03 Increment 4: CSS Module sources for src/styles/listSemantics.test.ts.
    __MODULE_CSS_SOURCES__: JSON.stringify(moduleCssSources()),
  },
  resolve: {
    alias: {
      // vite-plugin-pwa's virtual module exists only in the real build (M06-T02
      // Increment 2); unit tests resolve it to a stub and inject fakes.
      "virtual:pwa-register": fileURLToPath(
        new URL("./src/test/pwaRegisterStub.ts", import.meta.url),
      ),
    },
  },
  test: {
    environment: "jsdom",
    include: ["src/**/*.test.{ts,tsx}"],
    exclude: ["node_modules/**", "dist/**"],
    setupFiles: ["./src/test/setup.ts"],
  },
});
