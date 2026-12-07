import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // Load VITE_* variables from the repository root .env
  envDir: '..',
  // Relative asset paths so the same build works at a domain root (Vercel) and
  // under a project path (GitHub Pages, /Paygate-Fork/). Routing is hash-based,
  // so no server rewrite rules are needed either way.
  base: './',
});
