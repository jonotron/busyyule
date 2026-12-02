# Yule Log

A focus timer for the BUSY Bar that looks like a little fireplace. Light the fire and get to work. When the last log has burned down, the session is over.

![Yule Log running on the BUSY Bar emulator](docs/demo.gif)

The demo above is a one-minute session so it fits in a GIF.

## How it works

- **Start/Pause** lights the fire and starts the session. The fire flares up when you stoke it. Press it again to bank the fire to a glow while you take a break.
- **Turn the wheel** to build up the bar under the timer. Fill it and a fresh log drops onto the fire, which buys you another third of a session. Stop short and the bar slowly falls back.
- The fire starts with three logs, and each one burns for a third of the session. You can't stack more than three logs, so the most time on the fire is one full session.
- When the fire goes out you hear a soft chime. Press Start to lay a new fire.
- **Back** leaves the app.

The session length (15, 25, 45 or 60 minutes) is in the app settings on the bar or in the web interface.

## Building

```sh
npm install
npm run build         # dist/com.twostoryrobot.yulelog.tgz
npm run app:install   # install it on a BUSY Bar connected over USB
npm run app:run
```

## The fire

Nothing here is drawn by hand. `tools/fire.ts` draws the logs and the flames with a bit of looping noise and writes them straight into BUSY's `.anim` format, one named section per fire state (`burn-3`, `rest-2`, `flare-1`, `add-3`, `embers`, `out` and so on). The app only asks the bar to switch sections when something changes, so the flames run at 10 fps on the device without the app sending a request for every frame. The time is a countdown element, which the bar also updates itself.

`tools/chime.ts` makes the end-of-session sound as raw PCM, which is what `.snd` files are, and `tools/icons.ts` makes the two app icons.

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
