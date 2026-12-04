# Yule Log

A focus timer for the BUSY Bar with no numbers on it, just a little fireplace. Light the fire and get to work. The logs burn down as you work, and when the last one is ash, you're done.

![Yule Log running on the BUSY Bar emulator](docs/demo.gif)

The demo above burns each log in about 20 seconds so it fits in a GIF.

## How it works

- **Start/Pause** lights the fire. Press it again to bank the fire while you take a break, and once more to carry on.
- The fire starts with two logs. Each log burns for the time set in the app settings (10 minutes unless you change it), so a fresh fire is a 20 minute session.
- **Turn the wheel right** to push a new log onto the fire, a little further with each click. Turn it back left to pull the log off again, or just let go and it slides back by itself. Push it all the way and it drops onto the pile and catches, which adds one more log's worth of time. There's room for four logs, so a log you push at a full fire bounces off.
- **Press the wheel** to poke the fire. A poker comes in and stirs the coals with a shower of sparks, and each press while it's there pokes a different spot and livens the flames a bit more. After a few seconds it goes away. Left alone, the fire settles down to a low glow, but it won't go out while there's wood on it. Poking is only for the look. It doesn't change how long the fire lasts.
- The bottom log chars and shrinks as it burns. When it's gone, the oldest log leaning on the pile drops into its place, and if there's one lying across the top it slumps into the gap. A new log goes in wherever there's room.
- Every log on the fire chars as it burns. A fresh log starts as plain wood and slowly picks up glowing cracks.
- When the last log is gone the fire dies down to ash, quietly. Press Start to lay a new fire.
- **Back** leaves the app.

The log burn time (1, 5, 10, 15, 20 or 30 minutes) and the crackling sound are in the app settings on the bar or in the web interface. The fire crackles more when it's hot.

## Building

```sh
npm install
npm run build         # dist/ca.jonotron.busyyule.tgz
npm run app:install   # install it on a BUSY Bar connected over USB
npm run app:run
```

## The fire

Nothing here is drawn by hand. `tools/fire.ts` runs a small heat simulation: every burning bit of wood and the coal bed under the logs give off heat, and the heat rises, drifts and cools a little each frame. The colour of each cell comes from how hot it is, so the flames only grow out of wood that's actually on the fire. The generator runs it ahead of time and writes the frames straight into BUSY's `.anim` format, one named section per state of the fire: how many logs are on it, how far the bottom one has burned and how hot it is, plus a few one-off moments like a new log catching, a log settling or the fire going out. The app only asks the bar to switch sections when one of those changes, so the flames run at 10 fps on the device without a request for every frame. The log you push in, the poker, the sparks and the glowing cracks on the upper logs are drawn live, as small bitmaps on top, and only when they change. `src/hearth.ts` holds the log shapes, and both the generator and the app use it, so the log you push in matches the ones already on the fire.

`tools/crackle.ts` makes a few short crackle clips as raw PCM, which is what `.snd` files are, and the app plays them at random. `tools/icons.ts` makes the two app icons.

The generated files are committed, because the apps catalog runs `busy-cli build` without running npm scripts. After changing a tool, regenerate them:

```sh
npm run assets
```

Pass a folder as the second argument to `tools/fire.ts` to also get every frame as a scaled-up PNG:

```sh
node tools/fire.ts src/animations/fire.anim /tmp/fire-preview
```

## License

MIT
