# NEON OVERDRIVE X — System Architecture

Mega Man X7-inspired cyberpunk action-platformer for Android. This doc covers the runtime architecture, the player state machines, weapon switching, the elemental damage matrix, and the design of the enemy archetypes, 3 stages and 3 bosses. The vertical slice in this repo implements Stage 1 (Neon Foundry / Ignis, the Thermal Reaper) and Stage 2 (Slag Yard / Scrap Colossus). Stage 3 (Cryo Vault) is still a teaser on the stage select.

## 1. Runtime overview

**Engine choice:** plain HTML5 Canvas 2D with native ES modules. No build step, no dependencies, no external assets. It runs in mobile Chrome as-is and wraps with Capacitor into an Android APK (see README).

```
index.html ─► js/main.js (App)
               ├─ Input (input.js)            multi-touch pad + keyboard, latched once per sim step
               ├─ Scene: StageSelectScene     stage cards, arsenal, save reset
               └─ Scene: GameScene (game.js)
                    ├─ Level + Backdrop (level.js, stages.js)   tile grid, AABB physics, pre-rendered art
                    ├─ Player (player.js)                       MOVE FSM + ACTION FSM
                    ├─ Enemies (enemies.js)                     Enemy base → RiotShieldEnforcer, HoverDroneSniper
                    ├─ Boss (boss.js)                           IgnisVulture: phase + attack FSM
                    ├─ Projectiles / lock-on / damage (combat.js, elements.js)
                    ├─ Pickups (pickups.js)                     upgrade modules, capsules
                    ├─ FX (fx.js)                               hit-stop, trauma shake, particles, afterimages
                    └─ HUD (hud.js)                             bars, wheel, reticle, intro card, weapon-get
             save.js (localStorage)   audio.js (WebAudio synth)   config.js (all tuning numbers)
```

**Loop:** `requestAnimationFrame` drives an accumulator that steps the simulation at a fixed **1/60 s** (max 5 steps per frame to prevent a spiral of death). Rendering runs once per rAF at whatever the display does (60/120 Hz). On a 120 Hz S25 Ultra the sim still runs at 60 Hz, so physics and feel are deterministic.

**Resolution:** the world is **360 virtual px tall**. Width follows the device aspect: about 780 px on a 19.5:9 phone in landscape, 640 px on 16:9. The canvas backing store is `css size × devicePixelRatio` (capped at 3), and one `setTransform(scale·dpr)` maps virtual px to device px. That keeps vector art sharp at native res while tile art stays crisp with smoothing off. Touch controls draw in a second pass in CSS-pixel space so they keep a physical size.

**Hit-stop:** `fx.hitstop > 0` freezes actor simulation, but FX (shake, flash) keep updating in real time. Hit-stop never stacks; it takes the max.

## 2. Player state machines

Two parallel FSMs. **MOVE** owns velocity and collision. **ACTION** owns weapons and may *scale* velocity (ground slashes root you to 25% speed), but it never changes MOVE state. That's what makes dash-slash, wall-slide-shoot, charging while running, and jump-cancel feel X-like.

### 2.1 MOVE FSM

```mermaid
stateDiagram-v2
    [*] --> FALL
    IDLE --> RUN: stick x != 0
    RUN --> IDLE: vx ≈ 0
    IDLE --> JUMP: jump (buffered)
    RUN --> JUMP: jump (buffered)
    IDLE --> DASH: dash (buffered)
    RUN --> DASH: dash
    DASH --> JUMP: jump → dash-jump (keeps 300 px/s)
    DASH --> IDLE: dashT expires
    DASH --> FALL: ran off ledge (keeps momentum)
    RUN --> FALL: left ledge (coyote 0.10 s still allows JUMP)
    FALL --> JUMP: jump within coyote window
    JUMP --> FALL: vy ≥ 0 / jump released (vy × 0.42)
    JUMP --> AIR_DASH: dash & airDashes > 0
    FALL --> AIR_DASH: dash & airDashes > 0
    AIR_DASH --> FALL: dashT expires (gravity off during dash)
    FALL --> WALL_SLIDE: touching wall + pushing into it + vy > 0
    WALL_SLIDE --> WALL_JUMP: jump (also within 0.08 s wall-coyote)
    WALL_SLIDE --> FALL: stop pushing / wall ends
    WALL_SLIDE --> IDLE: land
    WALL_JUMP --> WALL_SLIDE: re-grab after 0.10 s input lock
    WALL_JUMP --> FALL: vy ≥ 0
    FALL --> IDLE: land (resets air dash)
    IDLE --> HURT: damage
    RUN --> HURT: damage
    JUMP --> HURT: damage
    FALL --> HURT: damage
    DASH --> HURT: damage
    WALL_SLIDE --> HURT: damage
    HURT --> FALL: 0.32 s stun (then 1.2 s i-frames)
    HURT --> DEAD: hp ≤ 0
    FALL --> DEAD: fell in pit
    DEAD --> [*]: retry from checkpoint
```

Key rules (from `player.js`, numbers in `config.js → PHYS`):

| Rule | Value |
|---|---|
| Run speed / ground accel / friction | 155 px/s, 2200, 2600 px/s² |
| Jump velocity / gravity / max fall | 480 px/s, 1500 px/s², 540 px/s (≈ 3.2 tiles high) |
| Variable jump | release while rising → `vy *= 0.42` (once per jump) |
| Dash | 330 px/s for 0.24 s (air: 0.22 s, gravity off, 1 per airtime, refunded by wall contact) |
| Dash-jump / dash-wall-kick | carry 300 px/s horizontally until landing |
| Wall slide | clamp fall to 95 px/s while pushing into the wall |
| Wall kick | vx 175 away, vy −450, 0.10 s horizontal input lock (single-wall climbing works X-style) |
| Coyote / wall-coyote | 0.10 s / 0.08 s |
| Buffers | jump 0.13 s, dash 0.10 s, sword 0.18 s |

### 2.2 ACTION FSM (combat layer)

