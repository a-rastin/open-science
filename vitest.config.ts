import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/tdd/**/*-test-*.ts"],
    // spec-01-ticket-01-test-01.ts is an empty placeholder; vitest fails on files without tests.
    exclude: ["tests/tdd/spec-01-ticket-01-test-01.ts"],
  },
});
