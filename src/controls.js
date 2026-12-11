import { pickFire, pickWood } from './picking.js';
import { sound } from './sound.js';
import { wood } from './wood.js';

const IDLE_DELAY = 6000; // ms until the controls fade out
const CLICK_TOLERANCE = 5; // px a pointer may move during a click

const $ = (id) => document.getElementById(id);
const defaultHelp = $('help').innerHTML;

export const showDefaultHelp = () => ($('help').innerHTML = defaultHelp);
export const showHelp = (text) => ($('help').textContent = text);

let idleTimer;
let picking = false;

// Shows the controls and hides them again after a while without input
export function wakeControls() {
  document.body.classList.remove('idle');
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => picking || document.body.classList.add('idle'), IDLE_DELAY);
}

// Slider values from 0 to 1
export const readSettings = () => ({
  flames: $('flames').value / 100,
  draft: $('draft').value / 100,
  moonlight: $('moonlight').value / 100,
});

export function setupControls(canvas, camera, fire) {
  setupSliders();
  setupAddWood();
  setupButtons();
  setupPointer();
  setupKeyboard();
  for (const type of ['pointermove', 'pointerdown', 'keydown', 'focusin', 'wheel'])
    addEventListener(type, wakeControls, { passive: true });
  wakeControls();

  function setPicking(on) {
    picking = on;
    $('relight').setAttribute('aria-pressed', on);
    canvas.classList.toggle('pick', on);
    $('marker').hidden = true;
  }

  function startPicking() {
    setPicking(true);
    fire.extinguish();
    showHelp(
      'The fire is out. Click any piece of wood to light it: in the fireplace, in the room or in the stack.',
    );
    document.body.classList.remove('idle');
  }

  // Without a point the fire starts where it was lit the last time
  function finishPicking(point) {
    setPicking(false);
    showDefaultHelp();
    fire.ignite(point);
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
      wood.add();
      timer = setTimeout(() => {
        timer = setInterval(wood.add, 130);
      }, 350);
    });
    for (const type of ['pointerup', 'pointercancel', 'pointerleave', 'blur'])
      button.addEventListener(type, stop);
    addEventListener('blur', stop);
    button.addEventListener('contextmenu', (e) => e.preventDefault());
    button.addEventListener('click', () => {
      if (!handledByPointer) wood.add();
      handledByPointer = false;
    });
  }

  function setupButtons() {
    $('relight').addEventListener('click', () => (picking ? finishPicking() : startPicking()));
    $('stir').addEventListener('click', () => fire.poke([(Math.random() - 0.5) * 0.4, 0.4, -0.25], 1.1));
    $('tidy-up').addEventListener('click', fire.tidyUp);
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
    const rayAt = (e) => camera.rayAt(e.clientX, e.clientY, canvas.getBoundingClientRect());
    const woodAt = (e) => pickWood(wood.list, camera.view.position, rayAt(e));
    const fireAt = (e) => pickFire(camera.view.position, rayAt(e));

    function showMarker(e) {
      const point = woodAt(e);
      const marker = $('marker');
      marker.hidden = !point;
      if (!point) return;
      const [x, y] = camera.project(point, canvas.clientWidth, canvas.clientHeight);
      marker.style.transform = `translate(${x}px,${y}px)`;
    }

    function click(e) {
      if (picking) {
        const point = woodAt(e);
        if (point) finishPicking(point);
        return;
      }
      const point = fireAt(e);
      if (point) fire.poke(point);
    }

    canvas.addEventListener('pointerdown', (e) => {
      canvas.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, [e.clientX, e.clientY]);
      moved = pointers.size === 1 ? 0 : Infinity; // a second finger is never a click
      pinch = 0;
      canvas.classList.add('drag');
    });
    canvas.addEventListener('pointermove', (e) => {
      if (picking) showMarker(e);
      const last = pointers.get(e.pointerId);
      if (!last) {
        canvas.classList.toggle('fire', !!fireAt(e));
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
        camera.zoom(Math.exp(Math.max(-120, Math.min(120, e.deltaY)) * 0.0011));
      },
      { passive: false },
    );
  }

  function setupKeyboard() {
    const actions = {
      ArrowLeft: () => camera.orbit(-0.08, 0),
      ArrowRight: () => camera.orbit(0.08, 0),
      ArrowUp: () => camera.orbit(0, 0.05),
      ArrowDown: () => camera.orbit(0, -0.05),
      '+': () => camera.zoom(0.92),
      '-': () => camera.zoom(1.08),
    };
    canvas.addEventListener('keydown', (e) => {
      const action = actions[e.key];
      if (!action) return;
      action();
      e.preventDefault();
    });
    addEventListener('keydown', (e) => {
      if (picking && e.key === 'Escape') finishPicking();
    });
  }
}
