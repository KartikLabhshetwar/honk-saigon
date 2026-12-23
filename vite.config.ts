import { defineConfig } from 'vite';

const worker = 'http://localhost:8787';

export default defineConfig({ server: { proxy: { '/api': worker, '/auth': worker } } });
