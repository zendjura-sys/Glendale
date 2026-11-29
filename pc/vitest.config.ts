import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

// Модульні тести ПК-програми (npm test): чиста логіка Main і рендерера, без Electron і мережі.
export default defineConfig({
    resolve: { alias: { '@': resolve('src/renderer/src') } },
    esbuild: { jsx: 'automatic' },
    test: { include: ['test/**/*.test.{ts,tsx}'], environment: 'node', setupFiles: ['test/setup.ts'] },
});
