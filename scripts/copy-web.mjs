// Copies the zero-build web game into www/ (Capacitor's webDir). Run: npm run build:web
import { cpSync, rmSync, mkdirSync } from 'node:fs';
rmSync('www', { recursive: true, force: true });
mkdirSync('www');
for (const p of ['index.html', 'manifest.webmanifest', 'css', 'js', 'assets']) cpSync(p, `www/${p}`, { recursive: true });
console.log('www/ ready');
