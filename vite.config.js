import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

export default defineConfig({
  plugins: [vue()],
  base: '/xuexi/',
  build: {
    rollupOptions: {
      input: {
        main: 'index.html',
        drill: 'drill/index.html',
        oral: 'oral/index.html',
        vocabulary: 'vocabulary/index.html',
        record: 'record/index.html'
      }
    }
  },
  test: {
    environment: 'jsdom',
    coverage: {
      provider: 'v8',
      reportsDirectory: './coverage',
      reporter: ['text', 'html'],
      include: ['src/**/*.{js,vue}'],
      all: true,
      thresholds: {
        lines: 100,
        functions: 100,
        branches: 100,
        statements: 100
      }
    }
  }
});
