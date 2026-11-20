import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // 默认按站点根目录部署；子路径部署时设置 VITE_BASE=/subpath/ 或 VITE_BASE=./
  base: process.env.VITE_BASE ?? '/',
  plugins: [react()],
  server: {
    port: 5173,
    open: false,
  },
  test: {
    environment: 'node',
    globals: true,
    include: ['src/tests/**/*.test.ts', 'src/tests/**/*.test.tsx'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      reportsDirectory: 'coverage',
      clean: false,
      include: ['src/engine/**/*.ts', 'src/config/validator.ts'],
      exclude: ['src/engine/types.ts'],
      thresholds: {
        'src/engine/**': { lines: 85 },
        'src/config/validator.ts': { lines: 90 },
        'src/engine/evaluation.ts': { lines: 90 },
      },
    },
  },
});
