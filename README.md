# NEON OVERDRIVE X — Vertical Slice

A Mega Man X7-inspired cyberpunk side-scrolling action-platformer for Android, built as a **zero-dependency HTML5 Canvas + ES-modules** game (no build step; character art is pre-packed under `assets/`). It runs in mobile Chrome and wraps into an Android app with Capacitor.

* `docs/ARCHITECTURE.md`: state machines, weapon wheel, elemental damage matrix, all 4 enemies, 3 stages and 3 bosses
* `docs/MOBILE_UX.md`: input buffering, coyote time, hit-stop/shake values, touch ergonomics, performance

## What's in the slice
* **Movement:** run, variable-height jump, dash, dash-jump, air-dash, wall-slide, wall-kick (single-wall climb), coyote time, input buffering
* **Arm Blaster:** rapid shots + 3-tier charge (uncharged / mid / Max Plasma Beam) with an auto-lock-on cone and rotating reticle
* **Laser Saber:** 3-hit combo, aerial 360° slash, deflects weak projectiles back at enemies
* **Enemies:** Riot Shield Enforcer (shield blocks all shots and only breaks to the saber; telegraphed bash) and Hover-Drone Sniper (laser-sight telegraph, deflectable bolt)
* **4 blaster upgrades** placed along risk-reward paths: Rapid Capacitor, Piercing Rail-Shot, Wide Spread, Overcharge Core
* **Boss: Ignis Vulture**, with a WARNING + intro card, 3 phases, 5 telegraphed attacks and a filling health bar
* **Weapon Acquired** sequence unlocks the **Plasma Launcher** (burn DoT, melts armored barriers) on the HUD wheel. It's saved to localStorage and shown on the stage select (3 stages)
* Hit-stop, trauma screen shake, haptics, dash afterimages, death/retry from checkpoints, pause, and a procedural neon art style



## v0.6.6: FURNACE HALL arena + a Colossus that hunts you
* **New arena (Slag Yard boss room).** A molten foundry: parallax furnace back wall (original procedural art, `tools/gen-furnace.py`, CC0), conveyor belts by the walls (72 px), pipe brackets plus a crane **ladle** that sweeps across the hall as a real moving platform (144 px), and gantries (216 px). The fog entrance, music director and v0.6.5 boss art are unchanged.
* **Hazards** (all telegraphed, damage = fraction of base max HP x class damage-taken, like spikes; they respect i-frames and knock you clear):
  * Floor slag **vents** (phase 1-2): 0.8 s red flicker, 0.6 s jet, 15 %, every 3.0-4.2 s.
  * **Ladle pour** (phase 2+): stops, 1.0 s tilt + drip tell, 1.6 s slag stream, 20 %, every 6.5-9 s.
  * **Belts**: push toward the centre (40 px/s); phase 2 they reverse every 3 s with a 0.6 s flashing-chevron warning (44 px/s); MELTDOWN 70 px/s.
  * **MELTDOWN collapse**: during the boss's roar the centre floor cracks for 1.2 s, then drops centre-out over 0.9 s into a 192 px **slag pit** (25 %, glowing lip + heat column, readable above the boss bar). **Geysers** erupt from it: 0.9 s tell, 0.5 s jet, 20 %, every 2.0-3.2 s.
  * Retry at the boss checkpoint restores the floor and phase-1 hazards.
* **Pursuit AI.** The Colossus stalks you across the whole hall between attacks (walk 62/73/84 px/s, run 130/153/177 px/s by phase; v0.6.5 walked 38/88 and stood still between moves), always faces you, creeps forward during wind-ups, and aims at where you're going (lead 0.25/0.32/0.40 s): leap and pound/rain land on your predicted spot, the charge runs through it (up to 0.62 s), the car throw is a ballistic lob at your predicted position. **No camping:** standing on a tier for 1.4/1.1/0.8 s gets you a new **vault** (0.8 s red tell, rises up to 170 px, apex swipe, shockwave drop; cooldown 3.5/3.0/2.5 s). After the collapse it never walks into the pit: across the pit it **leaps** (never twice in a row, at most two ranged volleys before it comes for you) and always lands on solid floor. `COLOSSUS_TUNING` damage, armor, DING and vent windows are unchanged.
* Sim (new bot, N=20, LV1; win rate v0.6.5 -> v0.6.6): near-perfect play vagabond .90->.30, striker .95->.60, naked .30->.00, halberd .95->.85, samurai .80->.40, knight 1.00->.95. Human-like: .10->.00, .45->.05, .00->.00, .60->.20, .35->.05, .90->.30. A/B: pursuit alone changes win rates little (and shortens fights); the drop comes from fighting in the split MELTDOWN floor. The bot never uses platforms. Results: `e2e/results/bosssim-v066-*.json`.
* e2e: `e2e/v066.mjs` (arena + pursuit assertions), `e2e/v066video.mjs` + `e2e/v066director.js` (demo). Demo: `screenshots-review/v066/furnace-hall-v066-demo.webm`.
* APK: GitHub Releases on the `v0.6.6` tag.

