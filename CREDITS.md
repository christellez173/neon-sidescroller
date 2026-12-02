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

## Tools
Capacitor (Android wrapper), Pillow (atlas packing), Playwright (headless tests).
