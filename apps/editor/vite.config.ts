import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    rolldownOptions: {
      input: ['index.html', 'renderer.html'].map(file => resolve(import.meta.dirname, file)),
    },
  },
});
