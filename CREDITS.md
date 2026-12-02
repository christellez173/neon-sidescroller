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

## Tools
Capacitor (Android wrapper), Pillow (atlas packing), Playwright (headless tests).
