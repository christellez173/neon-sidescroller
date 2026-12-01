# NEON OVERDRIVE X — System Architecture

Mega Man X7-inspired cyberpunk action-platformer for Android. This doc covers the runtime architecture, the player state machines, weapon switching, the elemental damage matrix, and the design of all 4 enemy archetypes, 3 stages and 3 bosses. The vertical slice in this repo implements Stage 1 (Neon Foundry / Ignis Vulture); everything else here is specced so it plugs into the same systems.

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