## v0.6.4: Scrap Colossus retune (armored, punish-window boss)
* **Heavy plating.** The Colossus has 2400 HP (was 800) and takes only 12% / 10% / 8% of normal damage while ARMORED (phase 1/2/3). Hits show RESIST + sparks + a clink, no hit-stop. Armor is only a wall; there are three ways to get damage in.
* **Perfect-dodge punish.** Every real strike flashes a white DING (and a sound) just before it lands. A dash that *starts inside the window* (0.16 / 0.14 / 0.12 s before the strike) vents the plating: OVERHEAT, 1.6 / 1.35 / 1.15 s at full damage (x1.5 sword on the exposed core, big CRIT flash, steam). Too early or too late just eats the hit. Against the Colossus perfect dodge is deterministic (no 55% luck roll).
* **Whiffs and recoveries.** A heavy move that misses you leaves an OPEN window at 55% damage; light moves only a brief chance. After each vent the plating RESEALS for 1.2 / 1.5 / 1.8 s. Contact damage is off for 0.7 s after a vent so you can punish safely.
* **Faster, meaner.** Move tempo x1.10 / 1.30 / 1.50, boss damage x1.35 / 1.55 / 1.8, shorter recoveries, light-move combo chains (20 / 38 / 55%, up to 2 chained in MELTDOWN), delayed strikes (25 / 40 / 50%, hold 0.15-0.50 s) and feints (0 / 15 / 28%). A feint never DINGs.
* **Presentation.** Heavier entrance (four footfalls, roar, red flash), footstep shake, red eyes (dim in phase 2, blazing in MELTDOWN), a dull core when sealed and a gold/white glow when exposed, plus an ARMORED / ARMOR OPEN / VENTED - PUNISH! label under the boss bar and a first-fight tutorial banner.
* **Class equaliser.** Sword hits on the exposed core are scaled by min(1.5, sqrt(0.9 / class saberDmg)), so Naked's fists aren't hopeless; the Naked run is still near flawless-only.
* Tuning lives in `COLOSSUS_TUNING` (`js/soulsboss.js`). Arena platforms, fog and the music director are unchanged.
* e2e: `e2e/v064.mjs` (assertions), `e2e/bosssim.mjs` + `e2e/colossusbot.js` (time-to-kill / damage-taken sim; results in `e2e/results/`), `e2e/v064video.mjs` (demo). Demo: `screenshots-review/v064/colossus-v064-demo.webm`.
* APK: GitHub Releases on the `v0.6.4` tag.

## v0.6.3: Option C hybrid music
* The adaptive music director is unchanged, but the cues are now **Option C**: gothic orchestral strings with *Darkest Child* as a recurring leitmotif. Stage 1 opens with *Classic Horror 1* and states the *Darkest Child* hook mid-stage. Stage 2 uses the official *Darkest Child var A* arrangement so the stages don't sound the same. Near the boss gate the music drops to *Ossuary 6 - Air*, then the boss fight returns to the *Darkest Child* climax, and the ending of that track is the victory sting.
* Kevin MacLeod, CC BY 4.0. Credit lines are in `CREDITS.md` and the in-game Credits screen. The unused Option A tracks were removed from the APK.
* e2e: `e2e/music.mjs` (same state machine). Demo: `screenshots-review/v063/music-transitions.webm`.
* APK: GitHub Releases on the `v0.6.3` tag.

## v0.6.2: Adaptive string-orchestra music
* **Kevin MacLeod** string orchestra (CC BY 4.0) plays in both stages over Web Audio, unlocked on the first tap. Stage 1 and Stage 2 use different start/build tracks so they don't sound the same.
* The cue **builds with your progress** (sparse start → a mid-stage blend → the intense build), **drops to an eerie near-silent approach** at the boss gate (and stays there through the Stage 2 fog), then swells into **battle music** as the name bar lands. Phase 2 / MELTDOWN lift the battle mix; **GREAT FOE VANQUISHED** cuts to a resolve sting.
* Death ducks the music and a retry restarts the cue that matches your checkpoint. The pause menu **ducks** the music and has a **volume slider + mute**, saved. SFX stay audible over the music.
* In-game **CREDITS** button on stage select, plus the exact credit lines in `CREDITS.md`.
* e2e: `e2e/music.mjs` walks the state machine (start → build → approach → boss → victory).
* APK: GitHub Releases on the `v0.6.2` tag.

