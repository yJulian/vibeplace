// Rumble, hiss and crackle, fully synthesized
let audio = null,
  master,
  bed,
  noise,
  nextCrackle = 0,
  nextKnock = 0,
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
  const loop = (bf, type, f, g, lf) => {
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
    s.connect(q).connect(v).connect(bed);
    s.start();
  };
  loop(brown, 'lowpass', 210, 0.55, 0.37);
  loop(brown, 'bandpass', 480, 0.3, 0.83);
  loop(noise, 'highpass', 5200, 0.006, 0.21);
  nextCrackle = audio.currentTime;
};
export const sound = {
  toggle() {
    if (!audio) init();
    audio.resume();
    on = !on;
    master.gain.setTargetAtTime(on ? 0.8 : 0, audio.currentTime, 0.25);
    return on;
  },
  tick(str, lvl) {
    if (audio) bed.gain.setTargetAtTime(Math.min(1.1, lvl), audio.currentTime, 0.4);
    if (!on || audio.state !== 'running') return;
    const t = audio.currentTime;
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
