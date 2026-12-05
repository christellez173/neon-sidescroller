# Credits

**NEON OVERDRIVE X** — game code, design and documentation by Chris Tellez.

## Character art (used under each author's free license)

* **Vagabond** — *2D Action Platformer Sci-Fi Character - Vagabond* by **pixramen**
  https://pixramen.itch.io/2d-action-platformer-sci-fi-vagabond
  License (per the itch.io page): free; commercial use allowed; credit optional; do not resell the pack. Only the converted frames the game uses are included
  (`assets/sprites/vagabond/`), re-packed into an atlas with a 1px neon outline added. The **NAKED** class (`assets/sprites/naked/`) is a derivative of the same frames, recoloured grey with the sword and slash effects removed.
* **Striker** — *Cyberpunk Character Pack* (free Striker character) by **OcO**
  https://oco.itch.io/cyberpunk-character-pack
  License (per the itch.io page): the Striker is free; use and modify in commercial projects; please do not resell the assets individually; credit by the author's username (OcO). Only the frames used are included (`assets/sprites/striker/`), re-packed into an atlas with a 1px neon outline added.

The raw packs are **not** redistributed in this repository; `tools/pack-vagabond.py` and `tools/pack-striker.py` rebuild the atlases from a locally downloaded copy.


## Visual effects

* **Energy Cannon** frames (charge-up, muzzle, beam, impact) — *Pixel Beam VFX Pack* by **Mr.GoldVN** (mrgolddevk4)
  https://mrgoldvn.itch.io/pixel-beam-vfx-pack
  License (LICENSE.txt in the pack, also stated on the itch.io page): free ($0); use and modify in personal and commercial projects, royalty-free; credit appreciated (not required) as "VFX by mrgolddevk4"; do not resell or redistribute the assets as an asset pack. Only the Energy Cannon frames the game uses are included (`assets/sprites/chargeblast/`), re-packed into a trimmed atlas. Procedural glow, trails, sparks and the Naked "flick" crescent are derived from those frames. The raw pack is **not** redistributed; `tools/pack-chargeblast.py` rebuilds the atlas from a locally downloaded copy.

## Enemies & city (v0.3.0)

