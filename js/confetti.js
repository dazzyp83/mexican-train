// A short confetti burst over the track for the round winner.

const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function confetti(canvas, colours, origin = { x: 0.5, y: 0.5 }) {
  if (reduced()) return;
  const rect = canvas.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  canvas.width = rect.width * dpr;
  canvas.height = rect.height * dpr;
  const c = canvas.getContext("2d");
  c.scale(dpr, dpr);

  const parts = Array.from({ length: 160 }, () => {
    const a = Math.random() * Math.PI * 2;
    const v = 4 + Math.random() * 9;
    return {
      x: origin.x * rect.width,
      y: origin.y * rect.height,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v - 6,
      w: 6 + Math.random() * 6,
      h: 4 + Math.random() * 4,
      r: Math.random() * Math.PI,
      vr: (Math.random() - 0.5) * 0.3,
      colour: colours[Math.floor(Math.random() * colours.length)]
    };
  });

  const start = performance.now();
  const frame = (now) => {
    const t = now - start;
    c.clearRect(0, 0, rect.width, rect.height);
    for (const p of parts) {
      p.vy += 0.28;
      p.vx *= 0.99;
      p.x += p.vx;
      p.y += p.vy;
      p.r += p.vr;
      c.save();
      c.globalAlpha = Math.max(0, 1 - t / 3200);
      c.translate(p.x, p.y);
      c.rotate(p.r);
      c.fillStyle = p.colour;
      c.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      c.restore();
    }
    if (t < 3200) requestAnimationFrame(frame);
    else c.clearRect(0, 0, rect.width, rect.height);
  };
  requestAnimationFrame(frame);
}
