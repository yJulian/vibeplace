import './style.css';
import { createAdaptiveQuality } from './adaptive-quality.js';
import { createCamera } from './camera.js';
import { readSettings, setupControls, showDefaultHelp, showHelp, wakeControls } from './controls.js';
import { createFire } from './fire.js';
import { createFrameUniforms } from './frame-uniforms.js';
import { createRenderer } from './gpu/renderer.js';
import { sound } from './sound.js';
import { clamp } from './vector.js';
import { wood } from './wood.js';

const MIN_FRAME_TIME = 10.5; // ms; at most ~90 fps saves power and keeps the simulation even
const IGNITION_FRAME = 25; // the fire lights itself once the first frames are done
const REVEAL_FRAME = 20;

const canvas = document.getElementById('scene');
const message = document.getElementById('message');

function showFailure(title, text) {
  message.hidden = false;
  message.querySelector('h2').textContent = title;
  message.querySelector('p').textContent = text;
  document.body.classList.remove('idle');
}

async function start() {
  if (!navigator.gpu)
    return showFailure(
      'This browser does not support WebGPU',
      'Open this page in a current version of Chrome, Edge or Safari (26 or later). On Linux, WebGPU may need to be enabled first.',
    );
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
  if (!adapter)
    return showFailure(
      'No suitable graphics card found',
      'WebGPU is available but cannot access the GPU. Check that hardware acceleration is enabled in your browser.',
    );
  const device = await adapter.requestDevice();
  let deviceLost = false;
  device.lost.then(({ reason }) => {
    deviceLost = true;
    if (reason !== 'destroyed')
      showFailure('Lost connection to the graphics card', 'Reload the page to light the fire again.');
  });
  device.onuncapturederror = (e) => console.error(e.error.message);

  const renderer = await createRenderer(device, canvas);
  const camera = createCamera();
  const fire = createFire(renderer, {
    onLit: showDefaultHelp,
    onBurnedDown() {
      showHelp('The fire has burned down. “Relight” stacks fresh wood.');
      wakeControls();
    },
  });
  setupControls(canvas, camera, fire);
  const packUniforms = createFrameUniforms();
  const updateQuality = createAdaptiveQuality();
  let frame = 0;
  let time = 0;
  let lastFrameTime = 0;

  function onFrame(now) {
    if (deviceLost) return;
    requestAnimationFrame(onFrame);
    if (renderer.busy || now - lastFrameTime < MIN_FRAME_TIME) return;
    const frameTime = lastFrameTime ? now - lastFrameTime : 16;
    lastFrameTime = now;
    const dt = clamp(frameTime / 1000, 0.004, 0.033);
    time += dt;

    const historyLost = renderer.resize(updateQuality(frameTime));
    const { width, height } = renderer;
    const cameraMoving = camera.update(dt, width / height);
    const settings = readSettings();
    const flames = Math.sqrt(settings.flames) * 1.15 + 0.12 * fire.boost;
    fire.update(dt, time, frame);
    if (frame === IGNITION_FRAME && !fire.awaitingIgnition) fire.ignite();
    renderer.writeUniforms(
      packUniforms({
        view: camera.view,
        cameraMoving,
        fire,
        flames,
        settings,
        width,
        height,
        time,
        dt,
        frame,
        historyLost,
      }),
    );
    fire.impulse.strength = 0;
    sound.tick(Math.min(1.2, flames * fire.ember * 1.5), fire.ember);

    const statsFrame = frame;
    renderer.render({
      frame,
      logCount: wood.list.length,
      solidsChanged: fire.solidsChanged,
      onStats: (stats) => fire.applyStats(stats, statsFrame),
    });
    fire.solidsChanged = false;
    if (frame++ === REVEAL_FRAME) message.hidden = true;
  }
  requestAnimationFrame(onFrame);
}

start().catch((e) => {
  console.error(e);
  showFailure('The fire could not be lit', String(e.message || e));
});
