import { pickSeat, pickWood } from './picking.js';
import { sound } from './sound.js';

const IDLE_DELAY = 6000; // ms until the controls fade out
const CLICK_TOLERANCE = 5; // px a pointer may move during a click

const $ = (id) => document.getElementById(id);
let defaultHelp = '';

export const showDefaultHelp = () => showHelp(defaultHelp);
export const showHelp = (text) => ($('help').innerText = text);

// What a click on the wood does, apart from stirring. Each tool has a button of the same name
const TOOLS = {
  relight:
    'The fire is out. Click any piece of wood to light it, or prepare it with firelighters and spirit first.',
  firelighter: 'Click the wood to put down firelighters. They catch quickly and burn for about a minute.',
  spirit: 'Hold the pointer on the wood or the fire to pour. Only ever do this to a simulated fire!',
};

let idleTimer;
let tool = null;

// Shows the controls and hides them again after a while without input
export function wakeControls() {
  document.body.classList.remove('idle');
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => tool || document.body.classList.add('idle'), IDLE_DELAY);
}

// Slider values from 0 to 1
export const readSettings = () => ({
  flames: $('flames').value / 100,
  draft: $('draft').value / 100,
  moonlight: $('moonlight').value / 100,
});

// Adapts texts, menu and sound to the scene that was just opened
export function onSceneOpened({ session: { scene } }) {
  defaultHelp = `Drag to look around, scroll to zoom, click the fire to stir the embers.\nClick a seat to sit down. ${scene.overflowHint}`;
  selectTool(null);
  showDefaultHelp();
  sound.setAmbience(scene.ambience);
  $('scene').setAttribute('aria-label', `${scene.label}. Arrow keys look around, plus and minus zoom.`);
  for (const button of $('scenes').children)
    button.setAttribute('aria-pressed', button.dataset.scene === scene.id);
  showSeat(null);
}

function selectTool(name) {
  tool = name;
  for (const id of Object.keys(TOOLS)) $(id).setAttribute('aria-pressed', id === name);
  $('scene').classList.toggle('pick', !!name);
  $('marker').hidden = true;
  if (name) showHelp(TOOLS[name]);
  else showDefaultHelp();
}

function showSeat(seat) {
  $('sit').textContent = seat ? 'Stand up' : 'Sit down';
  $('sit').setAttribute('aria-pressed', !!seat);
}