```mermaid
stateDiagram-v2
    [*] --> NONE
    NONE --> SHOOT: shoot press (fires small shot instantly)
    SHOOT --> CHARGING: still held > 0.30 s
    CHARGING --> NONE: release ≥ 0.70 s → MID shot / ≥ 1.45 s → MAX PLASMA BEAM / earlier → nothing
    NONE --> SLASH_1: saber (grounded)
    SLASH_1 --> SLASH_2: saber in last 50% of slash or 0.16 s grace
    SLASH_2 --> SLASH_3: saber (finisher, lunge, bigger hitbox)
    SLASH_1 --> NONE: timeout
    SLASH_2 --> NONE: timeout
    SLASH_3 --> NONE: timeout
    NONE --> AIR_SLASH: saber (airborne), 360° arc, chainable
    AIR_SLASH --> NONE: land / timeout
    CHARGING --> SLASH_1: saber cancels the charge
```

* **Arm Blaster.** Tap fires a small plasma shot (3 on screen, 0.14 s cooldown). Hold to charge in 3 tiers: Uncharged (6 dmg), Mid (14), Max Plasma Beam (28, piercing, recoil, shake). Charging shows a colored aura plus a HUD meter, and each tier-up fires a ring flash and a sound.
* **Auto-lock cone.** Each sim step, `findLockTarget()` picks the best hittable within ±38° of facing and 340 px, scored by distance × off-angle. Shots bend toward it, and a rotating bracket reticle with a LOCK label draws on it (dim when idle, bright while firing, magenta at Max charge). This matters on glass because players can't aim up and forward precisely with a thumbstick.
* **Laser Saber.** 3-hit ground combo (12 / 12 / 22 dmg; the finisher lunges 110 px/s) and an aerial 360° slash (14). During active frames, any enemy projectile flagged `weak` that overlaps the saber is **deflected**: it reverses (aimed at the boss if one is present), becomes a player projectile worth ≥8 dmg, and adds 0.04 s hit-stop. The saber is the only thing that breaks Riot Shields.
* **Blaster upgrades** (collected in-level, active for the run): **Rapid Capacitor** (5 shots, 0.08 s cooldown), **Piercing Rail-Shot** (small and mid shots pierce, +25% speed), **Wide Spread** (3-way small shots, ±0.2 rad), **Overcharge Core** (charge times ×0.65, Max Beam +50% dmg and larger).

## 3. Weapon switching / HUD wheel

The Blaster and boss weapons share the **SHOOT** button. The **Saber** has its own button and is always available.

```mermaid
flowchart LR
    P[SWAP pressed] --> H{held > 0.28 s?}
    H -- no, released --> C[cycle to next UNLOCKED weapon]
    H -- yes --> W[open radial wheel; simulation pauses]
    W --> A[left stick direction highlights slot: up Blaster, right Plasma, down Arc, left Cryo]
    A --> R[release SWAP → equip highlighted slot if unlocked]
```

* `player.unlocked` (persisted) is the cycle order. Locked slots show greyed **LOCKED** in the wheel.
* Switching cancels any charge. Special weapons use energy (28 units; costs 2 to 3 per shot), refilled on respawn. An energy bar in the weapon's color appears next to HP while it's equipped.
* Keyboard: **Q** tap cycles, **Q** hold opens the wheel, and arrows select.

**Unlock and persistence:** `GameScene.onBossDefeated()` adds the reward ID to `save.unlocked`, sets `save.cleared[stage]` and the best time, calls `writeSave()` (localStorage key `neonOverdriveX.save.v1`), then plays the **Weapon Acquired** sequence. Stage select reads the same save to show CLEARED badges and the lit arsenal. The save survives app restarts inside the Capacitor WebView.

## 4. Elemental damage multiplier table

`damage = round(base × MULT[target][element])`. 0 means immune, and Ignis *absorbs* Thermal (+2 HP). The source of truth is `js/elements.js`.

| Target \ Element | Blaster (neutral) | Saber (slash) | Thermal (Plasma Launcher) | EMP (Arc-Lightning Whip) | Cryo (Cryo-Singularity) | Notes |
|---|---|---|---|---|---|---|
| Riot Shield Enforcer | 1.0* | **1.5** | 1.25 | 1.5 | 1.0 | *Front shield blocks **all** projectiles; only the saber breaks it (2 hits). Shield drops briefly after its bash. |
| Hover-Drone Sniper | **1.5** | 1.0 | 1.0 | **2.0** | 1.25 | Fragile to lock-on fire; EMP drops it instantly. |
| Wall-Crawling Cyber-Spider | 1.0 | 1.25 | **2.0** | 0.75 | 1.5 | Burn strips wall-grip (falls off); Cryo freezes it into a wall platform. |
| Heavy Mech Trooper | **0.5** | 1.0 | 1.5 | **2.0** | 1.25 | Armor halves blaster; EMP stuns 2 s; Thermal melts armor plates. |
| **Ignis Vulture** (Thermal) | 1.0 | 1.0 | **0 (absorbs)** | 0.75 | **2.5 — WEAK** | |
| **Volt Mantis** (EMP) | 1.0 | 1.0 | **2.5 — WEAK** | **0** | 0.75 | |
| **Zero-G Warden** (Cryo) | 1.0 | 1.0 | 0.75 | **2.5 — WEAK** | **0** | |

**Rock-paper-scissors loop:** Ignis → drops Thermal → beats Volt Mantis → drops EMP → beats Zero-G Warden → drops Cryo → beats Ignis. Any stage can be played first: the base kit (blaster + saber) beats every boss, and weaknesses add burst damage plus a special stagger.

**Status effects:** Thermal **burn** does 3 dmg every 0.5 s for 1.5 s and melts *armored barrier* tiles (whole connected barrier). EMP **stun** freezes mechanical units (drone, mech, enforcer) for 1.5 to 2 s and arcs to 2 more enemies within 96 px. Cryo **freeze** holds a target mid-air for 3 s as a solid ice block the player can stand on.

## 5. Enemy archetypes