## v0.6.1: Colossus rework, Arc Whip fix, fog, arena platforms, refills, charge unlock, deadly spikes
* **Scrap Colossus faces the player.** Its source art faces left, but the draw code mirrored it as if it faced right, so it always looked away from you. It now turns toward you on both sides.
* **Three phases.** Phase 2 (FURNACE UNSEALED) at 50% HP; new **Phase 3 MELTDOWN** at 25% HP with its own transformation beat, a hotter tint and faster tempo (x1.18 / x1.32).
* **New moves:** ground pound (scrap falls from the ceiling onto marked spots), chain-whip combo (whip, recoil, delayed second whip), leaping body-slam (shockwaves + molten pools), magnet pull (drags you and scrap debris toward it), conveyor-tread grind, overheated core burst (long tell, radial blast), scrap-drone summons (phase 3), grab-and-throw (gold tell). Move choice avoids anything used in the last 3 picks.
* **Arc-Lightning Whip fixed.** Firing it fell through to a "LOCKED IN SLICE" branch, and the chain-lightning visual referenced `Projectile` without importing it (crash on chain). It is now a mid-range crackling EMP bolt (7 x blaster damage, 2 energy, ~0.6 s flight) that arcs to up to 3 more nearby foes (each jump -25%).
* **Fog intro:** thick drifting fog with embers rolls in before the Colossus, its silhouette and glowing eyes/core show through, then the fog thins to a light haze for the fight.
* **Arena platforms:** 3 tiers of catwalks / hanging crates (72 / 144 / 216 px, each step one jump). Floor shockwaves miss airborne / platform players; falling scrap and flame do not.
* **Secondary-weapon refills:** glowing yellow energy cells placed through both stages (3 in Stage 1, 5 in Stage 2); enemies sometimes drop one (~14% + luck). Equipped special +60% of its max, other unlocked specials +25%.
* **Charged blaster is an unlock:** a hidden magenta capsule on the Stage 1 secret ledge above the tower climb (beside the data cache). "CHARGE SHOT ACQUIRED", saved. Saves that already beat Ignis get it automatically.
* **Deadly spikes:** 50% of base max HP (16) x class damage taken per contact, strong knockback up and toward the nearest spike-free side, ignores perfect / lucky dodge and last stand, 0.9 s i-frames, blood-red spike art and a distinct stab sound. The Naked class (18 HP) dies in one hit; Vagabond survives one.

## v0.6.0: Stage 2 — Slag Yard and Scrap Colossus
* **Stage 2, SLAG YARD**, unlocks after you clear Neon Foundry (Stage 1 stays playable). Leveling carries over per class.
* **Setting:** ansimuz *Industrial Night* moonlit factory yard (4-layer parallax) with teal metal walkways, the same Mega Man X highway structure as Stage 1 (quiet opening, then enemies one type at a time, a locked combat zone, then the boss).
* **Boss: Scrap Colossus**, an original junk-golem sprite. Souls-like rules: letterbox intro, readable wind-ups, poise/stagger/riposte, and a phase-2 transformation at 50% HP that **opens the furnace core as a weak point** (bonus damage if you hit the chest). Moves: overhead slam + shockwave, chain-swing sweep, magnet grab (gold tell, pulls you in), thrown car, tread charge; phase 2 adds furnace flame breath, molten slag rain and a double slam.
* Reward: the **Arc-Lightning Whip** (EMP). The Colossus is weak to THERMAL, so the Plasma Launcher from Stage 1 is the right tool.
* APK: GitHub Releases on the `v0.6.0` tag.

## v0.2.0: classes, stamina, luck
* **Dark-Souls style CLASS SELECT** (first launch + CLASS button on stage select, saved): **Vagabond** (agile duelist), **Striker** (gunslinger bruiser) and **Naked** (fists, lowest stats, LUCK 10), plus locked `???` slots. Roster is data-driven (`js/classes.js`), see `docs/ARCHITECTURE.md` section 8.
* **Real sprites** (pixramen's Vagabond, OcO's Striker; see `CREDITS.md`).
* **Stamina** for dashes and melee only (shooting is free), **perfect dodge** (dash just before a hit, luck-boosted negate + slow-mo), **luck** (crits, drops, lucky dodge, last stand), **Souls-style HUD** (HP bar with draining trail, stamina bar, wide boss bar).
* **Charged blast VFX** (v0.2.1): Energy Cannon sprites from Mr.GoldVN's Pixel Beam VFX Pack, with a growing charge orb, spiral motes, muzzle burst, mid-tier comet, max beam (Naked gets a fist-energy flick wave), impact rings, a rising charge hum, and a short camera kick / hit-stop on the max shot. Shooting still costs no stamina; damage and charge times are unchanged.

