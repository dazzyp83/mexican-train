// The phone screen: join with a name and train colour, claim the double, count up and lock in.

import { createBackend } from "./backend.js";
import * as R from "./rules.js";
import { esc, dominoSVG, engineSVG, PIP_COLOURS } from "./art.js";

const app = document.getElementById("app");
const params = new URLSearchParams(location.search);

const state = {
  be: null,
  code: (params.get("g") || "").trim().toUpperCase(),
  game: null,
  players: [],
  me: null,
  joined: false,
  editing: false,
  gameMissing: false,
  screen: null,
  name: "",
  colour: null,
  hand: [],
  half: null,
  typed: "",
  sending: false
};

const others = () => state.players.filter((p) => p.id !== state.be?.uid);
const byId = (id) => state.players.find((p) => p.id === id);
const seatIndex = () => (state.game?.seatOrder || []).indexOf(state.be?.uid);
const seatedPlayers = () => (state.game?.seatOrder || []).map(byId).filter(Boolean);

function toast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => (el.hidden = true), 4000);
}

async function send(fn) {
  if (state.sending) return;
  state.sending = true;
  app.querySelectorAll("button").forEach((b) => {
    b.dataset.wasDisabled = String(b.disabled);
    b.disabled = true;
  });
  try {
    await fn();
    navigator.vibrate?.(15);
  } catch (err) {
    console.error(err);
    toast("That didn't send. Check your signal and try again.");
  } finally {
    state.sending = false;
    app.querySelectorAll("button[data-was-disabled]").forEach((b) => {
      b.disabled = b.dataset.wasDisabled === "true";
      delete b.dataset.wasDisabled;
    });
    updateScore();
  }
}

/* ---------- Screens ---------- */

function screenKey() {
  const g = state.game;
  if (!state.code) return "code";
  if (state.gameMissing) return "missing";
  if (!g || !state.be) return "loading";
  const me = state.me;
  if (!me || state.editing) {
    if (state.joined && !me) return "removed";
    return g.phase === "finished" && !me ? "over" : "join";
  }
  const r = g.round;
  switch (g.phase) {
    case "lobby":
      return `lobby:${seatIndex()}:${(g.seatOrder || []).length}:${me.name}:${me.colour}`;
    case "double":
      return g.starter ? `playing:${r}:${g.starter}` : `double:${r}:${me.claim?.round === r}:${(g.seatOrder || []).length}`;
    case "playing":
      return `playing:${r}:${g.starter}`;
    case "scoring":
      return R.isLocked(me, r) ? `locked:${r}:${R.roundScore(me, r)}` : `score:${r}`;
    case "reveal":
      return `reveal:${r}`;
    case "standings":
      return `standings:${r}:${R.totalThrough(me, r)}`;
    default:
      return `finished:${R.totalThrough(me, g.round)}`;
  }
}

function header() {
  const me = state.me;
  if (!me) return "";
  return `<header class="me-bar">
    <span class="dot" style="--c:${R.colourHex(me.colour)}"></span>
    <span class="me-name">${esc(R.stationName(me))}</span>
    <span class="me-code">Game ${esc(state.code)}</span>
  </header>`;
}

const roundLabel = (extra = "") => `<p class="round-label">Round ${state.game.round + 1} of ${R.ROUNDS}${extra}</p>`;

const codeForm = (value = "") => `<form id="code-form" class="stack">
    <label for="code">Game code</label>
    <input id="code" name="code" value="${esc(value)}" maxlength="4" autocomplete="off" autocapitalize="characters" spellcheck="false" required>
    <button class="btn btn-primary">Join</button>
  </form>
  <p class="hint">The code is on the big screen, next to the QR code.</p>`;

