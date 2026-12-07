/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';

export default defineConfig({
  base: '/lomitz/',
  plugins: [svelte()],
  test: { include: ['src/**/*.test.ts'] },
});
