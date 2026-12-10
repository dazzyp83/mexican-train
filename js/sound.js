// Sounds made in the browser, so there are no audio files to host.
// Browsers only allow sound after someone clicks, so unlock() runs on the first click.

let ctx = null;
let muted = false;

export function unlock() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
  }
  if (ctx.state === "suspended") ctx.resume();
}

export const setMuted = (m) => (muted = m);
export const isMuted = () => muted;
const ready = () => ctx && !muted && ctx.state === "running";

function noiseBuffer(seconds) {
  const buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * seconds), ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buf;
}

// A three-note steam whistle.
export function whistle(dur = 1.5) {
  if (!ready()) return;
  const t = ctx.currentTime;
  const out = ctx.createGain();
  out.gain.setValueAtTime(0, t);
  out.gain.linearRampToValueAtTime(0.16, t + 0.08);
  out.gain.setValueAtTime(0.16, t + dur - 0.3);
  out.gain.linearRampToValueAtTime(0, t + dur);
  out.connect(ctx.destination);
  [523.25, 659.25, 783.99].forEach((f) => {
    const o = ctx.createOscillator();
    o.type = "triangle";
    o.frequency.setValueAtTime(f * 0.95, t);
    o.frequency.linearRampToValueAtTime(f, t + 0.18);
    const lfo = ctx.createOscillator();
    const depth = ctx.createGain();
    lfo.frequency.value = 5.5;
    depth.gain.value = f * 0.006;
    lfo.connect(depth).connect(o.frequency);
    o.connect(out);
    o.start(t); o.stop(t + dur);
    lfo.start(t); lfo.stop(t + dur);
  });
  const steam = ctx.createBufferSource();
  steam.buffer = noiseBuffer(dur);
  const band = ctx.createBiquadFilter();
  band.type = "bandpass";
  band.frequency.value = 2600;
  const sg = ctx.createGain();
  sg.gain.value = 0.35;
  steam.connect(band).connect(sg).connect(out);
  steam.start(t);
}

// A snare drumroll that builds for `ms` milliseconds, then a cymbal hit.
export function drumroll(ms = 2000) {
  if (!ready()) return;
  const t0 = ctx.currentTime;
  const secs = ms / 1000;
  const buf = noiseBuffer(0.06);
  for (let t = 0; t < secs; t += 0.045) {
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 1200;
    const g = ctx.createGain();
    const level = 0.05 + 0.25 * (t / secs);
    g.gain.setValueAtTime(level, t0 + t);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + t + 0.05);
    src.connect(hp).connect(g).connect(ctx.destination);
    src.start(t0 + t);
  }
  const crash = ctx.createBufferSource();
  crash.buffer = noiseBuffer(1.4);
  const hp = ctx.createBiquadFilter();
  hp.type = "highpass";
  hp.frequency.value = 5000;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.4, t0 + secs);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + secs + 1.4);
  crash.connect(hp).connect(g).connect(ctx.destination);
  crash.start(t0 + secs);
}

// A short bell, used as each score is revealed.
export function ding(freq = 880) {
  if (!ready()) return;
  const t = ctx.currentTime;
  const o = ctx.createOscillator();
  o.type = "sine";
  o.frequency.value = freq;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.2, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.6);
  o.connect(g).connect(ctx.destination);
  o.start(t);
  o.stop(t + 0.6);
}
