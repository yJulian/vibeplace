# Vibeplace

An interactive 3D fireplace in your browser, powered by WebGPU. Or a campfire, in the forest or on a meadow.

**[Light the fire →](https://yjulian.github.io/vibeplace/)**

- A combustion and fluid simulation drives the flames, and the fire spreads from log to log.
- Firelight and moonlight are ray traced through the scene.
- Three scenes share the same simulation: a living room, a forest clearing and a meadow under the stars.
- Take a seat by the fire and look around, up to the stars if you like.
- Firelighters and spirit get the fire going faster.
- Logs have physics: keep adding wood until the fireplace overflows and they roll across the floor.
- The crackling is synthesized live, without any audio files.

## Controls

| Input                         | Action                                      |
| ----------------------------- | ------------------------------------------- |
| Drag or arrow keys            | Look around                                 |
| Scroll, pinch or `+` and `-`  | Zoom                                        |
| Click the fire, or **Stir**   | Stir the embers                             |
| Click a seat, or **Sit down** | Sit down, `Esc` stands up                   |
| **Add wood**                  | Add a log, hold to keep adding              |
| **Armful**                    | Add eight logs at once                      |
| **Firelighter**               | Click the wood to put down firelighters     |
| **Spirit**                    | Hold the pointer on wood or fire to pour    |
| **Relight**                   | Put the fire out and pick where to light it |
| **Tidy up**                   | Remove added logs and refill the wood stack |

You need a browser with WebGPU, such as a current Chrome or Edge, or Safari 26 or later, and a reasonably fast GPU.

## Development

Requires Node.js 22.12 or later.

```sh
npm install
npm run dev      # start the development server
npm run build    # build into dist/
npm run preview  # serve the build locally
npm run lint     # check the code with ESLint
npm run format   # format everything with Prettier
```

## Project structure

| Path            | Content                                                            |
| --------------- | ------------------------------------------------------------------ |
| `src/main.js`   | Startup and frame loop                                             |
| `src/fire.js`   | State of the fire, connects wood physics and simulation            |
| `src/wood.js`   | Wood physics on the CPU                                            |
| `src/camera.js` | Orbit around the fire and view from the seats                      |
| `src/scenes/`   | The scenes, see below                                              |
| `src/gpu/`      | WebGPU renderer, simulation and their resources                    |
| `src/shaders/`  | WGSL shaders: `render/` for the image, `sim/` for fire and burning |

### Adding a scene

Scenes only describe surroundings; fire, wood physics and renderer are the same everywhere. `#forest` in the URL opens a scene directly.

1. Create `src/scenes/<name>/index.js` with an `id`, a `name` and a `build()` function, and add it to `src/scenes/index.js`.
2. Outdoors, `createCampfire()` from `src/scenes/campfire/` provides the fire with its stone ring, seats, woodpile and physics. `src/scenes/meadow/` is a compact example: it adds a tent, a sky and the look of the ground.
3. For a different kind of fireplace, define everything as `src/scenes/fireplace/` does: primitives (`geometry.js` has boxes, cylinders, balls, tents and conifer branches), collisions, seats, the place of the fire, and the WGSL functions listed in `src/shaders/index.js`.

## Deployment

Every push to `main` is checked, built and published to GitHub Pages by [a GitHub Actions workflow](.github/workflows/deploy.yml).
