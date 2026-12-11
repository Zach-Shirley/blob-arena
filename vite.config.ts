import { defineConfig } from 'vite';
// relative base: the same build runs at /blob-arena/, /play/blob-arena/ or anywhere else
export default defineConfig({ base: './', server: { host: '127.0.0.1', port: 5797, strictPort: true } });
