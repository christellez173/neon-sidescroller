/**
 * main.js — boot: DPR-aware canvas, fixed-timestep loop (60 Hz sim, render at display rate),
 * scene switching, fullscreen/orientation helpers for Android.
 */
import { VIEW_H, STEP, MAX_STEPS } from './config.js';
import { Input } from './input.js';
import { loadSave } from './save.js';
import { GameScene } from './game.js';
import { StageSelectScene } from './stageselect.js';
import { unlockAudio } from './audio.js';
import * as music from './music.js';
import { CreditsScene } from './credits.js';
import { loadSprite } from './sprites.js';
import { loadBeamVfx } from './beamvfx.js';
import { loadAtlas } from './esprites.js';
import { ClassSelectScene } from './classselect.js';
import { CLASSES } from './classes.js';

class App {
  constructor() {
    this.canvas = document.getElementById('game');
    this.ctx = this.canvas.getContext('2d', { alpha: false, desynchronized: true });
    this.input = new Input(this.canvas);
    this.save = loadSave();
    this.music = music;
    music.applySettings(this.save);
    this.viewW = 640; this.scale = 1; this.dpr = 1;
    this.input.onAnyGesture = () => this._gesture();
    window.addEventListener('resize', () => this.resize());
    window.addEventListener('orientationchange', () => setTimeout(() => this.resize(), 150));
    document.addEventListener('visibilitychange', () => { if (document.hidden) { this.input.releaseAll(); if (this.scene && this.scene.sub === 'play') { this.scene.sub = 'paused'; this.input.mode = 'menu'; } } this.last = performance.now(); });
    this.resize();
    const params = new URLSearchParams(location.search);
    const stageParam = params.get('stage') || (params.get('play') === '2' || params.get('boss') === '2' ? 'yard' : 'foundry');
    if (params.has('boss')) this.startStage(stageParam, { startAtBoss: true });
    else if (params.has('play')) this.startStage(stageParam);
    else if (!this.save.classId) this.toClassSelect(false);   // first launch: pick a class
    else this.toStageSelect();
    this.acc = 0; this.last = performance.now(); this.fps = 60; this.showFps = params.has('fps');
    requestAnimationFrame((t) => this.frame(t));
  }
  _gesture() {
    unlockAudio();
    music.applySettings(this.save);
    music.preload();
    if (this._fsTried || !this.input.touchVisible) return;
    this._fsTried = true;
    const el = document.documentElement;
    try { const r = el.requestFullscreen && el.requestFullscreen({ navigationUI: 'hide' }); r && r.then(() => screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape').catch(() => {})).catch(() => {}); } catch (e) {}
  }
  /** Size the backing store to CSS size * devicePixelRatio; world is VIEW_H virtual px tall. */
  resize() {
    const cssW = window.innerWidth, cssH = window.innerHeight;
    this.dpr = Math.min(window.devicePixelRatio || 1, 3);
    this.canvas.style.width = cssW + 'px'; this.canvas.style.height = cssH + 'px';
    this.canvas.width = Math.round(cssW * this.dpr); this.canvas.height = Math.round(cssH * this.dpr);
    this.scale = cssH / VIEW_H; this.viewW = cssW / this.scale;
    this.cssW = cssW; this.cssH = cssH;
    this.input.layout(cssW, cssH);
    this.ctx.imageSmoothingEnabled = false;
  }
  toVirtual(p) { return { x: p.x / this.scale, y: p.y / this.scale }; }
  setScene(s) {
    const leaving = this.scene && this.scene instanceof GameScene;
    const entering = s instanceof GameScene;
    if (leaving && !entering) music.stop();
    this.scene = s; s.enter && s.enter();
  }
  toClassSelect(canBack = true) { this.setScene(new ClassSelectScene(this, canBack)); }
  toStageSelect() { this.setScene(new StageSelectScene(this)); }
  toCredits() { this.setScene(new CreditsScene(this)); }
  startStage(id, opts = {}) { this.setScene(new GameScene(this, { ...opts, stage: id })); }

  frame(now) {
    let dt = (now - this.last) / 1000; this.last = now;
    if (dt > 0.25) dt = 0.25;
    this.fps += ((1 / Math.max(dt, 1e-3)) - this.fps) * 0.05;
    this.acc += dt;
    let steps = 0;
    requestAnimationFrame((t) => this.frame(t));   // schedule first so one bad frame can't kill the loop
    while (this.acc >= STEP && steps < MAX_STEPS) { this.scene.update(STEP); this.acc -= STEP; steps++; }
    if (steps === MAX_STEPS) this.acc = 0;
    const ctx = this.ctx, k = this.scale * this.dpr;
    ctx.setTransform(k, 0, 0, k, 0, 0); ctx.imageSmoothingEnabled = false;
    this.scene.render(ctx, this.viewW);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.input.drawTouch(ctx);
    if (this.showFps) { ctx.fillStyle = '#5dff9a'; ctx.font = '12px monospace'; ctx.textAlign = 'left'; ctx.fillText(this.fps.toFixed(0) + ' fps', 8, this.cssH - 8); }
  }
}

window.addEventListener('error', (e) => { const d = document.getElementById('err'); if (d) { d.style.display = 'block'; d.textContent = 'Error: ' + e.message; } });
// Sprites load async; the game starts immediately and swaps from the procedural hero when the atlas is ready.
for (const c of new Set(CLASSES.map((k) => k.sprite))) loadSprite(c);
loadBeamVfx();
loadAtlas('enemies', 'assets/sprites/enemies/enemies.json');
loadAtlas('city', 'assets/bg/city/city.json');
loadAtlas('bosses', 'assets/sprites/bosses/bosses.json');
loadAtlas('colossus', 'assets/sprites/bosses/colossus.json');
loadAtlas('yard', 'assets/bg/yard/yard.json');
loadAtlas('furnace', 'assets/bg/furnace/furnace.json');
window.NOX = new App();
