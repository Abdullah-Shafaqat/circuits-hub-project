import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import esbuild from 'esbuild';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

function buildStandaloneBundle() {
  const entry = path.resolve(__dirname, 'src/main.js');
  const outfile = path.resolve(__dirname, 'app.js');
  if (!fs.existsSync(entry)) return;
  esbuild.buildSync({
    entryPoints: [entry],
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: ['es2020'],
    outfile,
  });
}

export default defineConfig(() => {
  return {
    base: './',
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'build-standalone-app-bundle',
        buildStart(): void {
          buildStandaloneBundle();
        },
        transformIndexHtml: {
          order: 'post',
          handler(html: string): string {
            return html.replace(
              /(<link\b[^>]*rel="stylesheet"[^>]*?)\s+crossorigin(?:="[^"]*")?/gi,
              '$1'
            );
          },
        },
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          buildStandaloneBundle();
          const distDir = path.resolve(__dirname, 'dist');
          const appJs = path.resolve(__dirname, 'app.js');
          if (fs.existsSync(distDir) && fs.existsSync(appJs)) {
            fs.copyFileSync(appJs, path.resolve(distDir, 'app.js'));
          }
        },
      },
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
