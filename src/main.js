import './style.css';
import { createAdaptiveQuality } from './adaptive-quality.js';
import { createBottle } from './bottle.js';
import { createCamera } from './camera.js';
import {
  onSceneOpened,
  readSettings,
  setupControls,
  showDefaultHelp,
  showHelp,
  wakeControls,
} from './controls.js';
import { createFire } from './fire.js';
import { createFrameUniforms } from './frame-uniforms.js';
import { createRenderer } from './gpu/renderer.js';
import { buildScene, scenes } from './scenes/index.js';
import { sound } from './sound.js';
import { clamp } from './vector.js';

const MIN_FRAME_TIME = 10.5; // ms; at most ~90 fps saves power and keeps the simulation even
const IGNITION_FRAME = 25; // the fire lights itself once the first frames are done
const REVEAL_FRAME = 20;

const canvas = document.getElementById('scene');
const message = document.getElementById('message');

// The running scene; controls always talk to the current one
const app = { scenes, session: null, openScene };
let opening = 0;

function showMessage(title, text) {
  message.hidden = false;
  message.querySelector('h2').textContent = title;
  message.querySelector('p').textContent = text;
}

function showFailure(title, text) {
  showMessage(title, text);
  document.body.classList.remove('idle');
}

async function requestDevice() {
  if (!navigator.gpu) {
    showFailure(
      'This browser does not support WebGPU',
      'Open this page in a current version of Chrome, Edge or Safari (26 or later). On Linux, WebGPU may need to be enabled first.',
    );
    return null;
  }
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
  if (!adapter) {
    showFailure(
      'No suitable graphics card found',
      'WebGPU is available but cannot access the GPU. Check that hardware acceleration is enabled in your browser.',
    );
    return null;
  }
  return adapter.requestDevice();
}

// Replaces the current scene. Each one gets its own GPU device, so closing it frees everything at once
async function openScene(id) {
  const info = scenes.find((scene) => scene.id === id) ?? scenes[0];
  const attempt = ++opening;
  app.session?.close();
  showMessage('Lighting the fire', 'Compiling shaders.');
  try {
    const device = await requestDevice();
    if (!device) return;
    if (attempt !== opening) return device.destroy();
    const session = await createSession(device, buildScene(info));
    if (attempt !== opening) return session.close();
    app.session = session;
    onSceneOpened(app);
    session.run();
  } catch (e) {
    if (attempt !== opening) return;
    console.error(e);
    showFailure('The fire could not be lit', String(e.message || e));
  }
}

async function createSession(device, scene) {
  let closed = false;
  device.lost.then(({ reason }) => {
    if (closed || reason === 'destroyed') return;
    closed = true;
    showFailure('Lost connection to the graphics card', 'Reload the page to light the fire again.');
  });
  device.onuncapturederror = (e) => console.error(e.error.message);

  const renderer = await createRenderer(device, canvas, scene);
  const camera = createCamera(scene.camera);
  const fire = createFire(scene, renderer, {
    onLit: showDefaultHelp,
    onBurnedDown() {
      showHelp('The fire has burned down. “Relight” stacks fresh wood.');
      wakeControls();
    },
  });
  const bottle = createBottle(scene, renderer);
  const packUniforms = createFrameUniforms();
  const updateQuality = createAdaptiveQuality();
  let frame = 0;
  let time = 0;
  let lastFrameTime = 0;

  function onFrame(now) {
    if (closed) return;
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
    if (bottle.update(dt, camera.view.position)) fire.settle = Math.max(fire.settle, 4);
    if (bottle.flow > 0.5) fire.flareUp(time);
    if (frame === IGNITION_FRAME && !fire.awaitingIgnition) fire.ignite();
    renderer.writeUniforms(
      packUniforms({
        view: camera.view,
        cameraMoving,
        fire,
        bottle,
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
    sound.tick(Math.min(1.2, flames * fire.ember * 1.5), fire.ember, settings.draft);

    const statsFrame = frame;
    renderer.render({
      frame,
      logCount: fire.wood.list.length,
      solidsChanged: fire.solidsChanged,
      onStats: (stats) => fire.applyStats(stats, statsFrame),
    });
    fire.solidsChanged = false;
    if (frame++ === REVEAL_FRAME) message.hidden = true;
  }

  return {
    scene,
    camera,
    fire,
    bottle,
    run: () => requestAnimationFrame(onFrame),
    close() {
      closed = true;
      device.destroy();
    },
  };
}

setupControls(canvas, app);
const sceneInUrl = () => location.hash.slice(1);
addEventListener('hashchange', () => {
  if (sceneInUrl() !== app.session?.scene.id) openScene(sceneInUrl());
});
openScene(sceneInUrl());
