import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// The app's own "@/…" imports (tsconfig.json, "paths"), so a test can load a file of the app that uses them.
export default defineConfig({ resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } } });
