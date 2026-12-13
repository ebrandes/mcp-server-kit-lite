import { defineConfig } from 'vitest/config';

/** Test runner config: Node environment, every suite under `tests/`. */
export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
