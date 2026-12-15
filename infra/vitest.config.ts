import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts', 'lib/**/*.test.ts'],
    // Synthesizing the whole stack takes a few seconds.
    testTimeout: 30_000,
  },
});