export function setupControls(canvas, app) {
  // Always the current scene. The message covers the page while there is none
  const current = () => app.session;

  setupScenes();
  setupSliders();
  setupAddWood();
  setupButtons();
  setupPointer();
  setupKeyboard();
  for (const type of ['pointermove', 'pointerdown', 'keydown', 'focusin', 'wheel'])
    addEventListener(type, wakeControls, { passive: true });
  wakeControls();

  function setupScenes() {
    for (const { id, name } of app.scenes) {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.scene = id;
      button.textContent = name;
      button.addEventListener('click', () => (location.hash = id));
      $('scenes').append(button);
    }
  }

  // While the fire waits for its light, leaving another tool leads back to lighting it
  function toggleTool(name) {
    const { fire } = current();
    if (name === tool) selectTool(name !== 'relight' && fire.awaitingIgnition ? 'relight' : null);
    else selectTool(name);
    wakeControls();
  }

  function toggleRelight() {
    const { fire } = current();
    if (tool === 'relight') return light();
    if (!fire.awaitingIgnition) fire.extinguish();
    toggleTool('relight');
  }

  // Without a point the fire starts where it was lit the last time
  function light(point) {
    selectTool(null);
    current().fire.ignite(point);
  }

  function sit(seat) {
    current().camera.sit(seat);
    showSeat(seat);
  }

  function setupSliders() {
    for (const slider of document.querySelectorAll('input[type=range]')) {
      const update = () => slider.style.setProperty('--v', slider.value + '%');
      slider.addEventListener('input', update);
      update();
    }
  }

  // Click: one log. Hold: keep adding
  function setupAddWood() {
    const button = $('add-wood');
    const add = () => current().fire.wood.add();
    let timer = 0;
    let handledByPointer = false;
    const stop = () => {
      clearInterval(timer);
      clearTimeout(timer);
      timer = 0;
    };
    button.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      stop();
      handledByPointer = true;
      add();
      timer = setTimeout(() => {
        timer = setInterval(add, 130);
      }, 350);
    });
    for (const type of ['pointerup', 'pointercancel', 'pointerleave', 'blur'])
      button.addEventListener(type, stop);
    addEventListener('blur', stop);
    button.addEventListener('contextmenu', (e) => e.preventDefault());
    button.addEventListener('click', () => {
      if (!handledByPointer) add();
      handledByPointer = false;
    });
  }

  function setupButtons() {
    $('relight').addEventListener('click', toggleRelight);
    for (const name of ['firelighter', 'spirit']) $(name).addEventListener('click', () => toggleTool(name));
    $('armful').addEventListener('click', () => current().fire.addArmful());
    $('stir').addEventListener('click', () => current().fire.stir());
    $('tidy-up').addEventListener('click', () => current().fire.tidyUp());
    $('sit').addEventListener('click', () => {
      const { camera, scene } = current();
      sit(camera.seat ? null : scene.seats[0]);
    });
    $('sound').addEventListener('click', () => {
      let on = false;
      try {
        on = sound.toggle();
      } catch (e) {
        console.warn(e);
      }
      $('sound').textContent = on ? 'Sound off' : 'Sound on';
      $('sound').setAttribute('aria-pressed', on);
    });
  }

  function setupPointer() {
    const pointers = new Map();
    let moved = 0;
    let pinch = 0;
    let pouring = false;
    const eye = () => current().camera.view.position;
    const rayAt = (e) => current().camera.rayAt(e.clientX, e.clientY, canvas.getBoundingClientRect());
    const fireAt = (e) => current().scene.fire.pick(eye(), rayAt(e));
    const woodAt = (e) => pickWood(current().fire.wood.list, current().scene.solid, eye(), rayAt(e));
    const seatAt = (e) => pickSeat(current().scene.seats, eye(), rayAt(e), current().camera.seat);
    // Only the match needs wood, everything else may also land between the logs
    const targetAt = (e) => woodAt(e) || (tool === 'relight' ? null : fireAt(e));

    function showMarker(e) {
      const point = targetAt(e);
      const marker = $('marker');
      marker.hidden = !point;
      if (!point) return;
      const [x, y] = current().camera.project(point, canvas.clientWidth, canvas.clientHeight);
      marker.style.transform = `translate(${x}px,${y}px)`;
    }

    function pour(point) {
      pouring = !!point;
      current().bottle.pour(point);
    }

    function click(e) {
      const { fire } = current();
      if (tool) {
        const point = targetAt(e);
        if (point && tool === 'relight') light(point);
        if (point && tool === 'firelighter') fire.wood.addFirelighter(point, current().scene.fire.center);
        return;
      }
      const point = fireAt(e);
      if (point) return fire.poke(point);
      const seat = seatAt(e);
      if (seat) sit(seat);
    }

    canvas.addEventListener('pointerdown', (e) => {
      if (!current()) return;
      canvas.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, [e.clientX, e.clientY]);
      moved = pointers.size === 1 ? 0 : Infinity; // a second finger is never a click
      pinch = 0;
      pour(tool === 'spirit' && pointers.size === 1 ? targetAt(e) : null);
      if (!tool) canvas.classList.add('drag');
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!current()) return;
      const { camera } = current();
      if (tool) showMarker(e);
      const last = pointers.get(e.pointerId);
      if (!last) {
        canvas.classList.toggle('usable', !!(fireAt(e) || seatAt(e)));
        return;
      }
      if (pouring) {
        const point = targetAt(e);
        if (point) pour(point);
        return;
      }
      const dx = e.clientX - last[0];
      const dy = e.clientY - last[1];
      pointers.set(e.pointerId, [e.clientX, e.clientY]);
      if (pointers.size === 1) {
        moved += Math.abs(dx) + Math.abs(dy);
        if (moved > CLICK_TOLERANCE) camera.orbit(-dx * 0.0042, dy * 0.0035);
      } else {
        const [a, b] = pointers.values();
        const distance = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (pinch) camera.zoom(pinch / distance);
        pinch = distance;
      }
    });
    const release = (e) => {
      if (!pointers.delete(e.pointerId)) return;
      if (pouring) return pour(null);
      pinch = 0;
      if (!pointers.size) canvas.classList.remove('drag');
      if (e.type === 'pointerup' && moved <= CLICK_TOLERANCE) click(e);
    };
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        current()?.camera.zoom(Math.exp(Math.max(-120, Math.min(120, e.deltaY)) * 0.0011));
      },
      { passive: false },
    );
  }

  function setupKeyboard() {
    const actions = {
      ArrowLeft: (camera) => camera.orbit(-0.08, 0),
      ArrowRight: (camera) => camera.orbit(0.08, 0),
      ArrowUp: (camera) => camera.orbit(0, 0.05),
      ArrowDown: (camera) => camera.orbit(0, -0.05),
      '+': (camera) => camera.zoom(0.92),
      '-': (camera) => camera.zoom(1.08),
    };
    canvas.addEventListener('keydown', (e) => {
      const action = actions[e.key];
      if (!action || !current()) return;
      action(current().camera);
      e.preventDefault();
    });
    addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || !current()) return;
      if (tool === 'relight') light();
      else if (tool) toggleTool(tool);
      else sit(null);
    });
  }
}
