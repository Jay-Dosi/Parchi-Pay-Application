import { defineConfig } from 'vitest/config';
import { resolve } from 'node:path';

export default defineConfig({
  define: {
    __DEV__: false,
  },
  resolve: {
    alias: {
      '@parchi/core': resolve(__dirname, 'packages/core/src/index.ts'),
      'expo-crypto': resolve(__dirname, 'apps/mobile/__tests__/helpers/expoMocks.ts'),
      'expo-secure-store': resolve(__dirname, 'apps/mobile/__tests__/helpers/expoMocks.ts'),
      'expo-sqlite/kv-store': resolve(__dirname, 'apps/mobile/__tests__/helpers/expoMocks.ts'),
      'expo-sqlite': resolve(__dirname, 'apps/mobile/__tests__/helpers/expoMocks.ts'),
    },
  },
  test: {
    include: [
      'packages/core/test/**/*.test.ts',
      'apps/mobile/__tests__/data/**/*.test.ts',
      'apps/mobile/__tests__/parity/**/*.test.ts',
      'apps/server/test/**/*.test.ts',
    ],
    exclude: ['**/node_modules/**', '**/dist/**', 'reference/**'],
    environment: 'node',
    testTimeout: 15000,
  },
});
