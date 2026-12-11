# Blob Arena

A grow-by-eating arena against bots. You're a blob of wet paint on a sheet of paper: swallow the smaller, dodge the bigger. Then the page **flips**, and small eats big.

**Play:** https://zach-shirley.github.io/blob-arena/

## How to play

- **Move:** point with the mouse, use WASD or the arrows, or drag a thumb anywhere on a phone.
- **Dash:** click, Space, or the DASH button (or a tap with a second finger). It spits out a little paint to shoot you forward.
- **Read the faces.** Scared blobs are food. Angry blobs with a red ring can eat you. Plain faces are too close in size to eat or be eaten, so you bump.
- **Little droplets** drift about for anyone to gulp. They nip during a Flip.
- **Bigger is slower**, and big blobs slowly dry out.
- **The Flip:** about 20 seconds in, and then after every 30 seconds of normal play, the page turns to ink, and for 9 seconds the food chain reverses. Small blobs take bites out of bigger ones, up to 12% at a time. An arrow points you at the nearest giant. Nobody can be finished off during a Flip. About a second after it ends, big eats small again, so get clear.
- **Easy, Normal, Hard** change how many bots there are, how big they start, and how quickly they notice, chase, flee, dash and plan for the Flip.
- **One free escape:** on Easy and Normal, the first blob to swallow you each run loses its grip and you squirt out. On Hard there's no second chance.
- P or Esc pauses, M mutes. Your best size on each level is saved on your device.

## Run it locally

```
npm install
npm run dev     # http://127.0.0.1:5797
npm test
npm run build   # relative paths, so dist/ runs from any folder
```

## How it works

TypeScript and Vite, drawn on a 2D canvas, with no runtime dependencies, server, accounts or service worker. Storage keys start with `blob-arena.`.

- `src/world.ts`: the simulation, apart from drawing. Bots weigh 16 headings using only what is near them, and treat the player like any other blob.
- `src/render.ts`: blobs, faces, paint trails that soak into the paper, and the ink flood.
- `src/audio.ts`: all music and sound, synthesised with Web Audio.
- `src/main.ts`: input, menus and saving.

## Rights

All rights reserved; source is public to read.
