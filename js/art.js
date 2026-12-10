// Placeholder artwork, drawn as SVG so it stays sharp on a TV.
// Swap these for your own trains, stations and centre piece later.

export const INK = "#1B2620";
export const IVORY = "#F3EDDC";
const DARK = "#1C1C1C";

export function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

// Pip positions inside one half of a domino, in 0..1 units.
const L = 0.25, M = 0.5, R = 0.75;
const T3 = 0.22, C3 = 0.5, B3 = 0.78;
const ROW4 = [0.18, 0.39, 0.61, 0.82];
const PIPS = {
  0: [],
  1: [[M, C3]],
  2: [[L, T3], [R, B3]],
  3: [[L, T3], [M, C3], [R, B3]],
  4: [[L, T3], [R, T3], [L, B3], [R, B3]],
  5: [[L, T3], [R, T3], [M, C3], [L, B3], [R, B3]],
  6: [[L, T3], [L, C3], [L, B3], [R, T3], [R, C3], [R, B3]],
  7: [[L, T3], [L, C3], [L, B3], [M, C3], [R, T3], [R, C3], [R, B3]],
  8: ROW4.flatMap((y) => [[L, y], [R, y]]),
  9: [T3, C3, B3].flatMap((y) => [[L, y], [M, y], [R, y]]),
  10: [...ROW4.flatMap((y) => [[L, y], [R, y]]), [M, 0.3], [M, 0.7]],
  11: [...ROW4.flatMap((y) => [[L, y], [R, y]]), [M, 0.25], [M, 0.5], [M, 0.75]],
  12: ROW4.flatMap((y) => [[L, y], [M, y], [R, y]])
};

// Double-12 sets colour their pips by number, which makes them quicker to read.
export const PIP_COLOURS = ["#000", "#2F95C9", "#2E9E5B", "#D23F3F", "#8B5A2B", "#2F4FA8", "#C9961A", "#7D4DB0", "#1F6B45", "#9A3D5C", "#C0392B", "#1E1E1E", "#6E6E6E"];

function half(n, x, y, size) {
  const r = size * (n >= 10 ? 0.07 : 0.085);
  return PIPS[n].map(([px, py]) => `<circle cx="${(x + px * size).toFixed(1)}" cy="${(y + py * size).toFixed(1)}" r="${r.toFixed(1)}" fill="${PIP_COLOURS[n]}"/>`).join("");
}

// A domino centred on (0,0). Vertical by default.
export function domino(a, b, size = 40, vertical = true) {
  const w = vertical ? size : size * 2;
  const h = vertical ? size * 2 : size;
  const x0 = -w / 2, y0 = -h / 2;
  const second = vertical ? half(b, x0, 0, size) : half(b, 0, y0, size);
  const divider = vertical
    ? `<line x1="${x0 + size * 0.12}" y1="0" x2="${-x0 - size * 0.12}" y2="0" stroke="#B9AF97" stroke-width="${size * 0.04}"/>`
    : `<line x1="0" y1="${y0 + size * 0.12}" x2="0" y2="${-y0 - size * 0.12}" stroke="#B9AF97" stroke-width="${size * 0.04}"/>`;
  return `<g class="domino">
    <rect x="${x0}" y="${y0}" width="${w}" height="${h}" rx="${size * 0.16}" fill="${IVORY}" stroke="#C8BFA8" stroke-width="${size * 0.04}"/>
    ${half(a, x0, y0, size)}${second}${divider}
    <circle cx="0" cy="0" r="${size * 0.06}" fill="#B08D3C"/>
  </g>`;
}

export function dominoSVG(a, b, size = 40, vertical = false, label = "") {
  const w = vertical ? size : size * 2, h = vertical ? size * 2 : size;
  const pad = size * 0.06;
  return `<svg viewBox="${-w / 2 - pad} ${-h / 2 - pad} ${w + pad * 2} ${h + pad * 2}" width="${w + pad * 2}" height="${h + pad * 2}" role="img" aria-label="${esc(label || `${a} and ${b} domino`)}">${domino(a, b, size, vertical)}</svg>`;
}

