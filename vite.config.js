import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

// `vite build` → dist/ (served by the Express server, API mode)
// `vite build --mode artifact` → dist-artifact/index.html (single self-contained file; data bundled; storage = Claude artifact db/localStorage; AI = artifact sample capability)
export default defineConfig(({ mode }) => ({
  root: 'web',
  plugins: [react(), ...(mode === 'artifact' ? [viteSingleFile()] : [])],
  define: { __ARTIFACT__: JSON.stringify(mode === 'artifact') },
  build: { outDir: mode === 'artifact' ? '../dist-artifact' : '../dist', emptyOutDir: true, chunkSizeWarningLimit: 4000 },
  server: { proxy: { '/api': 'http://localhost:8787' } },
}));
