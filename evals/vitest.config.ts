import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    // The suite test solves every case on the real Prague pack.
    testTimeout: 60_000,
  },
});
