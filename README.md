# Vibeplace

An interactive 3D fireplace in your browser, powered by WebGPU.

**[Light the fire →](https://yjulian.github.io/vibeplace/)**

- A combustion and fluid simulation drives the flames, and the fire spreads from log to log.
- Firelight and moonlight are ray traced through the room.
- Logs have physics: keep adding wood until the fireplace overflows and they roll across the floor.
- The crackling is synthesized live, without any audio files.

## Controls

| Input                        | Action                                      |
| ---------------------------- | ------------------------------------------- |
| Drag or arrow keys           | Look around                                 |
| Scroll, pinch or `+` and `-` | Zoom                                        |
| Click the fire, or **Stir**  | Stir the embers                             |
| **Add wood**                 | Add a log, hold to keep adding              |
| **Relight**                  | Put the fire out and pick where to light it |
| **Tidy up**                  | Remove added logs and refill the wood stack |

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

| Path           | Content                                                            |
| -------------- | ------------------------------------------------------------------ |
| `src/main.js`  | Startup and frame loop                                             |
| `src/fire.js`  | State of the fire, connects wood physics and simulation            |
| `src/wood.js`  | Wood physics on the CPU                                            |
| `src/room.js`  | Furniture and masonry                                              |
| `src/gpu/`     | WebGPU renderer, simulation and their resources                    |
| `src/shaders/` | WGSL shaders: `render/` for the image, `sim/` for fire and burning |

## Deployment

Every push to `main` is checked, built and published to GitHub Pages by [a GitHub Actions workflow](.github/workflows/deploy.yml).
