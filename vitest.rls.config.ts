import { defineConfig } from 'vitest/config';
import { loadEnv } from 'vite';

export default defineConfig({
  test: {
    include: ['tests/rls/**/*.test.ts', 'tests/functions/**/*.test.ts'],
    env: loadEnv('test', process.cwd(), ''),
    testTimeout: 30_000,
    hookTimeout: 90_000,
    fileParallelism: false,
  },
});
