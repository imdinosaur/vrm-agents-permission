import { defineConfig } from 'vitest/config';

export default defineConfig({
  build: { chunkSizeWarningLimit: 2000 }, // 檔案都在這台電腦上，不用在意大小
  test: { include: ['test/**/*.test.ts'] },
});
