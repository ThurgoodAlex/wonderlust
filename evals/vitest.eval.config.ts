import { defineConfig } from 'vitest/config';

/** `npm run eval`: run every case, then write the results table to evals/results/. */
export default defineConfig({
  test: {
    include: ['src/**/*.eval.ts'],
    testTimeout: 300_000,
  },
});
