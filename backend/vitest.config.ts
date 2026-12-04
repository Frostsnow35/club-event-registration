import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    // bcrypt cost 12 在纯 JS 实现下单次哈希约 0.3-1 秒，注册类用例需要更宽的时限。
    testTimeout: 20000,
  },
});