| Enemy | HP | Patrol AI | Attack (telegraph) | Counterplay |
|---|---|---|---|---|
| **Riot Shield Enforcer** (built) | 36 | Walks between patrol bounds, turns at ledges and walls. Spots the player at 180 px / ±70 px height → *alert*: faces the player, advances slowly, shield up. | Within 64 px: **windup** 0.5 s (baton swings back, red glow, "!") → **shield bash** lunge 230 px/s, 5 dmg → **recover** 0.6 s with shield lowered. | Saber breaks the shield in 2 hits (CRACK → SHIELD BROKEN + stagger). Shoot its back, or punish during recover. |
| **Hover-Drone Sniper** (built) | 12 | Sine-hover patrol at fixed altitude. LOS raycast against tiles. | **Aim** 0.8 s: a red laser sight tracks the player, then **freezes for the last 0.25 s** and blinks (dodge window) → sniper bolt 270 px/s, 3 dmg, `weak` (deflectable). | Lock-on blaster (×1.5), or deflect the bolt back with the saber. |
| **Wall-Crawling Cyber-Spider** (spec) | 20 | Crawls along wall and ceiling surfaces with surface-normal movement. Drops onto the player when directly below. | Leg-flash 0.4 s → web-net projectile that slows the player 50% for 1 s. | Thermal knocks it off the wall; aerial slash while wall-sliding. |
| **Heavy Mech Trooper** (spec) | 60 | Slow stomp patrol, doesn't turn mid-attack. | Shoulder lights 0.7 s → 3-missile salvo (arcing, deflectable). Ground-pound shockwave (dust telegraph) when close. | Armor halves blaster; EMP stuns; get behind it (exposed reactor ×1.5). |

## 6. Stages and bosses

All bosses share the `IgnisVulture` structure: an `intro → idle → attack(tele → active → recover) → idle` FSM, phase thresholds at **60%** and **25%** with a 1.3 s invulnerable transition (clears projectiles, banner, flash), and attack pools that grow per phase with a speed multiplier of 1.0 / 1.2 / 1.4. Every attack has a telegraph ≥0.5 s and a punish window.

### Stage 1: NEON FOUNDRY (built in the slice)
Molten industrial district in the rain. Layout: start area with an **armored barrier** hiding a health capsule (come back with the Plasma Launcher) → pit with a **Rapid Capacitor** floating over it (risk: falling) → **wall-kick pillars over a spike pit** with the **Piercing Rail-Shot** hanging above the spikes → Enforcer/Drone gauntlet with an **upper route** (spiked platform guarding **Wide Spread**) → hidden high ledge with the **Overcharge Core** (wall-kick a tall column or jump from the upper route) → checkpoint → boss gate.

**Boss: IGNIS VULTURE, "Thermal Reaper"** (280 HP, Thermal; weak to Cryo; drops **Plasma Launcher / Thermal Cleaver**)

| Phase | Attacks | Telegraph | Punish |
|---|---|---|---|
| 1 (100–60%) | **Talon Dive**: dives at the player's snapshotted position at 560 px/s | 0.75 s shudder + red eye + **dashed red trajectory line and floor ring**. The target locks 0.2 s before launch. | Stuck on the floor for 0.75 s: full saber combo. |
| | **Ember Fan**: 3 fireballs at the player | 0.6 s wing flare + furnace glow | Embers are `weak`, so deflect them back for damage |
| 2 (60–25%) "OVERHEAT" | + **Flame Wall Sweep**: lands at one wall, a fire wave rolls across the floor (not deflectable) | Lands, then **0.7 s pulsing floor strip** across the arena | Jump it or wall-cling; it's grounded during recover. |
| | Ember Fan becomes 5 shots; dives spit 2 arcing floor embers | same | |
| 3 (<25%) "INFERNO OVERDRIVE" | + **Double Dive** (chained); + **Ember Rain**: 5 fire columns out of 6 lanes | Red aura; **blinking floor ellipses and translucent column markers** 1.0 s before impact (one safe lane) | Ember Fan fires 2 volleys |

Weapon reward: **Plasma Launcher**, an arcing thermal orb (10 dmg) that applies burn DoT and melts armored barriers. Thermal Cleaver is the planned charged-saber variant (a flaming arc wave).

### Stage 2: VOLT SPIRE (spec)
Vertical climb up a storm-lashed comms tower: moving conveyor platforms, electrified rails that pulse on a beat (visible cadence), and Drone Snipers in elevator shafts. A hidden path behind EMP-sensitive force-fields uses the Arc Whip after unlock.

**Boss: VOLT MANTIS** (Volt/EMP; weak to Thermal; drops **Arc-Lightning Whip / EMP Surge**)
* P1: **Scythe Lunge** (claws spark 0.5 s, then a horizontal dash). **Arc Bolt** (antenna crackle, then 3 forked bolts along the floor).
* P2: **Ceiling Hang** (climbs out of reach, drops ball lightning that rolls toward the player; arena edge lights flash). **Static Field**: the floor electrifies in alternating halves (yellow grid flash 0.8 s).
* P3: **Overcharge Clone**: two afterimage mantises mirror the real one (the real one casts a shadow). **EMP Burst**: a ring that disables the dash for 3 s (wide shockwave telegraph 1 s).
* Thermal hits cause "SHORT-CIRCUIT" stagger (1 s, sparks).

Weapon: **Arc-Lightning Whip**. Mid-range lash, chains to 2 nearby enemies, stuns mechanical units 1.5 s, opens EMP force-fields. **EMP Surge** is the charged radial pulse.

### Stage 3: CRYO VAULT (spec)
Zero-gravity cryogenic data vault: low-gravity zones (gravity ×0.4, longer jumps), slippery ice floors, Cyber-Spiders on frozen walls, and gravity-flip pads.