## v0.3.0: Mega Man X-style highway stage, new enemies, living city, leveling
* **Stage 1 rebuilt (458 tiles, about 4x longer, 23 rows tall with a vertical camera)**, laid out like MMX's opening highway:
  * **A, tiles 0-100, tutorial highway, no enemies:** wrecked cars to hop, a gap, a collapsing road section (crumble tiles), a dash-jump gap with the Rapid Capacitor above it, an overpass pillar + chimney for wall-kicks, and a hidden XP cache on the pillar top.
  * **B, drones only.** **C, Riot Shield Enforcers**, then an enforcer pair with a drone (Wide Spread on a ledge).
  * **D, tower:** sentry turrets, then a floor spider, then drones on a walkway, then a wall-clinging spider. Upper-route XP cache; Piercing Rail-Shot sits over a wall-kick pit.
  * **E, first Heavy Mech**, then mixed squads. Optional **hard branch** up a hanging wall to a spike-gap catwalk (Overcharge Core, capsule, cache).
  * **F, locked combat arena** (mini-boss): spiders + drone, then enforcers + turrets, then **JUGGERNAUT MK-II** (heavy mech, 3-way shells, stomp shockwaves, enrages under 50%). Doors lock until it falls.
  * **G/H:** capsule, boss gate, **Ignis Vulture**.
  * **5 checkpoints** (ring + save; only trigger when grounded).
* **New sprite enemies:** Sentry Turret (floor/ceiling, telegraphed 3-round bursts), Cyber-Spider (drops from walls/ceilings, lunges; THERMAL burns its grip), Heavy Mech (aimed shells + stomp shockwave). Enforcers and drones now use sprites from Warped City, with a procedural shield/visor; explosions are sprite-animated.
* **Living city backdrop:** Warped City parallax skyline (3 layers), flickering neon billboards/monitors, **3 lanes of flying traffic** (police cruisers with light bars, cars, trucks, with headlight and engine glows), fog band and rain.
* **Leveling:** enemies drop XP shards that home to you; XP caches give +30. Each class levels to **LV 10** independently (`need = 40 + 25*(lv-1)`), gaining HP, damage, stamina, stamina regen and luck per class growth. Progress persists across deaths and runs. A LEVEL UP card shows the gains; the HUD shows LV + XP bar.

## v0.5.0: three new classes
* **HALBERDIER** (slow heavy: huge reach, high HP and poise), **SAMURAI** (katana duelist; wide parry window = bullet deflect), **KNIGHT** (iron tank with a 2-hit chain and a crushing finisher). Six classes now fill the class select; each levels independently to LV 10, has its own blaster (no stamina cost) and uses the shared dash, perfect-dodge, luck and last-stand systems. Art credits in `CREDITS.md`.

## v0.4.0: Souls-like bosses
* **IGNIS, THE THERMAL REAPER** (stage boss) and **JUGGERNAUT MK-II** (combat-zone mini-boss) were rebuilt on a new framework (`js/soulsboss.js`) with real sprite animation: Bruno Farias's scythe reaper (Ignis) and Kronovi's Mecha-Stone Golem (Juggernaut). See `CREDITS.md`.
* **Souls rules:** wind-ups with red tells (gold `!!` = grab, only dodgeable), delayed/feinted swings, 3-4 hit strings, a grab, a leap, a quake roar, punishable recoveries. A **poise meter** under the boss bar: chain hits to **STAGGER** it, then **RIPOSTE** for x1.5 damage. At 50% HP the boss **transforms** (invulnerable roar, ember aura, +25% tempo, new moves: Flame Breath, 4-hit string, double leap, ember rain / overcharge beam, barrage).
* Dark-letterbox intro: the boss rises and roars and its name is carved across the screen, bottom HP bar, **GREAT FOE VANQUISHED** on death (slow-mo collapse). Weapon unlock (Plasma Launcher) persistence is unchanged.

## Run it
Any static file server works. ES modules need http://, not file://.

```bash
cd sidescroller
python3 -m http.server 8080        # or: npx serve .
```
* Desktop: open http://localhost:8080
* Phone on the same Wi-Fi: open `http://<your-PC-LAN-IP>:8080` in Chrome and rotate to landscape. Tap once to go fullscreen.

