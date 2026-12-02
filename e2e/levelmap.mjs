// Render the whole Stage 1 tile map (+ spawn / item / checkpoint markers) to screenshots-review/v03/levelmap.png
import { chromium } from 'playwright-core';
import { writeFileSync } from 'fs';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const page = await (await browser.newContext({ viewport: { width: 800, height: 400 } })).newPage();
await page.addInitScript(() => localStorage.setItem('neonOverdriveX.save.v1', JSON.stringify({ classId: 'vagabond' })));
await page.goto('http://localhost:8765/index.html?play=1'); await page.waitForTimeout(1200);
const url = await page.evaluate(() => {
  const L = NOX.scene.level, k = 0.5, rows = 2, segW = Math.ceil(L.pxW / rows);
  const c = document.createElement('canvas'); c.width = segW * k; c.height = L.pxH * k * rows; const g = c.getContext('2d');
  for (let r = 0; r < rows; r++) {
    g.save(); g.translate(-r * segW * k, r * L.pxH * k); g.scale(k, k);
    g.fillStyle = '#123'; g.fillRect(r * segW, 0, segW, L.pxH);
    for (const ch of L.chunks) g.drawImage(ch.c, ch.x, 0);
    L.drawDynamic(g, { x: r * segW, y: 0, w: segW }, 0);
    const mark = (x, y, col, txt) => { g.fillStyle = col; g.fillRect(x - 6, y - 6, 12, 12); g.font = 'bold 16px monospace'; g.fillText(txt, x + 8, y); };
    for (const s of L.spawns) mark(s.x, s.y - 10, '#ff3355', s.type[0].toUpperCase());
    for (const z of L.locks) for (const w of z.waves) for (const s of w) mark(s.x, s.y - 10, '#ffb02b', s.type[0].toUpperCase());
    for (const i of L.items) mark(i.x, i.y, '#5dff9a', i.type === 'upgrade' ? i.id : i.type);
    L.checkpoints.forEach((cp, i) => mark(cp.x, cp.y, '#19f0ff', 'CP' + i));
    for (let x = 0; x < L.w; x += 10) { g.fillStyle = '#fff'; g.font = '14px monospace'; g.fillText(String(x), x * 24, 14); }
    g.restore();
  }
  return c.toDataURL();
});
writeFileSync('/workspace/sidescroller/screenshots-review/v03/levelmap.png', Buffer.from(url.split(',')[1], 'base64'));
await browser.close();
