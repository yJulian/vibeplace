// Rumble, hiss and crackle, fully synthesized
let audio = null,
  master,
  bed,
  noise,
  nextCrackle = 0,
  nextKnock = 0,
  nextChirp = 0,
  nextOwl = 0,
  wind,
  ambience = null,
  on = false;
// Filtered noise burst: start time, frequency, filter quality, gain, duration
const burstAt = (t, f, q, g, d) => {
  const s = audio.createBufferSource(),
    b = audio.createBiquadFilter(),
    v = audio.createGain(),
    p = audio.createStereoPanner();
  s.buffer = noise;
  b.type = 'bandpass';
  b.frequency.value = f;
  b.Q.value = q;
  p.pan.value = Math.random() * 1.2 - 0.6;
  v.gain.setValueAtTime(g, t);
  v.gain.exponentialRampToValueAtTime(1e-4, t + d);
  s.connect(b).connect(v).connect(p).connect(master);
  s.start(t, Math.random() * 3, d + 0.02);
};
const init = () => {
  audio = new AudioContext();
  master = audio.createGain();
  master.gain.value = 0;
  master.connect(audio.destination);
  bed = audio.createGain();
  bed.gain.value = 0;
  bed.connect(master);
  noise = audio.createBuffer(1, audio.sampleRate * 4, audio.sampleRate);
  const brown = audio.createBuffer(1, audio.sampleRate * 6, audio.sampleRate),
    n = noise.getChannelData(0),
    b = brown.getChannelData(0);
  let l = 0;
  for (let i = 0; i < n.length; i++) n[i] = Math.random() * 2 - 1;
  for (let i = 0; i < b.length; i++) {
    l = (l + 0.02 * (Math.random() * 2 - 1)) / 1.02;
    b[i] = l * 3.5;
  }
  for (let i = 0, e = 4000; i < e; i++) {
    const k = i / e;
    b[b.length - e + i] = b[b.length - e + i] * (1 - k) + b[i] * k;
  }
  const loop = (bf, type, f, g, lf, out = bed) => {
    const s = audio.createBufferSource(),
      q = audio.createBiquadFilter(),
      v = audio.createGain(),
      o = audio.createOscillator(),
      og = audio.createGain();
    s.buffer = bf;
    s.loop = true;
    if (bf === brown) s.loopStart = 4000 / audio.sampleRate;
    q.type = type;
    q.frequency.value = f;
    v.gain.value = g;
    o.frequency.value = lf;
    og.gain.value = g * 0.35;
    o.connect(og).connect(v.gain);
    o.start();
    s.connect(q).connect(v).connect(out);
    s.start();
  };
  loop(brown, 'lowpass', 210, 0.55, 0.37);
  loop(brown, 'bandpass', 480, 0.3, 0.83);
  loop(noise, 'highpass', 5200, 0.006, 0.21);
  wind = audio.createGain();
  wind.gain.value = 0;
  wind.connect(master);
  loop(brown, 'bandpass', 520, 0.35, 0.11, wind);
  loop(noise, 'bandpass', 2100, 0.012, 0.07, wind);
  nextCrackle = audio.currentTime;
  nextOwl = nextCrackle + 6;
};
// Pure tone that swells and fades: start time, frequency, gain, duration, position
const tone = (t, f, g, d, pan) => {
  const o = audio.createOscillator(),
    v = audio.createGain(),
    p = audio.createStereoPanner();
  o.frequency.setValueAtTime(f * 0.97, t);
  o.frequency.linearRampToValueAtTime(f, t + d * 0.3);
  p.pan.value = pan;
  v.gain.setValueAtTime(0, t);
  v.gain.linearRampToValueAtTime(g, t + d * 0.3);
  v.gain.linearRampToValueAtTime(0, t + d);
  o.connect(v).connect(p).connect(master);
  o.start(t);
  o.stop(t + d);
};
// Crickets on the meadow, now and then an owl in the forest
const animals = (t) => {
  if (ambience === 'meadow' && t > nextChirp) {
    const cricket = Math.floor(Math.random() * 5);
    for (let i = 0; i < 3 + (cricket % 2); i++)
      tone(
        t + 0.02 + i * 0.034,
        4100 + cricket * 190,
        0.006 + 0.003 * (cricket % 3),
        0.024,
        cricket * 0.4 - 0.8,
      );
    nextChirp = t + 0.08 + 0.3 * Math.random();
  }
  if (ambience === 'forest' && t > nextOwl) {
    const pan = Math.random() * 1.6 - 0.8;
    tone(t + 0.02, 390, 0.022, 0.5, pan);
    for (const at of [1.5, 1.72, 1.94]) tone(t + at, 372, 0.016, 0.17, pan);
    tone(t + 2.2, 380, 0.022, 0.8, pan);
    nextOwl = t + 18 + 30 * Math.random();
  }
};
export const sound = {
  // 'forest', 'meadow' or null for indoors
  setAmbience(kind) {
    ambience = kind;
  },
  toggle() {
    if (!audio) init();
    audio.resume();
    on = !on;
    master.gain.setTargetAtTime(on ? 0.8 : 0, audio.currentTime, 0.25);
    return on;
  },
  tick(str, lvl, draft) {
    if (audio) {
      bed.gain.setTargetAtTime(Math.min(1.1, lvl), audio.currentTime, 0.4);
      wind.gain.setTargetAtTime(ambience ? 0.25 + draft : 0, audio.currentTime, 0.6);
    }
    if (!on || audio.state !== 'running') return;
    const t = audio.currentTime;
    animals(t);
    if (nextCrackle < t - 0.5) nextCrackle = t;
    while (nextCrackle < t + 0.15) {
      const big = Math.random() < 0.09;
      burstAt(
        nextCrackle + 0.01,
        big ? 700 + Math.random() * 900 : 1800 + Math.random() * 4200,
        big ? 1.2 : 2.5,
        (big ? 0.5 : 0.22) * (0.3 + Math.random()),
        big ? 0.05 + 0.05 * Math.random() : 0.006 + 0.02 * Math.random(),
      );
      nextCrackle += -Math.log(1 - Math.random()) / (0.15 + 14 * str);
    }
  },
  match() {
    if (!on) return;
    const t = audio.currentTime;
    burstAt(t, 3200, 0.7, 0.5, 0.35);
    burstAt(t + 0.12, 1400, 0.6, 0.35, 0.7);
  },
  whoosh() {
    if (!on) return;
    const t = audio.currentTime;
    burstAt(t, 260, 0.5, 1.2, 0.8);
    burstAt(t + 0.05, 900, 0.5, 0.35, 0.6);
  },
  hiss() {
    if (!on) return;
    const t = audio.currentTime;
    burstAt(t, 5200, 0.5, 0.5, 1.3);
    burstAt(t, 2600, 0.6, 0.3, 0.9);
  },
  knock(v) {
    if (!on || audio.currentTime < nextKnock) return;
    const t = audio.currentTime,
      g = Math.min(1, v / 3);
    nextKnock = t + 0.05;
    burstAt(t, 210 + Math.random() * 160, 3, 1.5 * g, 0.09);
    burstAt(t, 650 + Math.random() * 350, 4, 0.55 * g, 0.05);
  },
  poke(k) {
    if (!on) return;
    const t = audio.currentTime;
    burstAt(t, 160, 0.8, 1.1 * k, 0.16);
    for (let i = 0; i < 14; i++)
      burstAt(t + Math.random() * 0.6, 1500 + Math.random() * 4500, 2, 0.3 * Math.random() * k, 0.02);
  },
};