URL flags: `?play=1` skips stage select (add `&stage=yard` or `?play=2` for Stage 2), `?boss=1` starts at that stage's boss checkpoint, `?fps` shows an FPS counter.

### Controls
| Action | Touch | Keyboard |
|---|---|---|
| Move | floating stick (left half of the screen) | ← → / A D |
| Jump | JUMP | Z / K / Space |
| Blaster (hold = charge) | BLAST | X / J |
| Dash | DASH (slide your thumb onto JUMP for a dash-jump) | C / L / Shift |
| Saber | SABER | V / I / U |
| Weapon swap | SWAP tap = cycle, hold = wheel + stick | Q tap / hold + arrows |
| Pause | ⏸ top-right | Esc / P |

## Project layout
```
index.html  css/style.css  manifest.webmanifest
js/main.js         boot, DPR canvas, fixed-timestep loop, scenes
js/config.js       every tuning number (physics, feel, touch, palette)
js/input.js        multi-touch virtual pad + keyboard, buffering
js/player.js       MOVE + ACTION state machines, weapons, hero renderer
js/combat.js       projectiles, lock-on, damage resolution
js/elements.js     elemental multiplier table, weapon + upgrade catalogue
js/enemies.js      Enemy base, RiotShieldEnforcer, HoverDroneSniper
js/soulsboss.js    Souls-like boss framework: Ignis + Juggernaut (steps, poise, phases, death)
js/boss.js         legacy procedural vulture art (stage-select fallback only)
js/level.js        tile grid, AABB physics, pre-rendered tiles, parallax backdrop
js/stages.js       stage catalogue + Neon Foundry layout
js/pickups.js      upgrade modules, health
js/hud.js          HUD, reticle, weapon wheel, boss intro card, weapon-get screen
js/fx.js           hit-stop, shake, particles, glow sprites, afterimages
js/stageselect.js  stage select
js/save.js         localStorage persistence      js/audio.js  WebAudio synth sfx
```

## Android app (Capacitor, already set up in this repo)
The `android/` folder is a committed Capacitor 9 project: app ID `com.christellez.neonoverdrivex`, name **Neon Overdrive X**, locked to sensor-landscape, immersive fullscreen (system bars hidden, display-cutout aware), screen kept awake, and the VIBRATE permission. The web game stays at the repo root. `npm run build:web` copies it into `www/` (Capacitor's `webDir`, gitignored), and `npx cap sync android` pushes it into the native project.

### Get the APK from GitHub
* **Every push to `main`:** the *Android APK* workflow builds a signed release APK plus a debug APK and attaches both as a run artifact (Actions tab, open the run, then *Artifacts*).
* **Every `v*` tag** (e.g. `git tag v0.2.0 && git push --tags`): the same build, plus a GitHub Release with the APKs attached.
* **Signing:** the release APK is signed with the repo's key from Actions secrets (`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`), so new versions install over old ones. Without the secrets, the release APK is left unsigned.
* **Browser version:** the *Web build* workflow deploys the game to GitHub Pages on every push to `main`.

### Install on a Samsung phone
1. On the phone, open the Release page in Chrome and tap `neon-overdrive-x-<version>.apk`.
2. When it finishes, tap **Open**. If you're prompted, go to **Settings → Apps → Chrome → Install unknown apps → Allow** (or the same for **My Files** if you open it from Downloads).
3. Tap **Install**. If Play Protect warns about an unknown developer, tap **More details → Install anyway**.
4. Launch **Neon Overdrive X**. It starts in landscape fullscreen.

### Build locally
Requires Node 24+ (Capacitor 9 CLI), JDK 21, and the Android SDK (platform 37; AGP downloads it if the licenses are accepted).
```bash
npm ci
npm run sync                         # copy web game into android/
cd android && ./gradlew assembleDebug  # -> app/build/outputs/apk/debug/app-debug.apk
# or: npx cap open android  (Android Studio)  /  npx cap run android  (USB device)
```
For a signed release locally, set `ANDROID_KEYSTORE_PATH`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, and `ANDROID_KEY_PASSWORD`, then run `./gradlew assembleRelease`.
After editing the game, run `npm run sync` again before building.

## Testing
The vertical slice was verified with `node --check` on every module and with headless Chromium (Playwright) at an 891×412 landscape viewport with touch, DPR 3. The run checked: no console errors; multi-touch stick + thumb-roll dash-jump; charge, saber combo, and keyboard input; boss intro, phases, and defeat; Weapon Acquired; localStorage persistence after reload; Plasma Launcher melting the barrier; and pit death + retry. Screenshots are in `screenshots-review/`.