* **Warped City** by **ansimuz** (Luis Zuno). https://ansimuz.itch.io/warped-city
  License: **CC0 / public domain** (per the itch.io page and the pack's notes). Used: the skyline, far and near buildings, flying vehicles (police, red, truck, yellow), neon signs/monitors/antenna props, drone, turret, explosion and shot sprites. The **Riot Shield Enforcer** sprite is a recolour of the pack's hero (steel-blue jacket and hair; the shield and visor are procedural).
* **Spider Drone** by **Vivicat**. https://vivicat.itch.io/spider-drone
  License (per the itch.io page): free; use and modify in commercial and non-commercial projects; do not redistribute or resell the raw asset. Used for the **Cyber-Spider** (idle/walk/attack/hurt/death).
* **Mecha Sci-fi Robotic Pixel Art (Mech4)** by **Aralepixel**. https://aralepixel.itch.io/mecha-sci-fi-robotic-pixel-art-cluster-object
  Free ($0) download; the itch.io page permits use in games (credit given here); do not resell the raw assets. Used for the **Heavy Mech** (red) and **JUGGERNAUT MK-II** (green variant).

Only the frames used are included, re-packed into `assets/sprites/enemies/enemies.*` and `assets/bg/city/city.*`. The raw packs are **not** redistributed; `tools/pack-city.py` rebuilds both atlases from local copies.

## Bosses (v0.4.0)

* **Ignis** uses **Free - Pixel Art Character Boss** by **Bruno Farias**. https://bruno-farias.itch.io/sidescroller-character-boss
  License (per the itch.io page): free for personal and commercial use, modification allowed. Used: Idle/Move, Attack, Hit, Death (drawn 3x nearest-neighbour; the Appear animation is the Death strip reversed; fire VFX and crescent projectiles are drawn in code).
* **Juggernaut MK-II** uses **Boss: Mecha-Stone Golem [FREE]** by **Kronovi-**. https://darkpixel-kronovi.itch.io/mecha-golem-free
  License (per the itch.io page): free; commercial and non-commercial use, editing allowed, credit appreciated; reselling/redistributing the pack is prohibited. Used: all body animations, plus a red recolour for phase 2.

Only the frames used are included (`assets/sprites/bosses/`); `tools/pack-bosses.py` rebuilds the atlas from local copies of the packs.

## Tools
Capacitor (Android wrapper), Pillow (atlas packing), Playwright (headless tests).

## Classes (v0.5.0)

* **HALBERDIER** uses the free Halberd Warrior sprite sheets (x256 platformer set, 3D-rendered) by **Engvee**. https://engvee.itch.io/free-sideview
  License (per the itch.io page): free, commercial and non-commercial use, quantity not limited. Downscaled to ~46px, palette-quantised and given the 1px neon outline so it sits with the pixel roster; the dash is a leaned, stretched run cycle.
* **SAMURAI** uses **Samurai Ossan** by **Banuar**. https://banuar.itch.io/samurai-ossan
  License (per the itch.io page): CC0 / public domain (credit given here anyway). Used: idle, run, jump, fall, three attacks, parry, hurt, death; the katana is drawn as a neon blade by the outline pass. Dash = leaned run frames plus the engine's afterimages.
* **KNIGHT** uses **Hero Knight** by **LuizMelo**. https://luizmelo.itch.io/hero-knight
  License: Creative Commons Zero (CC0), per the pack's License.txt. Used: idle, run, jump, fall, attack 1-2, take hit, death. Dash = leaned run frames plus afterimages.

The three class atlases (`assets/sprites/{halberd,samurai,knight}/`) are rebuilt from locally downloaded packs by `tools/pack-newclasses.py`; the raw packs are **not** redistributed.

## Stage 2 — Slag Yard (v0.6.0)

* **Industrial Night** parallax background by **ansimuz** (Luis Zuno). Packed from the OpenGameArt "Industrial Night - Parallax Background" set (layers only).
  License: **CC0 / public domain** (per the pack's `license.txt`). Credit given here anyway. Used: the four seamless layers (sky, far buildings, mid buildings, foreground scaffolding), scaled 2x nearest-neighbour into `assets/bg/yard/`.
* **Scrap Colossus** (v0.6.5+) is pre-rendered from **ATLAS-09** by **Ramon Linares**, **CC0 1.0** (models, textures, rig and baked animations). https://github.com/RamonLinares/atlas-09
  Retinted to rust / furnace orange, kitbashed with scrap (crushed car hulk, plates, exhaust stacks, hip chain, furnace eye slit) and posed for every move with `tools/colossus3d/` (Blender 4.2 EEVEE, smooth high-res: LANCZOS downscale + bloom). Baked ATLAS-09 clips used: Sentinel (idle), Walk (walk, plus leaning run and charge strides), HitChest (overheat vent), Collapse (death); all other attacks and the phase transforms were authored on its FK rig. CC0 needs no attribution, it is credited anyway. Per its README the mesh was reconstructed and retopologised with Tripo, then prepared and rigged in Blender by the author.
  (v0.6.0–v0.6.4 used an original pixel sprite made from concept art; it has been replaced.)

* **Furnace Hall** arena (v0.6.6): the back wall (`assets/bg/furnace/`) is original procedural pixel art generated by `tools/gen-furnace.py` (this project, CC0). Conveyors, gantries, the crane ladle, slag pit, vents and geysers are drawn in code (`js/furnace.js`). No third-party assets.

## Music (v0.6.3)

Adaptive stage music, Option C hybrid (gothic orchestra with a recurring leitmotif). All tracks by **Kevin MacLeod** (incompetech.com), licensed under **Creative Commons: By Attribution 4.0 License**
http://creativecommons.org/licenses/by/4.0/

Exact credit lines for the tracks now used:

> "Classic Horror 1" Kevin MacLeod (incompetech.com) Licensed under Creative Commons: By Attribution 4.0 License http://creativecommons.org/licenses/by/4.0/
> "Darkest Child" Kevin MacLeod (incompetech.com) Licensed under Creative Commons: By Attribution 4.0 License http://creativecommons.org/licenses/by/4.0/
> "Ossuary 6 - Air" Kevin MacLeod (incompetech.com) Licensed under Creative Commons: By Attribution 4.0 License http://creativecommons.org/licenses/by/4.0/

Used in-game (looped AAC excerpts in `assets/music/`, packed by `tools/encode-music.py`):

* Stage 1 (Neon Foundry) start — *Classic Horror 1*
* Stage 1 mid / build — *Darkest Child* (the hook)
* Stage 2 (Slag Yard) start — *Darkest Child var A* (official alternate arrangement of the same work)
* Stage 2 mid / build — *Darkest Child var A* (later, fuller section)
* Boss approach (both stages) — *Ossuary 6 - Air*
* Boss battle and victory sting (both stages) — *Darkest Child* (climax / ending)

*Darkest Child* is the leitmotif: mid-stage states the theme, and the boss fight returns to it at a louder climax. v0.6.2 shipped Option A (Distant Tension, Constancy Part Two, Dark Fog, The Escalation, Ghost Processional, Final Battle of the Dark Wizards); those cues were replaced in this release and are no longer in the build.

The full original MP3s are **not** redistributed; only the encoded loops the game plays are included. The same credit lines also appear on the in-game Credits screen (CREDITS on stage select).