**Boss: ZERO-G WARDEN** (Cryo/Gravity; weak to EMP; drops **Cryo-Singularity Cannon**)
* P1: **Shard Volley** (crystals form around the body 0.6 s, then 6 ice shards; small ones are deflectable). **Gravity Well**: a vortex pulls the player toward it (purple swirl expands 0.8 s first).
* P2: **Gravity Flip**: arena gravity inverts for 4 s (screen-edge arrows flash 1 s before). **Ice Pillars** erupt from the floor (frost cracks mark the spots).
* P3: **Singularity Collapse**: the arena shrinks toward a black hole at center, so dash outward. **Freeze Ray** sweeps a laser (a thin targeting line sweeps first).
* EMP hits cause a "FIELD COLLAPSE" stagger: the gravity effect ends immediately.

Weapon: **Cryo-Singularity Cannon**. Slow orb that freezes enemies mid-air into **temporary ice platforms** (3 s) and pulls weak projectiles in. Effective vs Ignis (×2.5).

## 7. Extending

* **New enemy:** subclass `Enemy` (`enemies.js`) and implement `update(dt, game)` and `draw(ctx, t)`. Override `takeHit` only for special defenses. Add a row to `MULT` in `elements.js` and a spawn entry in a stage builder.
* **New boss:** copy the `IgnisVulture` FSM skeleton. The game needs only `alive`, `hp`, `maxHp`, `name`, `title`, `begin()`, `takeHit()`, `update()`, `draw()`, and a call to `game.onBossDefeated()`.
* **New special weapon:** add to `WEAPONS` and implement its case in `Player._fireSpecial()`.
* **New stage:** add an entry to `STAGES` with `playable: true` and a `buildX()` in `stages.js`. Pick a builder by ID in `GameScene` (currently only Foundry).

## 8. Classes, stamina, luck and perfect dodge (v0.2.0)

