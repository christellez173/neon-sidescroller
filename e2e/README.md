Headless verification scripts (Playwright + system Chrome). They expect the game served at http://localhost:8765:
  python3 -m http.server 8765   # from the project root
  npm i playwright-core && node e2e/run.mjs
run.mjs = full flow + screenshots; bossbot.mjs = scripted boss fight; plasma.mjs = weapon/barrier/wheel; probe.mjs/touchdbg.mjs = movement probes.
Edit executablePath / OUT paths for your machine.
v064.mjs = Colossus armor/vent assertions (PORT=8812 node e2e/v064.mjs); bosssim.mjs (+ colossusbot.js) = headless time-to-kill / damage-taken sim per class (flags --n --classes --sigma --miss --lv --json); v064video.mjs = demo recording; v065video.mjs = v0.6.5 3D-art demo (screenshots-review/v065).
v066.mjs = Furnace Hall + Colossus pursuit assertions (layout tiers, hazard damage/i-frames/telegraphs, ladle mover, pursuit + vault, MELTDOWN collapse, boss never in the pit, retry reset); bosssim.mjs also reports boss travel (px/min), hazard hits and has A/B flags --nopursuit --noarena --dis vent,pour,collapse --botnohaz; v066video.mjs (+ v066director.js) = Furnace Hall demo (screenshots-review/v066).
