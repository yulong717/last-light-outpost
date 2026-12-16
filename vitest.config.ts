import { defineConfig } from 'vitest/config';

// 純邏輯測試（tests/）：不需要瀏覽器，node 環境即可。
// 畫面／手感驗證照 CLAUDE.md 的分級走截圖與實跑，不進這裡。
export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