### 8.1 Class roster (`js/classes.js`)
The player picks a **class** on the CLASS SELECT screen (`js/classselect.js`; shown on first launch and from the CLASS button on stage select). The choice is saved to `save.classId` (localStorage). `Player` reads everything class-specific from `this.cls` / `this.st` (the class's `stats`), so gameplay changes per class with no per-class code.

| Class | Sprite | Identity | Key stats |
|---|---|---|---|
| VAGABOND | pixramen "Vagabond" | agile duelist | fast saber, 2 air-dashes, wide parry window, weak blaster, HP 28 |
| STRIKER | OcO "Striker" | gunslinger bruiser | strong blaster, fast charge, HP 40, poise, short slow dash |
| NAKED | recoloured Vagabond frames, weapons stripped | the Deprived | fists only (x0.45 dmg, short reach), HP 18, x1.4 damage taken, **LUCK 10** |
| HALBERDIER | Engvee "Halberd Warrior" | slow heavy | reach x1.45, saber x1.3 dmg at x0.72 speed, HP 46, poise 0.65, dmgTaken x0.85, short slow dash, LUCK 2 |
| SAMURAI | Banuar "Samurai Ossan" | parry duelist | katana x1.2 dmg / reach x1.15, deflect window 0.18s + pad 22 (parry), HP 30, fast clean dash, LUCK 4 |
| KNIGHT | LuizMelo "Hero Knight" | iron bulwark | **2-hit chain** (`comboMax: 2`, last hit is the heavy finisher), HP 44, dmgTaken x0.8, stamina 110, slower dash, LUCK 2 |
| ??? | - | locked teaser slots (`LOCKED_SLOTS`, now 0 so six rows fit) | - |

**Stat fields** (multipliers on config.js base values unless noted): `maxHp` (absolute), `dmgTaken`, `knockResist` (0..1 poise, negative = more knockback), `iframes` (post-hit invulnerability), `saberDmg`, `saberSpeed` (scales swing animation + hit windows together), `reach`, `deflectPad` (px) and `deflectWindow` (s) for the parry, `blasterDmg`, `chargeTime` (lower = faster), `runSpeed`, `jumpVel`, `dashSpeed`, `dashTime` (distance = speed x time), `dashCooldown` (s), `airDashes`, `stamina`, `staminaRegen`, `staminaCost`, `luck` (0-10), `comboMax` (melee chain length, default 3; with 2 the last hit uses the heavy finisher def via `Player.comboDef`).
Cosmetic fields: `color`, `title`, `lore`, `perks[]`, `heroPx` (raw sprite height for the preview), `blasterName`, `muzzle {x, y}` (px forward of centre / px above feet where shots spawn), `fists` (draw punch smears instead of a blade), `sprite` (atlas id).

### 8.2 Adding a class
1. **Art:** pack frames into `assets/sprites/<id>/<id>.png` + `<id>.json` (see `tools/pack-*.py`). The atlas must define the abstract animation set that `sprites.js pickFrame()` uses: `idle run runend jump(3 frames: rise/apex/fall) jumpflip land dash(4) airdash(4) slash1 slash2 slash3 air1 air2 air3 charge(8) heavy(5) block hurt death wall shoot shootmax`. Each anim has `fps`, `loop`, anchor `ax, ay` (the feet-centre in source pixels) and trimmed frames `{x,y,w,h,ox,oy}`; the file's `scale` sets the on-screen size (1.5-2 tiles tall). Reusing frames across animations is fine.
2. **Data:** append an object to `CLASSES` in `js/classes.js` (copy an existing one). Nothing else needs to change: the class-select list, stat bars (`statBars()` derives them from the real stats), HUD name, atlas loading (`main.js` loads every `sprite` id) and gameplay all read the roster.
3. **Unlock slots:** lower `LOCKED_SLOTS` or leave it - locked rows render as `??? LOCKED`.

### 8.3 Stamina (Dark Souls style)
Dashes/air-dashes (`STAMINA.dash`) and melee swings (`STAMINA.attack`, saber or fists) spend stamina, scaled by the class `staminaCost`. **Shooting - rapid or charged - never spends stamina.** Regen starts `regenDelay` after the last spend; hitting zero sets *exhausted* (no dash/swing until `exhaustedUntil` of the bar is refilled). HUD: long red HP bar (length grows with max HP) with a pale trail that drains after hits, green stamina bar below; boss bar is a wide bar at the bottom with the boss's name.

### 8.4 Perfect dodge
If a hit lands within `DODGE.window` (+`touchBonus` on touch) of a dash start, it is negated with probability `baseChance + luck x luckChance` (cap 95%): "PERFECT!" pop-up, ring flash, a short slow-motion beat (`fx.slow`) and a stamina refund. Failed rolls take normal damage.

### 8.5 Luck (`LUCK` in config.js; per class 0-10)
Crit chance `luck x 2%` (damage x(1.5 + 0.05 x luck)); `luck x 1.2%` chance to negate any hit ("LUCKY DODGE"); `luck x 3%` chance a killing blow leaves 1 HP ("LAST STAND", once per life); enemy drops scale with luck (health pellet `30% + 2.5% x luck`, rare big capsule `0.6% x luck`, very rare blaster module `0.4% x luck`).

### 8.6 Charged-blast VFX (v0.2.1)
The mid and max blaster shots (and Naked's flick) use a trimmed atlas at `assets/sprites/chargeblast/` packed from Mr.GoldVN's free Energy Cannon sheets (`tools/pack-chargeblast.py`). `js/beamvfx.js` draws the charge orb, muzzle burst, traveling beam/comet/flick and impact one-shots; `fx.js` adds camera kick and sprite anims. **Do not change `BLASTER` damage, speed, radius, pierce or charge times when editing this** — VFX only. Add frames by extending the packer and the `anims` names `charge orb muzzle beam mid end impact flick flickimpact`.

## 9. v0.3.0 additions

### 9.1 Stage 1 structure (`js/stages.js`, 458x23 tiles)
Mega Man X opening-highway pacing: teach movement first, then add one enemy type at a time, weakest first, then mixes, then a mini-boss and the boss.

| Section | Tiles | Teaches / contains |
|---|---|---|
| A | 0-100 | Elevated highway, **no enemies**: car wrecks (hop), gap (jump), crumble road (keep moving), dash-jump gap (Rapid), overpass pillar + chimney (wall-kick), cache |
| B | 100-150 | Hover drones only |
| C | 150-205 | Shield enforcers, then enforcer pair + drone (Wide Spread) |
| D | 205-275 | Tower: turrets, then floor spider, then walkway drones, then wall spider; high cache; Piercing over the wall-kick pit |
| E | 275-356 | Heavy mech, then mixed squads; optional hard branch (hanging wall, then spike catwalk: Overcharge, capsule, cache) |
| F | 357-400 | Lock-wall combat zone: 3 waves, ending with the JUGGERNAUT MK-II mini-boss |
| G/H | 400-457 | Capsule, boss gate, Ignis Vulture arena |

Checkpoints sit at tiles 13, 104, 262, 354 and 417 (`boss:true`). New tiles: `TILE_LOCK` (solid while a zone is active) and `TILE_CRUMBLE` (0.45 s fuse after being stood on; spreads to neighbours; resets on retry). LOCK/GATE count as solid above the map top, and there is a sky ceiling, so walls can't be overflown. The camera follows vertically (`_camTargetY`). Tile art is pre-rendered in 1024 px chunks; highway road/rail art is painted on the ground row inside `L.highway`.

### 9.2 Enemies (`js/enemies.js`)
`makeEnemy(spec)` factory. The sprite atlas is `assets/sprites/enemies/enemies.{png,json}`, drawn via `js/esprites.js` (`drawSprite`, cached tint silhouettes), built by `tools/pack-city.py`. Each enemy keeps a procedural fallback.
* **SentryTurret** `{ceil, range}`: 0.5 s telegraph, then 3-round `tshot` burst.
* **CyberSpider** `{surface: floor|wall|ceil}`: clings, drops onto the player when below, then lunges on the floor. THERMAL burns it off the surface.
* **HeavyMech** `{boss, green}`: walks and fires aimed `shell` shots (non-deflectable), with a stomp telegraph that sends `shock` ground waves both ways. Boss variant JUGGERNAUT MK-II: 150 HP, x1.35 scale, 2-3-way spread, enrages under 50 %.
* XP per kill: enforcer 12, drone 6, turret 6, spider 8, mech 25, juggernaut 70.

### 9.3 Combat zones (`game._updateZones`)
`L.zones` hold the bounds, waves and a `miniBoss` flag. Entering one raises the LOCK tiles and shows a banner. Waves spawn when the previous wave dies (`zoneEnemies`), and the HUD shows a mini-boss bar. The final wave clears the zone (ZONE CLEAR) and the locks drop.

### 9.4 Leveling (`js/leveling.js`)
`LEVEL.max=10`, `need(lv)=40+25*(lv-1)`. `leveledStats(cls,lv)` applies per-class `growth` (`classes.js`): hp, dmg multiplier, stamina, stamina regen +2/lv, luck (cap 15). Progress lives in `save.levels[classId] = {lv, xp}`, independent per class and kept on death. A level-up heals by the HP gained + 25 %, refills stamina, saves, and shows a HUD card. Shards (`pickups.js` `shard`) burst out, then home in after 0.35 s; `cache` pickups give +30.

### 9.5 Backdrop (`level.js` `Backdrop`)
Cached strips from the Warped City atlas `assets/bg/city/city.{png,json}`: skyline (x1.5), far (x1.6 with haze), near (x1.15), at increasing parallax. Animated neon billboards/monitors flicker. 12 flying vehicles in 3 depth lanes (size/speed/alpha by depth), with headlight and engine glows and a police light bar. Fog band and rain on top. `draw(ctx, cam, time, viewW, camYMax)` keeps the parallax stable under vertical camera movement.

## 10. v0.4.0: souls-like bosses (`js/soulsboss.js`)

Replaces the old flying `IgnisVulture` FSM (kept in `boss.js` only as a procedural fallback icon). Sprites: `assets/sprites/bosses/bosses.{png,json}` (built by `tools/pack-bosses.py`): `ig_*` (Ignis, Bruno Farias scythe reaper, native 80x80 cells drawn at 3x nearest-neighbour) and `gm_*`/`gr_*` (Juggernaut, Kronovi golem; `gr_` = red recolour for phase 2).

### 10.1 Framework
`SoulsBoss` runs a **move = list of timed steps** `{d, anim, f0, f1, tele, track, lockAt, vx, air, hit, on, tick, land, rec}`. Frame = lerp(f0, f1, t/d). `tele` ('red' | 'gold' | 'beamline') draws the tell (glow + `!`), `track` makes the boss face the player until `lockAt`, `hit` is a melee rect relative to the boss feet that goes through `player.hurt()` (so perfect dodge, luck and last stand apply), `rec` marks the recovery (punish) window, `air` is a ballistic leap with a `land` callback. Tempo (`speed`) scales durations: 1.0 phase 1, 1.25 phase 2.
Brain: pick a move (distance-weighted, never the same move 3x, not the last one), walk/run until the move's range is met (or give up after 1.6 s), run it, idle 0.5-0.8 s (0.3-0.6 s in phase 2).
**Poise:** `poiseMax` (Ignis 90, Juggernaut 55). Damage chips poise (x0.5 while mid-attack, x1.2 for sword). At 0: `stagger` 2.3 s (attack cancelled, 'hit'/'block' pose, +50% damage, RIPOSTE text), then poise refills and stagger is suppressed for 5 s. Poise regenerates 14/s after 3 s without a hit.
**Phase 2** at 50% HP: `transform` state (invulnerable, clears enemy projectiles, 2 s roar, banner), `pr` prefix swaps to the recoloured sprites for the golem, ember overlay for Ignis.
**Death:** `dying` (slow-mo, collapse anim, embers). Ignis shows **GREAT FOE VANQUISHED** (HUD `drawVanquished`) then calls `game.onBossDefeated` (weapon unlock/persistence unchanged); the Juggernaut calls `Enemy.die` (XP shards, drops) via `Juggernaut.finishHook`.
Contract with the game: `alive, hp, maxHp, name, title, poise, poiseMax, stagger, phase, state, begin(), takeHit(), update(), draw()` (+ `boss:true` for the zone mini-boss bar). The HUD draws the name, HP bar (with damage trail), PHASE II tag and a gold poise sliver.

### 10.2 IGNIS, THE THERMAL REAPER (640 HP, THERMAL immune, weak to CRYO x2.5)
The pack has one attack strip (atk 0-2 wind-up, 3 crescent flash, 4-5 spin/sweep, 6-7 recover), so every move is that strip timed, held, repeated or sped up, plus code VFX (`crescent` projectile in `combat.js`, ground fire waves, ember rain). Every damaging move winds up >= 0.65 s (>= 0.52 s at phase-2 tempo).
| Move | Phase | Tell | Notes |
|---|---|---|---|
| Slash | 1+ | red 0.65 s | single sweep, 4 dmg, long recovery |
| Combo | 1+ | red | slash, **feinted slash** (scythe held 0.5 s with no tell, then a 0.18 s flash), heavy finisher (6 dmg + ground wave) |
| Reap (grab) | 1+ | **gold** 0.95 s | hooking lunge, 7 dmg + grab; dash it |
| Dash-Slash | 1+ | red 0.65 s | crosses the floor with the sweep out front, 5 dmg |
| Crescent | 1+ | red 0.7 s | flaming crescent projectile (phase 2: a second one higher, jump/duck the right one) |
| Twin Crescent | 2 | red | two crescents at different heights/speeds |
| Four-hit String | 2 | red | slash, slash, feinted slash, dash-slash |
| Hellfire Wave | 2 | red 0.85 s | ground fire both ways, repeated once (jump) |
| Ember Rain | 2 | floor markers 1.05 s | pillars drop, one gap is safe |
Intro: the Death strip reversed (embers coalesce), then a wind-up roar. Death: the Death strip (dissolves into embers), then the vanquished banner. Phase 2: transform pose + hellfire.

### 10.3 JUGGERNAUT MK-II (150 HP, poise 55, lives in the F combat zone)
Punch (0.75 s tell) / Smash (punch, delayed punch, overhead slam + shockwaves) / Cannon Arm (aimed shells; 2-3 round string) / Seize (gold, 7 dmg). Phase 2 (red-lined): Overcharge Beam (red floor line 1.1 s, then a beam at shin height, jump it) and 4-shell Barrage.

### 10.4 Fairness
Every damaging move has a >= 0.5 s tell and a recovery window. A bot with timed dashes (perfect dodges) beats Vagabond in ~30 s and gets Naked to the last 10-40 HP of the boss; e2e/`soulsbot.mjs` measures this with real damage.

## 11. v0.5.0: three more classes (`tools/pack-newclasses.py`)
* **Art pipeline:** the packer reads the raw packs and builds the standard abstract anim set per class. Frames are Lanczos-downscaled (`pre`) to roster size (~42-46px tall), alpha binarised, quantised to a shared palette (Halberd/Knight), outlined with the 1px cyan edge, nearest-upscaled (`up`), trimmed and packed at atlas `scale: 1`. Atlas meta carries `heroH` (body height, copied into `heroPx`) and `fullIdle: true`.
* **No pack has a dash/roll**, so `dash` / `airdash` are built from run frames: a horizontal shear (lean) plus a stretch; the engine's cyan/magenta afterimage trail (`game.fx.afterimage`) sells the speed. Attack chains map pack attacks onto `slash1..3`; the Knight's second pack attack is its finisher (`heavy` frames), the Samurai maps its parry animation to `block`.
* **`fullIdle`:** `pickFrame` normally shows only idle frames 0/1 (the older atlases have breathing frames, not loops). Atlases with `meta.fullIdle` play their whole idle loop.
* **`comboMax` / `Player.comboDef(n)`:** all chain logic (lunge, chain window, grace, damage def, slash smear) uses `comboMax` instead of the literal 3. Class select preview cycles the same chain.
* Per-class leveling needs no change (`save.levels[classId]`, `leveledStats`). Shooting still costs no stamina; dodges and melee do.
* e2e: `e2e/newclasses.mjs` (class select, each new class run / dash / slash chain / shoot, stamina rules, webm). All e2e scripts accept `PORT` / `OUT` env vars.

## 12. v0.6.0: Stage 2 — Slag Yard (`js/stages.js` `buildYard`, `js/soulsboss.js` `ScrapColossus`)
* Stage catalogue: Neon Foundry (playable), **Slag Yard** (playable once `save.cleared.foundry` is set), Cryo Vault (teaser). `GameScene` is stage-aware (`opts.stage`, `spec.build()`, `spec.bossKind`, `spec.reward`). Dev URLs: `?play=1&stage=yard` and `?boss=1&stage=yard`.
* Backdrop theme `yard` draws the Industrial Night atlas (`assets/bg/yard/`, packed by `tools/pack-yard.py`) with 4 parallax layers and a teal haze; tiles use a teal riveted walkway palette (`Level.theme`).
* **Scrap Colossus** uses the shared souls-boss framework (intro, ≥0.5 s tells, gold grab/pull, poise/stagger/riposte, 2 s phase-2 transform, vanquish banner). Atlas `assets/sprites/bosses/colossus.*` (since v0.6.5: ATLAS-09 3D renders, see §17; the v0.6.0 pixel packer was removed). Prefixes `sc_` / `sc2_` (open core). In phase 2, hits whose source overlaps the chest core box deal ×1.75 and show **CORE!**. Weak to THERMAL (Plasma). Reward is the Arc-Lightning Whip.
* e2e: `e2e/soulsbot.mjs [class] [seconds] [--video] [stage]`.

## 13. v0.6.1
* **Facing:** the Colossus atlas is drawn from concept art that natively faces LEFT, so `ScrapColossus._drawColossus` mirrors when `facing > 0`. Hitboxes (`_strike`) already mirror by `facing`.
* **Phase 3:** `ScrapColossus.update` calls `_meltdown` when `phase === 2 && hp <= 25%` and the boss is in `fight`, so a hit that crosses both thresholds plays the phase-2 transform first. `pr` returns `sc3_` (aliases of `sc2_`), `transAnim()` returns `meltdown`. Tempo via `speed` 1 / 1.18 / 1.32.
* **New moves** in `moves()`: pound, whip, leap (uses the `air` step), magnet, grind, burst, summon (spawns `ScrapDrone` from `enemies.js` via `game.spawnScrapDrone`), gthrow (seize / lift / hurl). `pool()` gates them by phase. `_choose` skips the last 3 picks.
* **Molten pools:** `this.pools`, tick damage only to grounded players.
* **Arc whip:** `Player._fireSpecial` handles `w.id === 'arc'`; `GameScene._arcChain` adds visual `zap` projectiles (`team: 'fx'`, ignored by collision) and chained damage.
* **Fog:** `GameScene.fog` / `bossReveal`, drawn by `_drawFog` in two layers; Colossus intro extended to 6.2 s.
* **Arena platforms:** solid tiles in `buildYard` at rows 18, 15, 12.
* **Pickups:** `energy` and `chargepart` in `pickups.js`. `save.chargeShot` gates charge accumulation (`Player.canCharge`); legacy saves with `cleared.foundry` get it in `loadSave`.
* **Spikes:** `Player.spikeHit` bypasses `hurt()` (no perfect/lucky dodge, no last stand). Damage = round(32 * 0.5 * dmgTaken).

## 14. v0.6.2: Adaptive music (`js/music.js`)
* Web Audio graph in `js/audio.js`: SFX go through `sfxGain` (0.18); music goes through `musicGain` (slider × 0.55 headroom) then `musicDuck` (pause / hide / death / punch). Both hit the destination, so muting or ducking music never silences SFX.
* `MusicDirector` (`js/music.js`) keeps two looping voices so start→build is a real gain crossfade, not a cut. Modes: `start` (progress 0–0.28) → `blend` (0.28–0.52, the intermediate ramp) → `build` → `approach` (player x ≳ tile 405, or the boss checkpoint) → `battle` (intro/name bar; Colossus keeps the approach cue through the fog and crossfades around 3.4 s) → `victory` (non-looping sting when `dyingT > 1.5`). Phase 2 / 3 only lift battle gain. Death ducks to ~22%; pause to ~28%; tab hidden to silence. Retry does not restart the director; the next `update` picks the cue from the checkpoint position.
* Cue map (AAC 96 kbps stereo loops in `assets/music/`, built by `tools/encode-music.py` with 0.8 s overlap-add loop points): Foundry start *Distant Tension*, Foundry build *Constancy Part Two*, Yard start *Dark Fog*, Yard build *The Escalation*, shared approach *Ghost Processional*, shared battle + victory sting *Final Battle of the Dark Wizards*. All Kevin MacLeod, CC BY 4.0 — credit lines in `CREDITS.md` and `js/credits.js`.
* Settings: `save.musicVolume` (default 0.7) and `save.musicMuted`, edited from the pause menu. First user gesture calls `unlockAudio()` then `music.preload()`.
* e2e: `e2e/music.mjs`.

## 15. v0.6.3: Option C cue swap
* Same `MusicDirector` state machine as §14 (start → blend → build → approach → battle → victory, pause/death duck, saved volume/mute, phase gain lift). Only the encoded cues in `assets/music/` changed (`tools/encode-music.py`).
* Cue map: Foundry start *Classic Horror 1*, Foundry build *Darkest Child* (hook at 0:32), Yard start *Darkest Child var A*, Yard build later *var A*, shared approach *Ossuary 6 - Air*, shared battle *Darkest Child* climax (from 2:54) and victory sting from its ending. All Kevin MacLeod, CC BY 4.0. Option A loops were removed from the build.

## 16. v0.6.4: Scrap Colossus armor / vent system (`js/soulsboss.js`)
* `COLOSSUS_TUNING` (index = phase 1/2/3): `resist` .88/.90/.92, `ventLen` 1.6/1.35/1.15 s, `ventCd` 1.2/1.5/1.8 s, `perfectWin` .16/.14/.12 s, `dmg` x1.35/1.55/1.8, `tempo` 1.10/1.30/1.50, `recLight` .65/.55/.45, `recHeavy` 1.0/.9/.8, `combo` .20/.38/.55, `chainMax` 1/1/2, `delay` .25/.40/.50, `feint` 0/.15/.28. Scalars: `openResist` .45, `ventMult` 1.5, `coreMult` 1.5, `perfectLate` .06, `cueLead` .14, `hitCut` .4, `contact` 2 (0.7 s grace after a vent), class equaliser `sqrt(0.9/saberDmg)` capped 1.5. HP 2400, poise 1 (no stagger).
* `exposure()` returns `armored | open | vent`. `takeHit` is overridden: armored returns `'immune'` (no hit-stop) and spends the resist feedback; open/vent return `'hit'`. HP is fractional.
* `_strike` is overridden: a dash whose start is within `[stepStart - perfectWin, stepStart + perfectLate]` calls `_perfect` -> `_vent` (strike cancelled, `ventCd` armed). The step runner also supports hold (delayed) and feint steps and `_afterMove` chains. Colossus strikes call `Player.hurt(dmg, dir, game, { noPerfect: true })`, so the legacy 55% perfect-dodge roll is skipped.
* The DING cue (white flash + `sfx.snap`) fires at `perfectWin + cueLead` before real strikes only.


## 17. v0.6.5: Scrap Colossus 3D art (ATLAS-09, `tools/colossus3d/`)
* Art only, gameplay untouched (§16 tuning, hitbox 86×148, step timings, DING). The boss is pre-rendered from **ATLAS-09** (Ramon Linares, CC0) in Blender 4.2 EEVEE: `render.py` retints the model rust / furnace orange, kitbashes scrap props onto bones, applies a hunched, wider stance, and renders each frame of `poses.py` (baked clip frame ∘ FK offsets) plus per-frame anchors (feet, eye, core, heat). `pack.py` LANCZOS-downscales, adds bloom, trims and shelf-packs WebP sheets `assets/sprites/bosses/colossus-N.webp` + `colossus.json`. `render_all.sh` runs both steps' render half (two Blender processes, ~10 min on 8 CPUs).
* Same anim names and frame counts/roles as the old atlas (171 frames), so every `f0/f1` in the move scripts still lands on the same pose. `sc_` / `sc2_` / `sc3_` alias one rendered set; phase escalation (hotter core glow, red eye, embers, MELTDOWN blaze) is drawn in code at the per-frame anchors.
* Atlas format: `meta.images` (multi-sheet), `meta.smooth` (draw with image smoothing), `meta.drawScale` (world px per art px), frames `[x, y, w, h, ax, ay, sheet]`, per-anim `eye`, `core`, `heat` arrays. `esprites.drawSprite` tints these frames through one scratch canvas (no cached full-sheet tints). `ScrapColossus.scale` = `drawScale`; `artPt(kind)` mirrors anchors with facing; `coreBox()` sits on the idle core anchor.
* Baked ATLAS-09 clips: idle (Sentinel), walk (Walk), run + charge (Walk stride + forward lean; ATLAS-09 "Run" is a horizontal boost-dash, unused), hurt / vent (HitChest, core rendered open and white-hot), death (Collapse). Authored on the FK rig: slam, pound, sweep, grab, throw, breath, rain, leap, magnet, grind, burst, summon, gthrow, whip, transform, meltdown.
* Arena independence: the boss reads only `arena.x0/x1` (walk bounds) and `floorY`; all art anchors (eye, core, feet) are relative to its own feet, and no move or anchor references the arena platform positions, so a redesigned arena layout / background can be dropped into `buildYard` without touching `ScrapColossus`.

## 18. v0.6.6: FURNACE HALL (`js/furnace.js`) and Colossus pursuit
* Layout lives in `buildYard` (`L.furnace`, `L.artSkip` = cols 422-455 so the tile painter leaves the arena to `FurnaceArena`): conveyors row 18 (cols 423-427 / 450-454), brackets row 15 (429-430 / 447-448), gantries row 12 (424-428 / 449-453), vents x 431.5 / 445.5 tiles, pit cols 435-442, geysers 436.5 / 439 / 441.5, ladle row 15 sweeping centre x 433+8 .. 445-8.
* `FurnaceArena` is created in `GameScene` when `level.furnace` exists, reset in `_buildActors` (start / retry / respawn), updated before the player, drawn in three passes (`drawBack` parallax wall after the backdrop, `drawWorld` floor / pit / platforms / ladle after props, `drawFront` telegraphs + jets after the player). Constants in `FURNACE` (timings, damage fractions, belt speeds). `snapshot()` for e2e.
* Engine additions: `TILE_SLAG = 7` (a hazard tile like spikes, 25 %), `Level.movers` (moving platforms; bodies with `rideMovers` land on them in `moveBody` and get `rider`), `Player.hazardHit(game, frac, label, dir)` (frac x 32 x dmgTaken, i-frame aware, 0.9 s i-frames, knockback away from the hazard).
* Boss/pit contract: before the collapse the boss walks the full arena; afterwards its grounded bounds are its floor segment, every landing goes through `FurnaceArena.safeLandX` (snaps onto the lip in the direction of travel), and during the roar it is herded off the doomed floor to the lip away from the player. Shockwaves sink in the pit and molten pools can't sit over it.
* Pursuit (`COLOSSUS_PURSUIT` in `js/soulsboss.js`, `ScrapColossus._footwork / _choose / _aimX / _acrossPit`): stalk gap 150/130/110 px, run when > 220 px, lead 0.25/0.32/0.40 s, give-up 1.3/1.1/0.9 s, camp clock (grounded on > 40 px for 1.4/1.1/0.8 s -> `vault`, cooldown 3.5/3.0/2.5 s, reach 300 px), raised player (> 60 px) doubles ranged weights and cuts melee to 0.3x, leap vx <= 380 (long leaps arc higher up to 1.3 s), car lob <= 440 px/s, wind-up creep per move. `COLOSSUS_PURSUIT.off` / `FURNACE.off` / `FURNACE.dis` are sim A/B switches only (`bosssim.mjs --nopursuit --noarena --dis`).
