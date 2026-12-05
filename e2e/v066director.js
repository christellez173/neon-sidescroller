// Demo "director" for e2e/v066video.mjs (browser-side, no module): drives the player through set pieces that show the Colossus
// hunting — waits for it to cross the hall, fights with the rules-aware bot (e2e/colossusbot.js), then climbs the left
// conveyor -> pipe bracket -> 216 px gantry and camps there so the Colossus VAULTS up after it. Call dir.tick() once per frame.
window.makeDirector = function (g, bot) {
  const inp = NOX.input, p = g.player, T = 24;
  const keys = (d) => { inp.keys.left = d < 0; inp.keys.right = d > 0; };
  let jumpHold = 0;
  const jump = () => { inp._press('jump'); jumpHold = 16; };
  const feet = () => p.y + p.h, cx = () => p.x + p.w / 2;
  const on = (y) => p.onGround && Math.abs(feet() - y) < 2;
  // climb waypoints (left side): [stand-at x, on surface y, jump direction, next surface y]
  const FLOOR = g.level.arena.floorY, CONV = 18 * T, BRK = 15 * T, GAN = 12 * T;
  const dir = { mode: 'bot', t: 0, log: [] };
  dir.set = (m) => { dir.mode = m; dir.t = 0; dir.log.push(m + '@' + g.runTime.toFixed(1)); inp.releaseAll && inp.releaseAll(); keys(0); };
  const goto = (x, tol = 4) => { const d = x - cx(); keys(Math.abs(d) > tol ? Math.sign(d) : 0); return Math.abs(d) <= tol; };
  dir.tick = () => {
    dir.t += 1 / 60;
    if (jumpHold > 0 && --jumpHold === 0) inp._release('jump');
    if (dir.mode === 'bot') { bot.tick(); return; }
    if (dir.mode === 'wait') { keys(0); return; }
    if (dir.mode === 'climb') {
      if (jumpHold > 0 || !p.onGround) return;               // mid-jump: keep the held direction
      if (on(GAN)) { goto(10236, 10); dir.camping = true; return; }
      if (on(BRK)) { if (goto(10306, 3)) { keys(-1); jump(); } return; }               // bracket -> gantry (left, up)
      if (on(CONV)) { if (goto(10258, 3)) { keys(1); jump(); } return; }               // conveyor -> bracket (right, up)
      if (on(FLOOR)) { if (goto(10292, 3)) { keys(-1); jump(); } return; }             // floor -> conveyor (left, up)
      return;
    }
    if (dir.mode === 'cross') {                                 // dash-jump the MELTDOWN slag pit (192 px) to the far lip
      const F = g.arenaFx, mid = (F.pitX0 + F.pitX1) / 2;
      if (dir.side == null) dir.side = cx() < mid ? 1 : -1;
      const far = dir.side > 0 ? cx() > F.pitX1 + 6 : cx() < F.pitX0 - 6;
      if (far && p.onGround) { inp._release('dash'); dir.side = null; dir.set('bot'); return; }
      if (!p.onGround || jumpHold > 0) { keys(dir.side); return; }
      const lip = dir.side > 0 ? F.pitX0 - 10 : F.pitX1 + 10;
      if (dir.side > 0 ? cx() < lip - 70 : cx() > lip + 70) { keys(dir.side); return; }   // run up
      if (dir.side > 0 ? cx() > lip - 70 && cx() < lip - 40 : cx() < lip + 70 && cx() > lip + 40) { keys(dir.side); if (p.state !== 'DASH') inp._press('dash'); return; }
      if (p.state === 'DASH' || (dir.side > 0 ? cx() >= lip - 40 : cx() <= lip + 40)) { keys(dir.side); jump(); return; }
      keys(-dir.side); return;                                  // too close: back off for a run-up
    }
    if (dir.mode === 'camp') { if (!p.onGround) return; if (on(GAN)) { goto(10236, 10); return; } dir.set('bot'); }
  };
  return dir;
};
