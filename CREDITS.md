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

* **Ignis** uses the **FREE 2D Sideview Boss Creature** by **Engvee**. https://engvee.itch.io/free-2d-sideview-boss-creature
  License (per the itch.io page): free, commercial and non-commercial use, quantity not limited. 3D model by Maksim Bugrimov (https://www.artstation.com/maxbugor). Used: Idle, Walk, Run, Attack 1-3, Jump, Shout, Hit, Death, Appear (x192 sheets, downscaled 0.75, ember-tinted at runtime).
* **Juggernaut MK-II** uses **Boss: Mecha-Stone Golem [FREE]** by **Kronovi-**. https://darkpixel-kronovi.itch.io/mecha-golem-free
  License (per the itch.io page): free; commercial and non-commercial use, editing allowed, credit appreciated; reselling/redistributing the pack is prohibited. Used: all body animations, plus a red recolour for phase 2.

Only the frames used are included (`assets/sprites/bosses/`); `tools/pack-bosses.py` rebuilds the atlas from local copies of the packs.

## Tools
Capacitor (Android wrapper), Pillow (atlas packing), Playwright (headless tests).
