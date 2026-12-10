import { defineConfig } from 'vite';

// Static build: relative asset URLs so the output folder can be served anywhere.
// Extra dev-server hostnames come from the environment (preview host), never from a fixed list.
const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env ?? {};
const allowedHosts = (env['VITE_ALLOWED_HOSTS'] ?? '')
  .split(',')
  .map((host: string) => host.trim())
  .filter((host: string) => host.length > 0);

export default defineConfig({
  base: '/voxelfall/',
  worker: {
    format: 'es',
  },
  server: {
    host: '0.0.0.0',
    port: 3000,
    allowedHosts,
  },
  build: {
    target: 'es2022',
    assetsInlineLimit: 4096,
    sourcemap: false,
  },
});
