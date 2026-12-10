import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  plugins: [react()],
  resolve: {
    // Fachlogik wird mit dem Server geteilt, nicht kopiert.
    alias: { '@domain': fileURLToPath(new URL('../server/src/domain', import.meta.url)) },
  },
  // Plotly.js allein ist rund 4,6 MB groß; für das lokale Werkzeug in Kauf genommen.
  build: { chunkSizeWarningLimit: 6000 },
  server: {
    port: 5210,
    proxy: { '/api': 'http://127.0.0.1:3210' },
  },
});
