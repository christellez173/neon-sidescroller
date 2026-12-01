# NEON OVERDRIVE X — Vertical Slice

A Mega Man X7-inspired cyberpunk side-scrolling action-platformer for Android, built as a **zero-dependency HTML5 Canvas + ES-modules** game (no build step, no external assets). It runs in mobile Chrome and wraps into an Android app with Capacitor.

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

## Wrap for Android with Capacitor
Requires Node 18+, Android Studio (SDK + a JDK 17 or 21, as your Capacitor version needs), and a device with USB debugging on.

```bash
# 1. Next to this folder, create a wrapper project
mkdir neon-overdrive-android && cd neon-overdrive-android
npm init -y
npm i @capacitor/core @capacitor/cli @capacitor/android

# 2. Copy the game in as the web dir (no build step needed)
mkdir www && cp -r ../sidescroller/{index.html,css,js,manifest.webmanifest} www/

# 3. Init + add Android
npx cap init "Neon Overdrive X" com.example.neonoverdrivex --web-dir www
npx cap add android
npx cap sync android
```

Then make it a fullscreen landscape game:

1. **`android/app/src/main/AndroidManifest.xml`**: on the `<activity>`, add
   `android:screenOrientation="sensorLandscape"` and keep
   `android:configChanges="orientation|keyboardHidden|keyboard|screenSize|locale|smallestScreenSize|screenLayout|uiMode"` so rotation doesn't reload the WebView.
2. **Immersive fullscreen**: in `MainActivity.java` (or `.kt`), hide the system bars:
   ```java
   import android.os.Bundle;
   import androidx.core.view.WindowCompat;
   import androidx.core.view.WindowInsetsCompat;
   import androidx.core.view.WindowInsetsControllerCompat;
   import com.getcapacitor.BridgeActivity;

   public class MainActivity extends BridgeActivity {
     @Override public void onCreate(Bundle savedInstanceState) {
       super.onCreate(savedInstanceState);
       WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
       WindowInsetsControllerCompat c = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
       c.hide(WindowInsetsCompat.Type.systemBars());
       c.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
     }
   }
   ```
   (Or use the `@capacitor/status-bar` plugin plus a community immersive-mode plugin.)
3. Optional `capacitor.config.json` tweaks: `"android": { "backgroundColor": "#07070f" }`.
4. Run on a device: `npx cap run android`, or `npx cap open android` and press ▶ in Android Studio.
5. Release build: in Android Studio, **Build ▸ Generate Signed App Bundle / APK**. After changing game files, re-copy into `www/` and run `npx cap sync android`.

Notes: localStorage saves persist inside the app's WebView storage. `navigator.vibrate` works in the WebView (Capacitor adds the VIBRATE permission with `@capacitor/haptics`, or add `<uses-permission android:name="android.permission.VIBRATE"/>`). The game already handles pause and release-all-touches on app background.

## Testing
The vertical slice was verified with `node --check` on every module and with headless Chromium (Playwright) at an 891×412 landscape viewport with touch, DPR 3. The run checked: no console errors; multi-touch stick + thumb-roll dash-jump; charge, saber combo, and keyboard input; boss intro, phases, and defeat; Weapon Acquired; localStorage persistence after reload; Plasma Launcher melting the barrier; and pit death + retry. Screenshots are in `screenshots-review/`.
