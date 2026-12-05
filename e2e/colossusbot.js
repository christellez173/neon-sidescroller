// Scrap Colossus "perfect play" bot (browser-side, no module). Used by e2e/bosssim.mjs (balance sim) and e2e/v064video.mjs (demo recording).
// Call bot.tick() exactly once before every g.update(). `cfg.sigma` = dash-timing error (s, gaussian), `cfg.miss` = chance to ignore a strike.
// Rules it plays: stand ~30 px outside each telegraphed strike, dash INTO it on the beat (perfect dodge -> vent), then punish; jump shockwaves/cars;
// avoid slag markers + molten pools; lean away from the magnet; swat scrap drones; chip with the blaster while the armour is sealed.
window.makeColossusBot = function (g, cfg, res) {
  const inp = NOX.input, p = g.player, A = g.level.arena;
  const sched = []; let step = 0;
  const press = (a, hold = 2) => { inp._press(a); sched.push([step + hold, a]); };
  const setMove = (d) => { inp.keys.left = d < 0; inp.keys.right = d > 0; };
  const overlap = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  const center = (e) => ({ x: e.x + e.w / 2, y: e.y + e.h / 2 });
  const gauss = () => { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
  let passT = -9, passDir = 0, dashedKey = null, lastDash = -9, strikeKey = null, jit = 0, skip = false, swingT = 0, jumpT = 0, shootT = 0;
  const reach = 52 * p.st.reach + 6;
  res = res || {};
  const tStrike = (b) => {
    const a = b.act; if (!a || !a.s) return null; const s = a.s, nx = a.steps[a.i + 1], c = center(b);
    if (s.air && b.vy > 0) { const hgt = b.floorY - (b.y + b.h); const tt = (-b.vy + Math.sqrt(b.vy * b.vy + 2 * 1250 * Math.max(0, hgt))) / 1250; if (nx && nx.hit) return { tts: tt, h: nx.hit, cx: c.x + b.vx * tt, f: b.facing, key: a.name + a.i }; return null; }
    if (nx && nx.hit && !s.rec && typeof s.d === 'number') return { tts: s.d / b.speed - a.t, h: nx.hit, cx: c.x, f: b.facing, key: a.name + a.i + (s.hold ? 'h' : '') + b.stats.holds };
    return null;
  };
  // Furnace Hall hazard reading, shared by the fight and the roar (transform) beats
  const hazards = (move, pc, toward, side, wantDash, jumpT, calm = false) => {
    const F = g.arenaFx, o = { move, dash: wantDash, jump: false, hit: false };
    if (!F || !F.active || cfg.nohaz) return o;
    // a column is "hot" if it is erupting or will within ~0.45 s (the tell is 0.8-1.0 s, so there is time to finish a dodge first)
    const hot = [], soon = (q) => q.st === 'fire' || q.st === 'pour' || (q.st === 'warn' && (calm || q.t < 0.3));
    for (const v of F.vents) if (soon(v)) hot.push([v.x, 34]);
    if (F.phase >= 2 && soon(F.pour)) hot.push([F.ladle.x + F.ladle.w / 2, 30]);
    if (F.collapse.st === 'open') for (const q of F.geysers) if (soon(q)) hot.push([q.x, 32]);
    if (F.collapse.st === 'warn' || F.collapse.st === 'drop') hot.push([(F.pitX0 + F.pitX1) / 2, (F.pitX1 - F.pitX0) / 2 + 14]);
    for (const [hx, hw] of hot) if (Math.abs(pc.x - hx) < hw) {
      let esc = Math.sign(pc.x - hx) || -side;
      if (pc.x + esc * (hw + 10) < A.x0 + 10 || pc.x + esc * (hw + 10) > A.x1 - 10) esc = -esc;
      if (o.dash && esc === toward) continue;     // the DING dash carries us out of it anyway
      o.move = esc; o.hit = true;
    }
    for (const [hx, hw] of hot) { const nx = pc.x + o.move * 14; if (o.move && Math.abs(nx - hx) < hw && Math.abs(pc.x - hx) >= hw) o.move = 0; }
    if (F.pitOpen) {
      const l = F.pitX0, r = F.pitX1;
      if (pc.x > l - 4 && pc.x < r + 4 && pc.y + p.h > F.floorY - 2) { o.move = pc.x - l < r - pc.x ? -1 : 1; if (p.onGround && jumpT <= 0) o.jump = true; }
      else if (pc.x <= l && o.move > 0 && pc.x + p.w / 2 + 10 > l) o.move = 0;
      else if (pc.x >= r && o.move < 0 && pc.x - p.w / 2 - 10 < r) o.move = 0;
      if (o.dash) { const e2 = pc.x + toward * 95; if (e2 > l - 6 && e2 < r + 6) o.dash = false; }
    }
    // a dash only takes ~0.25 s: it may cross a column that won't erupt before it's through
    const fireNow = []; for (const v of F.vents) if (v.st === 'fire' || (v.st === 'warn' && v.t < 0.28)) fireNow.push([v.x, 30]);
    if (F.phase >= 2 && (F.pour.st === 'pour' || (F.pour.st === 'warn' && F.pour.t < 0.28))) fireNow.push([F.ladle.x + F.ladle.w / 2, 26]);
    if (o.dash) for (const [hx, hw] of fireNow) { const a = Math.min(pc.x, pc.x + toward * 90), b2 = Math.max(pc.x, pc.x + toward * 90); if (b2 > hx - hw && a < hx + hw) o.dash = false; }
    return o;
  };
  return {
    tick() {
      for (let i = sched.length - 1; i >= 0; i--) if (sched[i][0] <= step) { inp._release(sched[i][1]); sched.splice(i, 1); }
      step++;
      const b = g.boss; if (!b || g.sub !== 'play' || !p.alive) return;
      if (b.state === 'transform') {   // roar beat: back off out of body-contact range (and off the doomed MELTDOWN floor)
        const c0 = center(b), pc0 = center(p), F0 = g.arenaFx; let mv = Math.abs(pc0.x - c0.x) < 150 ? Math.sign(pc0.x - c0.x) || 1 : 0;
        if (pc0.x + mv * 30 < A.x0 + 12 || pc0.x + mv * 30 > A.x1 - 12) mv = 0;
        if (F0 && F0.collapse.st !== 'intact' && pc0.x > F0.pitX0 - 14 && pc0.x < F0.pitX1 + 14) mv = pc0.x - F0.pitX0 < F0.pitX1 - pc0.x ? -1 : 1;
        const hz = hazards(mv, pc0, Math.sign(c0.x - pc0.x) || 1, Math.sign(pc0.x - c0.x) || 1, false, jumpT, true); setMove(hz.move); if (hz.jump) { press('jump', 9); jumpT = 40; } if (jumpT > 0) jumpT--; return;
      }
      if (b.state !== 'fight') return;
      const T = b.tun;
    const c = center(b), pc = center(p), now = g.runTime, dx = pc.x - c.x, adx = Math.abs(dx), side = dx >= 0 ? 1 : -1;
    const ex = b.exposure(), st = tStrike(b), ph = b.ph;
    let move = 0, wantDash = false, wantJump = false, wantSword = false, wantShoot = false;
    const toward = -side;
    const stam = p.stamina;
    const canDash = p.dashCd <= 0 && stam >= 20 && p.state !== 'DASH' && p.state !== 'AIR_DASH';
    // ---- projectile avoidance (ground waves, thrown cars, debris, flames)
    let threat = false;
    for (const pr of g.projectiles) {
      if (pr.team !== 'enemy' || !pr.alive) continue;
      const ddx = pr.x - pc.x, appr = Math.sign(pr.vx) === -Math.sign(ddx) || pr.vx === 0;
      if (pr.kind === 'car' && pr.grav) {
        // v0.6.6 cars are aimed lobs: find where it comes down to our height and step away from that spot
        const qa = 0.5 * pr.grav, qb = pr.vy, qc = pr.y - pc.y, disc = qb * qb - 4 * qa * qc;
        if (disc >= 0) {
          const tImp = (-qb + Math.sqrt(disc)) / (2 * qa), ix = pr.x + pr.vx * tImp;
          if (tImp > -0.05 && tImp < 1.1 && Math.abs(ix - pc.x) < 44) { threat = true; move = Math.sign(pc.x - ix) || -Math.sign(pr.vx) || 1; if (pc.x + move * 40 < A.x0 + 10 || pc.x + move * 40 > A.x1 - 10) move = -move; }
        }
        continue;
      }
      if (['wave', 'car', 'debris'].includes(pr.kind) && Math.abs(ddx) < 100 && appr && Math.abs(pr.y - pc.y) < 60) { threat = true; if (p.onGround && jumpT <= 0) wantJump = true; }
      if (pr.kind === 'slag' && Math.abs(ddx) < 34 && pr.y < pc.y) { threat = true; move = Math.sign(-ddx || 1); }
      if (pr.kind === 'flame' && Math.abs(ddx) < 50 && Math.abs(pr.y - pc.y) < 40 && p.onGround && jumpT <= 0) { wantJump = true; threat = true; }
    }
    for (const q of b.pools) if (Math.abs(q.x - pc.x) < 40 && p.onGround) { move = Math.sign(pc.x - q.x || 1); threat = true; }
    for (const m of b.markers) if (Math.abs(m.x - pc.x) < 34) { move = Math.sign(pc.x - m.x || 1); threat = true; }
    // ---- scrap drones (phase 3): swat them when there is no strike coming
    let drone = null, dd = 1e9;
    for (const e of g.enemies) if (e.alive && e.scrapDrone) { const d = Math.abs(center(e).x - pc.x); if (d < dd) { dd = d; drone = e; } }
    // ---- magnet: lean away from the pull the whole time it is active
    const mag = b.act && b.act.name === 'magnet' && !(b.act.s.rec && b.act.t > 0.3);
    // ---- v0.6.6 the Colossus hunts you into corners: use a VENT to slip past it to the open side (no body contact while vented)
    const F1 = g.arenaFx, seg = F1 && F1.pitOpen ? (pc.x < F1.pitX0 ? [A.x0, F1.pitX0] : [F1.pitX1, A.x1]) : [A.x0, A.x1];
    const roomBehind = toward > 0 ? pc.x - seg[0] : seg[1] - pc.x, roomAhead = toward > 0 ? seg[1] - c.x : c.x - seg[0];
    if (ex === 'vent' && roomBehind < 120 && roomAhead > 170 && b.stagger < 0.7 && passT < now) { passT = now + 0.9; passDir = toward; }
    const passing = passT > now && (ex === 'vent' || (b.contactGrace || 0) > 0) && Math.sign(pc.x - c.x) !== passDir * 1 || (passT > now && Math.abs(pc.x - c.x) < 70);
    // ---- planned strike: stand just outside it, dash into it on the beat
    if (passing && !threat) { move = passDir; }
    else if (mag) { move = -toward; }
    else if (st && !(ex === 'vent')) {
      if (st.key !== strikeKey) { strikeKey = st.key; jit = gauss() * cfg.sigma; skip = Math.random() < cfg.miss; res.strikes++; }
      const both = -st.h.x0 > 60, sd = both ? side : st.f, D = Math.max(st.h.x1, both ? -st.h.x0 : 0) + 30;
      let tgt = st.cx + sd * D; tgt = Math.max(A.x0 + 14, Math.min(A.x1 - 14, tgt));
      const e = tgt - pc.x; move = Math.abs(e) > 5 ? Math.sign(e) : 0;
      const win = T.perfectWin[ph], opt = (win - T.perfectLate) / 2 + jit;
      const bx0 = st.f > 0 ? st.cx + st.h.x0 : st.cx - st.h.x1, bx1 = st.f > 0 ? st.cx + st.h.x1 : st.cx - st.h.x0;
      const box = { x: bx0, y: b.y + b.h - st.h.y1, w: bx1 - bx0, h: st.h.y1 - st.h.y0 };
      const near = { x: box.x - T.nearX, y: box.y - T.nearY, w: box.w + 2 * T.nearX, h: box.h + 2 * T.nearY };
      if (!skip && st.tts <= opt && st.tts > -0.02 && canDash && overlap(near, p)) { wantDash = true; dashedKey = st.key; }
      else if (!skip && st.tts <= opt && st.tts > -0.02 && dashedKey !== st.key && !(res.nd && res.nd.k === st.key)) { res.nd = { k: st.key }; (res.noDash = res.noDash || []).push(`${b.act.name}@${st.tts.toFixed(2)} canDash=${canDash} dashCd=${p.dashCd.toFixed(2)} stam=${Math.round(stam)} st=${p.state} inZone=${overlap(near, p)} dx=${Math.round(pc.x - st.cx)} D=${D}`); }
    } else if (ex === 'vent' || ex === 'open') {
      // PUNISH (and get out before the armour reseals / the recovery ends: touching the body hurts)
      const left = ex === 'vent' ? b.stagger : (b.act.s.d / b.speed - b.act.t);
      if (left < 0.22) { move = -toward; }
      else {
        if (adx > reach + 20) move = toward; else move = 0;
        if (adx <= reach + 46) wantSword = true; else if (adx > 120 && ex === 'vent') wantShoot = true;
      }
    } else if (!threat && drone && dd < 240 && !(st && st.tts < 0.6)) {
      const dcx = center(drone).x, ddy = center(drone).y - pc.y;
      if (dd > 60) move = Math.sign(dcx - pc.x); else move = 0;
      if (Math.abs(ddy) < 50) { wantShoot = dd > 50; wantSword = dd <= reach + 30; }
      if (adx < 90) move = -toward;       // never swat drones inside the Colossus's reach
    } else if (!threat) {
      // ARMORED and nothing imminent: hold ~175 px away, chip with the blaster
      const W = 160, e = adx - W; move = Math.abs(e) > 14 ? (e > 0 ? toward : -toward) : 0;
      if (move === -toward && roomBehind < 40) move = 0;   // cornered: hold ground and wait for the DING
      if (adx > 110) wantShoot = true;
    }
    // ---- v0.6.6 Furnace Hall: read the hazard tells (vents / pour / geysers / collapse), never walk into the slag pit
    { const hz = hazards(move, pc, toward, side, wantDash, jumpT, !(st && st.tts < 0.6)); if (hz.hit) { threat = true; wantSword = false; } move = hz.move; wantDash = hz.dash; if (hz.jump) wantJump = true; }
    // molten pools burn on contact: never stand in one, whatever else is going on (unless dashing through on a DING)
    if (!wantDash) for (const q of b.pools) if (p.onGround && Math.abs(q.x - pc.x) < 36) { move = Math.sign(pc.x - q.x) || 1; if (Math.abs(pc.x + move * 30 - q.x) < 36 && jumpT <= 0) wantJump = true; }
    // stamina discipline: keep a dash in the tank when a strike is near
    const soon = st && st.tts < 1.1;
    if (wantSword && soon && stam < 34) wantSword = false;
    if (wantShoot && !soon) { /* free */ }
    // ---- apply
    if (wantDash || p.state === 'DASH' || p.state === 'AIR_DASH' || now - lastDash < 0.3) wantJump = false;
    if (st && st.tts < 0.3 && st.tts > -0.05) wantJump = false;
    if (wantDash) { setMove(toward); press('dash', 2); lastDash = now; res.dashed++; }
    else setMove(move);
    if (wantJump) { press('jump', 9); jumpT = 40; }
    if (jumpT > 0) jumpT--;
    if (swingT > 0) swingT--; if (shootT > 0) shootT--;
    if (wantSword && swingT <= 0 && !wantDash) { press('sword', 1); swingT = 4; }
    if (wantShoot && shootT <= 0 && !wantDash) { press('shoot', 1); shootT = 9; }
    },
  };
};
