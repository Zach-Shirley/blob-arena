# Blob Arena

A grow-by-eating arena against bots. You're a blob of wet paint on a sheet of paper: swallow the smaller, dodge the bigger, split to catch prey, spit paint into tacks to fire them at giants. In Flip mode the page **flips** every half minute, and small eats big.

**Play:** https://zach-shirley.github.io/blob-arena/

## How to play

- **Move:** point with the mouse, use WASD or the arrows, or drag a thumb anywhere on a phone.
- **Split:** click, Space, or the SPLIT button (or tap with a second finger). Every piece big enough throws half of itself forward. Pieces flow back together after a wait that grows with size; the HUD counts it down.
- **Spit paint:** right-click, E, or the SPIT button; hold to keep spitting. Spat paint can be eaten by anyone.
- **Tacks** are spiky pins stuck in the page. A blob bigger than a tack that rolls over one bursts into pieces. Smaller blobs can hide under them. Spit paint into a tack 7 times and it fires a new tack the way you spat.
- **Read the faces.** Scared cells are food for your biggest piece. Angry cells with a red ring can eat it. A dashed red ring means that cell could split onto you.
- **Catch-up:** while you are far behind, paint on the page is worth up to 3 times more and runs to you from further away. It eases off and ends for good once you reach the size of the blob a third of the way down the board (never less than 220 or more than 420). Bots never get it, and spat paint is never multiplied. The paint it applies to is ringed in gold. Your card names the blob one place ahead, and its name is gold on the page.
- **Bigger is slower,** and big blobs slowly dry out.
- **Modes:** *Flip* (the page flips; small bites big for a few seconds and nobody can be finished off), *Classic* (no Flip), *Doodle* (calm: fewer, gentler bots, extra paint, almost no drying) and *Frenzy* (four minutes, crowds, quick merges, a Flip every 19 seconds, ranked at the bell).
- **Easy, Normal, Hard** change how many bots there are, how big the leader starts, and how quickly bots notice, chase, flee, split at you, shoot tacks and plan for the Flip. Easy and Normal give you one free escape per run.
- **Stickers:** 16 achievements, kept in a sticker book. Most unlock a skin (Polka, Candy, Marbled, Speckled, Watercolour, Gingham, Confetti, Gold leaf, Rainbow, Night ink).
- P or Esc pauses, M mutes. Your best size for each mode and level is saved on your device.

## Run it locally

```
npm install
npm run dev     # http://127.0.0.1:5797
npm test
npm run build   # relative paths, so dist/ runs from any folder
```

## How it works

TypeScript and Vite, drawn on a 2D canvas, with no runtime dependencies, server, accounts or service worker. Storage keys start with `blob-arena.`; saves from the first version (level, colour, sound, bests, games) still load, and Flip-mode bests keep their old keys.

- `src/world.ts`: the simulation, apart from drawing. A blob owns up to 16 cells. Drops sit in a uniform grid. Bots weigh 16 headings using only what is near them, split at prey they can reach, steer round tacks (or hide behind them), line up tack shots at giants, and treat the player like any other blob.
- `src/render.ts`: cells, faces, skins, tacks, paint trails that soak into the paper, and the ink flood.
- `src/meta.ts`: stickers and skins.
- `src/audio.ts`: all music and sound, synthesised with Web Audio.
- `src/main.ts`: input, menus, stickers and saving.

## Rights

All rights reserved; source is public to read.
