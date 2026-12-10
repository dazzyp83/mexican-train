// Game rules and shared helpers for a double-12 Mexican Train set.

export const HIGH_DOUBLE = 12;
export const ROUNDS = HIGH_DOUBLE + 1; // double 12 down to double blank

export const engineFor = (round) => HIGH_DOUBLE - round;
export const roundKey = (round) => `r${round}`;

// Tiles each player draws, by number of players (common double-12 rules).
export function dealFor(players) {
  if (players <= 1) return null;
  if (players <= 4) return 15;
  if (players <= 6) return 12;
  if (players <= 8) return 10;
  return null;
}

export function dealText(players) {
  const n = dealFor(players);
  if (n) return `Deal ${n} tiles each`;
  if (players > 8) return "More than 8 players: agree a smaller deal before you start";
  return "Waiting for players";
}

export const doubleName = (n) => (n === 0 ? "double blank" : `double ${n}`);

// Pips left in a hand. The double blank's value is a house rule.
export function tileValue(a, b, settings = {}) {
  if (a === 0 && b === 0) return Number(settings.doubleBlank || 0);
  return a + b;
}

export function handTotal(hand, settings) {
  return hand.reduce((sum, [a, b]) => sum + tileValue(a, b, settings), 0);
}

export const roundScore = (player, round) => {
  const v = player?.scores?.[roundKey(round)];
  return typeof v === "number" ? v : null;
};

export const isLocked = (player, round) => !!player?.locked?.[roundKey(round)];

// Total of all rounds up to and including `throughRound`.
export function totalThrough(player, throughRound) {
  let t = 0;
  for (let r = 0; r <= throughRound; r++) t += roundScore(player, r) ?? 0;
  return t;
}

// Ranked standings, lowest total first. Equal totals share a position.
export function standings(players, throughRound) {
  const rows = players.map((p) => ({ player: p, total: throughRound < 0 ? 0 : totalThrough(p, throughRound) }));
  rows.sort((a, b) => a.total - b.total);
  let pos = 0;
  rows.forEach((row, i) => {
    if (i === 0 || row.total !== rows[i - 1].total) pos = i + 1;
    row.pos = pos;
  });
  return rows;
}

export const ordinal = (n) => {
  const s = ["th", "st", "nd", "rd"], v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
};

export const COLOURS = [
  { id: "red", name: "Red", hex: "#E0393E" },
  { id: "orange", name: "Orange", hex: "#F28C28" },
  { id: "yellow", name: "Yellow", hex: "#F2D02E" },
  { id: "green", name: "Green", hex: "#3DB46D" },
  { id: "blue", name: "Blue", hex: "#3B82E0" },
  { id: "purple", name: "Purple", hex: "#8E5BD6" },
  { id: "pink", name: "Pink", hex: "#EE6AA7" },
  { id: "teal", name: "Teal", hex: "#22B5B0" },
  { id: "white", name: "White", hex: "#F1EEE6" },
  { id: "black", name: "Black", hex: "#2B2B2E" }
];

export const colourHex = (id) => (COLOURS.find((c) => c.id === id) || COLOURS[0]).hex;

const SUFFIXES = ["Junction", "Central", "Parkway", "Halt", "Crossing", "Sidings", "Terminus", "Road", "Parade", "Interchange"];

export function stationSuffix(seed) {
  let h = 0;
  for (const ch of String(seed)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return SUFFIXES[h % SUFFIXES.length];
}

export const stationName = (p) => `${p.name} ${p.station || "Junction"}`;

// Short game codes with no easily confused letters.
export function makeCode() {
  const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  let code = "";
  for (let i = 0; i < 4; i++) code += letters[Math.floor(Math.random() * letters.length)];
  return code;
}

export const TIPS = [
  "Can't play? Draw one tile. Still stuck? Put a marker on your train: it's open to everyone until you play on it again.",
  "Played a double? It has to be covered before anyone plays anywhere else.",
  "The Mexican Train belongs to everyone. Anyone can add to it on their turn.",
  "Every train has to start with a tile that matches the engine double.",
  "The round ends when someone plays their last tile, or when nobody can play and the boneyard is empty.",
  "Lowest total after the double blank round wins the game."
];
