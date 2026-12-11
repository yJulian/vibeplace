import { defineConfig } from 'vite';

export default defineConfig({
  // Relative asset paths, so the build works from any subfolder such as GitHub Pages' /vibeplace/
  base: './',
  build: {
    // Every browser with WebGPU is recent enough to run modern syntax as is
    target: 'esnext',
  },
});
