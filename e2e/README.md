Headless verification scripts (Playwright + system Chrome). They expect the game served at http://localhost:8765:
  python3 -m http.server 8765   # from the project root
  npm i playwright-core && node e2e/run.mjs
run.mjs = full flow + screenshots; bossbot.mjs = scripted boss fight; plasma.mjs = weapon/barrier/wheel; probe.mjs/touchdbg.mjs = movement probes.
Edit executablePath / OUT paths for your machine.
