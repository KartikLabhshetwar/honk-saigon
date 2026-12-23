import { defineConfig } from 'vite';

const worker = 'http://localhost:8787';

export default defineConfig({ server: { host: '127.0.0.1', proxy: { '/api': worker, '/auth': worker } } });
