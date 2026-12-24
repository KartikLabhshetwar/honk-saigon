import { defineConfig, type Plugin } from 'vite';

const worker = 'http://localhost:8787';

/** Writes out the ratios that the minifier shortens to a single number, which older browsers do not understand. */
const ratios: Plugin = {
  name: 'ratios',
  generateBundle(_, bundle) {
    for (const file of Object.values(bundle))
      if (file.type === 'asset' && file.fileName.endsWith('.css')) file.source = String(file.source).replace(/(aspect-ratio:\d+)\)/g, '$1/1)');
  },
};

export default defineConfig({
  plugins: [ratios],
  build: { target: ['chrome94', 'edge94', 'firefox100', 'safari15.4', 'ios15.4'] },
  server: { host: '127.0.0.1', proxy: { '/api': worker, '/auth': worker } },
});