// Side-view engine facing right, standing on (0,0).
export function engine(colour) {
  const line = 'stroke="rgba(0,0,0,.35)" stroke-width="1"';
  return `<g class="engine">
    <rect x="-44" y="-18" width="90" height="7" rx="2" fill="${DARK}"/>
    <circle cx="4" cy="-40" r="7" fill="${colour}" ${line}/>
    <rect x="-15" y="-41" width="52" height="24" rx="10" fill="${colour}" ${line}/>
    <line x1="2" y1="-40" x2="2" y2="-18" stroke="rgba(0,0,0,.22)" stroke-width="2"/>
    <line x1="20" y1="-40" x2="20" y2="-18" stroke="rgba(0,0,0,.22)" stroke-width="2"/>
    <rect x="31" y="-41" width="9" height="24" rx="4" fill="${DARK}"/>
    <rect x="22" y="-56" width="9" height="16" fill="${DARK}"/>
    <rect x="19" y="-59" width="15" height="5" rx="1" fill="${DARK}"/>
    <rect x="-44" y="-54" width="31" height="37" rx="3" fill="${colour}" ${line}/>
    <rect x="-47" y="-59" width="37" height="6" rx="2" fill="${DARK}"/>
    <rect x="-38" y="-48" width="19" height="13" rx="2" fill="${IVORY}" opacity=".9"/>
    <polygon points="39,-18 51,-2 39,-2" fill="${DARK}"/>
    <circle cx="41" cy="-45" r="3" fill="#FFE08A"/>
    ${[[-30, 9], [-8, 9], [14, 7], [30, 7]].map(([cx, r]) => `<circle cx="${cx}" cy="${-r}" r="${r}" fill="${DARK}" stroke="${IVORY}" stroke-width="2"/><circle cx="${cx}" cy="${-r}" r="2" fill="${IVORY}"/>`).join("")}
    <line x1="-30" y1="-9" x2="-8" y2="-9" stroke="${IVORY}" stroke-width="2.5"/>
  </g>`;
}

export function engineSVG(colour, width = 96, label = "Train") {
  return `<svg viewBox="-52 -62 106 64" width="${width}" height="${(width * 64) / 106}" role="img" aria-label="${esc(label)}">${engine(colour)}</svg>`;
}

// A station building standing on its platform; (0,0) is the platform edge.
export function station(colour) {
  return `<g class="station-art">
    <rect x="-62" y="0" width="124" height="9" rx="2" fill="#A8A293"/>
    <line x1="-62" y1="1" x2="62" y2="1" stroke="#F2C230" stroke-width="2"/>
    <rect x="-46" y="-38" width="92" height="38" fill="#E8DFC9"/>
    <rect x="-38" y="-28" width="20" height="14" rx="2" fill="#5E7F70"/>
    <rect x="18" y="-28" width="20" height="14" rx="2" fill="#5E7F70"/>
    <rect x="-9" y="-26" width="18" height="26" rx="2" fill="#3B2F25"/>
    <polygon points="-56,-36 0,-70 56,-36" fill="${colour}" stroke="rgba(0,0,0,.35)" stroke-width="1.5"/>
    <rect x="-56" y="-38" width="112" height="5" fill="${colour}"/>
    <rect x="-56" y="-38" width="112" height="5" fill="rgba(0,0,0,.25)"/>
    <circle cx="0" cy="-50" r="8" fill="${IVORY}" stroke="${DARK}" stroke-width="1.5"/>
    <line x1="0" y1="-50" x2="0" y2="-55" stroke="${DARK}" stroke-width="1.5"/>
    <line x1="0" y1="-50" x2="4" y2="-50" stroke="${DARK}" stroke-width="1.5"/>
  </g>`;
}

// The centre hub, with the round's engine double in the middle and a slot per train.
export function hub(n, slotColours = []) {
  const slots = Array.from({ length: 8 }, (_, i) => {
    const c = slotColours[i];
    return `<g transform="rotate(${i * 45 + 22.5})">
      <rect x="-12" y="-104" width="24" height="30" rx="5" fill="#163C2F"/>
      ${c ? `<circle cx="0" cy="-89" r="8" fill="${c}" stroke="rgba(0,0,0,.4)"/>` : ""}
    </g>`;
  }).join("");
  return `<g class="hub">
    <circle r="112" fill="#2A6A54" stroke="#0F2E23" stroke-width="5"/>
    ${slots}
    <circle r="68" fill="#215645"/>
    ${domino(n, n, 46, true)}
  </g>`;
}