const builders = {
  code: () => `<main class="screen"><h1 class="title">Join a game</h1>${codeForm()}</main>`,

  missing: () => `<main class="screen">
    <h1 class="title">Game ${esc(state.code)} isn't running</h1>
    <p class="lead">Check the code on the big screen and try again.</p>
    ${codeForm()}</main>`,

  loading: () => `<main class="screen center"><p class="lead">Connecting to the game…</p></main>`,

  over: () => `<main class="screen"><h1 class="title">This game has finished</h1><p class="lead">Ask the host to start a new one, then scan the new QR code.</p></main>`,

  removed: () => `<main class="screen">
    <h1 class="title">You've been taken off this game</h1>
    <p class="lead">If that was a mistake, join again.</p>
    <button class="btn btn-primary" data-action="rejoin">Join again</button></main>`,

  join: () => {
    const me = state.me;
    if (me && state.editing && !state.name) {
      state.name = me.name;
      state.colour = me.colour;
    }
    return `<main class="screen">
      <h1 class="title">${state.editing ? "Change your details" : "Climb aboard"}</h1>
      <form id="join-form" class="stack">
        <label for="name">Your name</label>
        <input id="name" name="name" maxlength="14" autocomplete="given-name" required value="${esc(state.name)}">
        <fieldset>
          <legend>Your train colour</legend>
          <p class="hint">Pick the colour of your train on the table.</p>
          <div class="swatches" id="swatches">${swatches()}</div>
        </fieldset>
        <div id="preview" class="preview">${preview()}</div>
        <button class="btn btn-primary" id="join-btn">${state.editing ? "Save changes" : "Join the game"}</button>
        ${state.editing ? '<button type="button" class="btn btn-quiet" data-action="cancel-edit">Cancel</button>' : ""}
      </form></main>`;
  },

  lobby: () => {
    const me = state.me;
    const i = seatIndex();
    const n = (state.game.seatOrder || []).length;
    return `${header()}<main class="screen">
      <div class="hero-train">${engineSVG(R.colourHex(me.colour), 180, `${me.name}'s train`)}</div>
      <h1 class="title">You're on the line</h1>
      <p class="lead">${i >= 0 ? `Seat ${i + 1} of ${n}. ` : ""}Waiting for the host to start the game.</p>
      <button class="btn btn-quiet" data-action="edit">Change name or colour</button></main>`;
  },

  double: () => {
    const g = state.game;
    const n = R.engineFor(g.round);
    const claimed = state.me.claim?.round === g.round;
    return `${header()}<main class="screen">
      ${roundLabel()}
      <div class="big-domino">${dominoSVG(n, n, 62, true, `The ${R.doubleName(n)}`)}</div>
      <h1 class="title">${claimed ? "Claimed" : `Got the ${R.doubleName(n)}?`}</h1>
      ${
        claimed
          ? '<p class="lead">Watch the big screen.</p>'
          : `<p class="lead">${R.dealText(seatedPlayers().length)}, then check your hand.</p>
             <button class="btn btn-primary btn-huge" data-action="claim">I've got it!</button>
             <p class="hint">Only tap if it's in your hand.</p>`
      }</main>`;
  },

  playing: () => {
    const g = state.game;
    const starter = byId(g.starter);
    const mine = g.starter === state.be.uid;
    return `${header()}<main class="screen">
      ${roundLabel()}
      <h1 class="title">${mine ? "You start" : `${esc(starter ? R.stationName(starter) : "Someone")} starts`}</h1>
      <p class="lead">Play goes clockwise${mine ? " from you" : ""}. Every train begins with a tile matching the ${R.doubleName(R.engineFor(g.round))}.</p>
      <p class="hint">When the round ends, the host will ask everyone to count up.</p></main>`;
  },

  score: () => `${header()}<main class="screen score-screen">
      ${roundLabel()}
      <h1 class="sr-only">Count your hand</h1>
      <div class="total-box" aria-live="polite">
        <span class="total-num" id="total">0</span>
        <span class="total-label" id="total-label"></span>
      </div>
      <div class="builder">
        <button type="button" class="pending" id="pending" data-action="clear-half" aria-label="Domino being entered"></button>
        <p class="hint" id="pad-hint"></p>
        <div class="pad" role="group" aria-label="Domino halves">${Array.from({ length: R.HIGH_DOUBLE + 1 }, (_, n) => `<button type="button" class="pad-key" data-n="${n}"><span>${n}</span><i style="--c:${PIP_COLOURS[n]}"></i></button>`).join("")}</div>
      </div>
      <h2 class="sub">Your hand</h2>
      <div class="hand-strip" id="hand"></div>
      <div class="typed">
        <label for="typed">Already counted? Type your total</label>
        <input id="typed" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="off" value="${esc(state.typed)}">
      </div>
      <div class="actions two">
        <button class="btn" data-action="out">I went out</button>
        <button class="btn btn-primary" data-action="lock" id="lock">Lock it in</button>
      </div></main>`,

  locked: () => {
    const g = state.game;
    const score = R.roundScore(state.me, g.round);
    return `${header()}<main class="screen">
      ${roundLabel()}
      <div class="face-down" aria-hidden="true"></div>
      <h1 class="title">Locked in</h1>
      <p class="lead">You scored ${score} this round. Keep it to yourself until the reveal.</p>
      <button class="btn btn-quiet" data-action="unlock">Change my score</button></main>`;
  },

  reveal: () => `${header()}<main class="screen center">
      ${roundLabel()}
      <div class="hero-train">${engineSVG("#8A2432", 180, "The results train")}</div>
      <h1 class="title">Eyes on the big screen</h1>
      <p class="lead">The results train is on its way.</p></main>`,

  standings: () => {
    const g = state.game;
    const rows = R.standings(seatedPlayers(), g.round);
    const mine = rows.find((r) => r.player.id === state.be.uid);
    const roundScores = seatedPlayers().map((p) => R.roundScore(p, g.round) ?? 0);
    const myRound = R.roundScore(state.me, g.round) ?? 0;
    const wonRound = myRound === Math.min(...roundScores);
    const next = g.round + 1 < R.ROUNDS ? `Next up: the ${R.doubleName(R.engineFor(g.round + 1))}.` : "That was the last round.";
    return `${header()}<main class="screen">
      ${roundLabel(" results")}
      <h1 class="title">${wonRound ? "You won the round" : mine ? `You're ${R.ordinal(mine.pos)} overall` : "Round over"}</h1>
      <dl class="stats">
        <div><dt>This round</dt><dd>${myRound}</dd></div>
        <div><dt>Total</dt><dd>${mine ? mine.total : R.totalThrough(state.me, g.round)}</dd></div>
        <div><dt>Position</dt><dd>${mine ? R.ordinal(mine.pos) : "–"}</dd></div>
      </dl>
      <p class="hint">${next}</p></main>`;
  },

  finished: () => {
    const g = state.game;
    const rows = R.standings(seatedPlayers(), g.round);
    const mine = rows.find((r) => r.player.id === state.be.uid);
    const won = mine?.pos === 1;
    return `${header()}<main class="screen">
      <p class="round-label">Final results</p>
      <h1 class="title">${won ? "You won the game!" : mine ? `You finished ${R.ordinal(mine.pos)}` : "Game over"}</h1>
      <p class="lead">${mine ? `${mine.total} points in total.` : ""} Lowest score wins.</p>
      <ol class="standings">${rows.map((r) => `<li${r.player.id === state.be.uid ? ' class="is-me"' : ""}><span class="pos">${R.ordinal(r.pos)}</span><span class="dot" style="--c:${R.colourHex(r.player.colour)}"></span><span class="who">${esc(r.player.name)}</span><span class="total">${r.total}</span></li>`).join("")}</ol></main>`;
  }
};

function swatches() {
  const taken = new Map(others().map((p) => [p.colour, p.name]));
  return R.COLOURS.map((c) => {
    const by = taken.get(c.id);
    const selected = state.colour === c.id;
    return `<button type="button" class="swatch${selected ? " is-selected" : ""}" data-colour="${c.id}" style="--c:${c.hex}" aria-pressed="${selected}" ${by ? "disabled" : ""} aria-label="${c.name}${by ? `, taken by ${esc(by)}` : ""}">
      <span class="swatch-chip"></span><span class="swatch-name">${by ? "Taken" : c.name}</span>
    </button>`;
  }).join("");
}

function preview() {
  if (!state.colour) return "";
  const name = state.name.trim() || "Your";
  const suffix = state.me?.station || R.stationSuffix(state.be.uid + name);
  return `${engineSVG(R.colourHex(state.colour), 120, "Your train")}<p class="preview-name">${esc(name)} ${esc(suffix)}</p>`;
}

/* ---------- Score entry ---------- */

function scoreTotal() {
  const settings = state.game?.settings || {};
  if (state.typed.trim() !== "") {
    const n = Number.parseInt(state.typed, 10);
    return Number.isFinite(n) && n >= 0 ? { total: n, typed: true } : { total: null, typed: true };
  }
  return { total: R.handTotal(state.hand, settings), typed: false };
}

function updateScore() {
  const totalEl = document.getElementById("total");
  if (!totalEl) return;
  const { total, typed } = scoreTotal();
  const settings = state.game?.settings || {};
  const tiles = state.hand.length;
  totalEl.textContent = total ?? "–";
  let label = typed ? (total == null ? "type a whole number" : "your typed total") : `${tiles} ${tiles === 1 ? "tile" : "tiles"}`;
  if (!typed && Number(settings.doubleBlank) > 0 && state.hand.some(([a, b]) => a === 0 && b === 0)) label += `, double blank counts ${settings.doubleBlank}`;
  document.getElementById("total-label").textContent = label;

  const pending = document.getElementById("pending");
  pending.innerHTML = `<span class="half${state.half == null ? " active" : " filled"}">${state.half ?? "?"}</span><span class="half${state.half == null ? "" : " active"}">?</span>`;
  pending.setAttribute("aria-label", state.half == null ? "Tap the first half of a domino" : `First half ${state.half}. Tap here to start again`);
  document.getElementById("pad-hint").textContent = state.half == null ? "Tap both halves of each domino left in your hand." : `Now the other half of the ${state.half}.`;

  document.getElementById("hand").innerHTML = state.hand.length
    ? state.hand.map(([a, b], i) => `<button type="button" class="tile" data-i="${i}" aria-label="Remove ${a} ${b}">${dominoSVG(a, b, 24, false, `${a} ${b}`)}</button>`).join("")
    : '<p class="empty">No dominoes added yet.</p>';

  document.getElementById("lock").disabled = state.sending || total == null || (!typed && tiles === 0);
}

function lockScore(total, hand) {
  const r = state.game.round;
  const key = R.roundKey(r);
  return send(() =>
    state.be.updatePlayer(state.code, state.be.uid, {
      [`scores.${key}`]: total,
      [`hands.${key}`]: hand.map(([a, b]) => `${a}-${b}`),
      [`locked.${key}`]: true
    })
  );
}

/* ---------- Rendering and events ---------- */

function render() {
  const key = screenKey();
  if (key === state.screen) {
    if (key === "join") {
      const sw = document.getElementById("swatches");
      if (sw) sw.innerHTML = swatches();
    }
    return;
  }
  const kind = key.split(":")[0];
  // Keep a half-entered hand if someone taps "Change my score"; start fresh each round.
  if (kind === "score" && state.handRound !== state.game.round) {
    state.hand = [];
    state.half = null;
    state.typed = "";
    state.handRound = state.game.round;
  }
  state.screen = key;
  app.innerHTML = builders[kind]();
  if (kind === "score") updateScore();
  window.scrollTo(0, 0);
}

app.addEventListener("click", (e) => {
  const pad = e.target.closest("[data-n]");
  if (pad) {
    const n = Number(pad.dataset.n);
    if (state.half == null) state.half = n;
    else {
      state.hand.push([state.half, n]);
      state.half = null;
    }
    navigator.vibrate?.(8);
    return updateScore();
  }
  const tile = e.target.closest("[data-i]");
  if (tile) {
    state.hand.splice(Number(tile.dataset.i), 1);
    return updateScore();
  }
  const sw = e.target.closest("[data-colour]");
  if (sw && !sw.disabled) {
    state.colour = sw.dataset.colour;
    document.getElementById("swatches").innerHTML = swatches();
    document.getElementById("preview").innerHTML = preview();
    return;
  }
  const b = e.target.closest("[data-action]");
  if (!b || b.disabled) return;
  const g = state.game;
  switch (b.dataset.action) {
    case "claim":
      return send(() => state.be.updatePlayer(state.code, state.be.uid, { claim: { round: g.round, at: state.be.now() } }));
    case "clear-half":
      state.half = null;
      return updateScore();
    case "out":
      state.hand = [];
      state.typed = "";
      return lockScore(0, []);
    case "lock": {
      const { total } = scoreTotal();
      if (total == null) return;
      return lockScore(total, state.typed.trim() === "" ? state.hand : []);
    }
    case "unlock":
      return send(() => state.be.updatePlayer(state.code, state.be.uid, { [`locked.${R.roundKey(g.round)}`]: false }));
    case "edit":
      state.editing = true;
      state.name = "";
      return render();
    case "cancel-edit":
      state.editing = false;
      return render();
    case "rejoin":
      state.joined = false;
      return render();
  }
});

app.addEventListener("input", (e) => {
  if (e.target.id === "typed") {
    state.typed = e.target.value.replace(/[^0-9]/g, "");
    if (e.target.value !== state.typed) e.target.value = state.typed;
    updateScore();
  } else if (e.target.id === "name") {
    state.name = e.target.value;
    const pv = document.getElementById("preview");
    if (pv) pv.innerHTML = preview();
  } else if (e.target.id === "code") {
    e.target.value = e.target.value.toUpperCase().replace(/[^A-Z]/g, "");
  }
});

app.addEventListener("submit", (e) => {
  e.preventDefault();
  if (e.target.id === "code-form") {
    const code = new FormData(e.target).get("code").toString().trim().toUpperCase();
    if (!code) return;
    const u = new URL(location.href);
    u.searchParams.set("g", code);
    location.href = u.toString();
    return;
  }
  if (e.target.id === "join-form") {
    const name = state.name.trim();
    if (!name) return toast("Type your name first.");
    if (!state.colour) return toast("Pick your train colour.");
    if (others().some((p) => p.colour === state.colour)) return toast("Someone has just taken that colour. Pick another.");
    const editing = state.editing && state.me;
    send(async () => {
      if (editing) {
        await state.be.updatePlayer(state.code, state.be.uid, { name, colour: state.colour });
      } else {
        await state.be.setPlayer(state.code, state.be.uid, {
          name,
          colour: state.colour,
          station: R.stationSuffix(state.be.uid + name),
          joinedAt: state.be.now(),
          scores: {},
          locked: {},
          hands: {}
        });
      }
      state.joined = true;
      state.editing = false;
      render();
    });
  }
});

/* ---------- Start ---------- */

async function init() {
  render();
  if (!state.code) return;
  try {
    state.be = await createBackend();
  } catch (err) {
    console.error(err);
    app.innerHTML = `<main class="screen"><h1 class="title">Can't connect</h1><p class="lead">Check your signal, then reload this page.</p></main>`;
    return;
  }
  state.be.watchGame(state.code, (g) => {
    state.game = g;
    state.gameMissing = !g;
    render();
  });
  state.be.watchPlayers(state.code, (list) => {
    state.players = list;
    state.me = list.find((p) => p.id === state.be.uid) || null;
    if (state.me) state.joined = true;
    render();
  });
}

init();
