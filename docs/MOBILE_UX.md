# Mobile UX & Optimization Notes

Target: 60 FPS on Android Chrome / Capacitor WebView, tuned on a Galaxy S25 Ultra in landscape (about 891×412 CSS px at DPR 3.5+). All numbers live in `js/config.js`.

## Input buffering
* Device events are queued, then **latched once per 1/60 s sim step** (`Input.update`). Taps shorter than a frame still register (`held = down || pressedThisStep`).
* Each action tracks `age` (seconds since its last press). Gameplay asks `buffered(action, window)` and `consume()`s on use, so one press can't fire twice.
* Windows: **jump 0.13 s** (press just before landing → jumps on touchdown), **dash 0.10 s**, **saber 0.18 s** (combo chaining feels reliable even with touch latency of about 30 to 50 ms).
* **Thumb-roll:** a finger pressed on DASH can slide onto JUMP (or SABER) without lifting. The pad re-targets on `pointermove` (releases the old button, presses the new one), which makes the X-style dash-jump one motion. SHOOT and SWAP don't re-target, so a charge isn't lost by accident.

## Coyote time
* **0.10 s** after walking off a ledge you can still ground-jump. **0.08 s** wall-coyote after leaving a wall still allows a wall kick, using the last wall side.
* Wall kicks work while just *touching* a wall (pushing is only needed to slide), which forgives imprecise sticks.

## Hit-stop & screen shake (values used)
| Event | Hit-stop | Shake (trauma added) |
|---|---|---|
| Saber hit (1st/2nd) | 0.05 s | 0.18 |
| Saber finisher (3rd) | 0.08 s | 0.32 |
| Deflect | 0.04 s | — |
| Max beam fire / beam hits boss | — / 0.06 s | 0.22 / 0.2 |
| Player hurt | 0.09 s | 0.45 (+25 ms vibration) |
| Boss slam (dive impact) | — | 0.55 |
| Boss phase change | 0.18 s | 0.6 + flash |
| Boss death | 0.30 s | 0.9 + white flash + 60 ms vibration |

* Shake uses a **trauma model**: offset = `9 px × trauma²`, decaying at 1.8/s. Small hits barely move the screen and big hits punch. Squaring keeps it from getting nauseating on a small screen.
* Hit-stop freezes actors only. FX and shake keep running, so freezes read as *impact*, not lag. It never stacks (max wins).
* Haptics via `navigator.vibrate` (works in Android Chrome and in the WebView). Keep pulses ≤80 ms.

## Touch ergonomics
* **Left half = floating thumbstick.** It spawns where the thumb lands and follows if dragged past 1.4× its radius, so direction reversals are instant. Deadzone 0.22. Horizontal input **snaps to full speed past 55%** deflection, giving a digital feel for precise platforming. Vertical is only used for the weapon wheel.
* **Right cluster in an arc around the thumb's rest position:** JUMP (largest, bottom-right), BLAST (bottom, hold to charge), DASH (above JUMP), SABER (between), SWAP (small, far left of the cluster). Hit areas are **1.3× the drawn radius**. Sizes scale with screen height (0.8 to 1.25×).
* Auto-lock cone + reticle replace precise aiming. Shots bend toward the locked target.
* Weapon wheel **pauses the sim** (X7 style), so choosing a weapon is never a death sentence.
* Fullscreen + `screen.orientation.lock('landscape')` are requested on the first touch release (a user-activation requirement). A CSS overlay asks you to rotate in portrait. On app background (`visibilitychange`), all touches are released and the game auto-pauses.
* `touch-action: none`, no text selection, no callout, and a suppressed context menu stop browser gestures from stealing input.

## Performance
* **Fixed 60 Hz sim + rAF render.** On 120 Hz displays you render twice per sim step (cheap). Max 5 catch-up steps.
* Static tiles are **pre-rendered once** to an offscreen canvas (3600×360), and each frame blits only the visible slice. Parallax layers are pre-rendered 1024-wide tileable canvases.
* **No `shadowBlur`**: glow uses a cached radial-gradient sprite drawn with `lighter` compositing. Particles are pooled (no per-frame allocation churn) and off-screen enemies aren't drawn.
* Canvas context is `{ alpha: false, desynchronized: true }` for lower latency. DPR is capped at 3 (the S25 Ultra reports about 3.5) to keep fill-rate in check.
* Headless Chromium (software rendering) holds about 60 rAF/s in the test harness. Add `?fps` to the URL for an on-device counter.
* Future: move enemies to a spatial hash when counts exceed about 50, and use an OffscreenCanvas worker if needed.
