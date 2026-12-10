import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

/** Unit tests for services and helpers (database, Cloudinary and mail are mocked in each test). */
export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      // Next's guard against importing server code in the browser; meaningless under Node tests.
      "server-only": fileURLToPath(new URL("./tests/support/empty.ts", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    restoreMocks: true,
  },
});
