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

## v0.2.0: classes, stamina, luck
* **Dark-Souls style CLASS SELECT** (first launch + CLASS button on stage select, saved): **Vagabond** (agile duelist), **Striker** (gunslinger bruiser) and **Naked** (fists, lowest stats, LUCK 10), plus locked `???` slots. Roster is data-driven (`js/classes.js`), see `docs/ARCHITECTURE.md` section 8.
* **Real sprites** (pixramen's Vagabond, OcO's Striker; see `CREDITS.md`).
* **Stamina** for dashes and melee only (shooting is free), **perfect dodge** (dash just before a hit, luck-boosted negate + slow-mo), **luck** (crits, drops, lucky dodge, last stand), **Souls-style HUD** (HP bar with draining trail, stamina bar, wide boss bar).
* **Charged blast VFX** (v0.2.1): Energy Cannon sprites from Mr.GoldVN's Pixel Beam VFX Pack, with a growing charge orb, spiral motes, muzzle burst, mid-tier comet, max beam (Naked gets a fist-energy flick wave), impact rings, a rising charge hum, and a short camera kick / hit-stop on the max shot. Shooting still costs no stamina; damage and charge times are unchanged.

## Run it
Any static file server works. ES modules need http://, not file://.

```bash
cd sidescroller
python3 -m http.server 8080        # or: npx serve .
```
* Desktop: open http://localhost:8080
* Phone on the same Wi-Fi: open `http://<your-PC-LAN-IP>:8080` in Chrome and rotate to landscape. Tap once to go fullscreen.

URL flags: `?play=1` skips stage select, `?boss=1` starts at the boss checkpoint, `?fps` shows an FPS counter.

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
js/boss.js         IgnisVulture (phases, telegraphs) + renderer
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
