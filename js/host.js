// The big screen: runs the game, shows the track and reveals each round.

import { createBackend } from "./backend.js";
import * as R from "./rules.js";
import { esc, station, hubImage, hubContents, trainImage, IVORY } from "./art.js";
import * as S from "./sound.js";
import { confetti } from "./confetti.js";
import qrcode from "./vendor/qrcode.mjs";

// Track geometry, in the SVG's coordinate space (1220 x 1000).
// The top of the space is left clear for the score bubble above the top station.
const CX = 610, CY = 557, RX = 396, RY = 273;
const SRX = RX + 120, SRY = RY + 108; // stations sit just outside the track
const TOP = -Math.PI / 2;
const HOST_KEY = "mt-host-game";
const HUB_SIZE = 470; // centre piece, sized to sit just inside the track
const TRAIN_LENGTH = 96; // the results train on the track

const svg = document.getElementById("track");
const panel = document.getElementById("panel");
const sheet = document.getElementById("sheet");
const canvas = document.getElementById("confetti");

const state = {
  be: null,
  code: null,
  game: null,
  players: [],
  unsubs: [],
  trainTheta: TOP,
  revealing: false,
  revealed: null, // Map of player id -> { score, winner } while the reveal runs
  revealText: "",
  spotlightKey: null,
  nobody: false,
  tipIndex: 0,
  resumeCode: null,
  busy: false
};

const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const sleep = (ms) => new Promise((r) => setTimeout(r, reduced() ? Math.min(ms, 300) : ms));
const byId = (id) => state.players.find((p) => p.id === id);
const seated = () => (state.game?.seatOrder || []).map(byId).filter(Boolean);
const angleFor = (i, n) => TOP + (2 * Math.PI * i) / n;
const trackPt = (t) => [CX + RX * Math.cos(t), CY + RY * Math.sin(t)];
const stationPt = (t) => [CX + SRX * Math.cos(t), CY + SRY * Math.sin(t)];
const norm = (t) => Math.atan2(Math.sin(t), Math.cos(t));
const trunc = (s, n) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

function thetaOf(id) {
  const s = seated();
  const i = s.findIndex((p) => p.id === id);
  return i < 0 ? null : angleFor(i, s.length);
}

function toast(msg) {
  const el = document.getElementById("toast");
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => (el.hidden = true), 4500);
}

const safe = (fn) => async (...args) => {
  try {
    return await fn(...args);
  } catch (err) {
    console.error(err);
    toast("That didn't save. Check the internet connection and try again.");
  }
};

/* ---------- Track ---------- */

function buildTrack() {
  const ring = (rx, ry, attrs) => `<ellipse cx="${CX}" cy="${CY}" rx="${rx}" ry="${ry}" fill="none" ${attrs}/>`;
  svg.innerHTML = `
    <g class="rails" aria-hidden="true">
      ${ring(RX, RY, 'stroke="#2C463B" stroke-width="54"')}
      ${ring(RX, RY, 'stroke="#6E5A43" stroke-width="36" stroke-dasharray="8 13"')}
      ${ring(RX - 11, RY - 11, 'stroke="#B9B5A8" stroke-width="4"')}
      ${ring(RX + 11, RY + 11, 'stroke="#B9B5A8" stroke-width="4"')}
    </g>
    <g id="layer-hub" transform="translate(${CX} ${CY})">${hubImage(HUB_SIZE)}<g id="hub-contents"></g></g>
    <g id="layer-dir" aria-hidden="true"></g>
    <g id="layer-stations"></g>
    <g id="layer-train" aria-hidden="true"><g id="train">${trainImage("results", TRAIN_LENGTH)}</g></g>
    <g id="layer-bubbles"></g>`;
  placeTrain(state.trainTheta);
}

function placeTrain(t) {
  const [x, y] = trackPt(t);
  const dx = -RX * Math.sin(t), dy = RY * Math.cos(t); // direction of travel (clockwise)
  const ang = (Math.atan2(dy, dx) * 180) / Math.PI;
  document.getElementById("train").setAttribute("transform", `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${(ang - 90).toFixed(1)})`);
}

// Runs the train clockwise round the track to angle `target`.
function moveTrain(target) {
  const from = state.trainTheta;
  let dist = norm(target - from);
  if (Math.abs(dist) < 0.01) return Promise.resolve();
  if (dist < 0) dist += 2 * Math.PI;
  const ms = reduced() ? 0 : Math.max(700, (dist / (2 * Math.PI)) * 3200);
  return new Promise((resolve) => {
    const done = () => {
      state.trainTheta = norm(from + dist);
      placeTrain(state.trainTheta);
      resolve();
    };
    if (!ms) return done();
    const start = performance.now();
    const step = (now) => {
      const k = Math.min(1, (now - start) / ms);
      const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      placeTrain(from + dist * e);
      if (k < 1) requestAnimationFrame(step);
      else done();
    };
    requestAnimationFrame(step);
  });
}

function chip(label, kind) {
  const w = label.length * 8.6 + 30;
  return `<g class="chip chip-${kind}"><rect x="${-w / 2}" y="-15" width="${w}" height="30" rx="15"/><text y="5.5" text-anchor="middle">${esc(label)}</text></g>`;
}

function stationGroup(p, t) {
  const g = state.game;
  const [x, y] = stationPt(t);
  const hex = R.colourHex(p.colour);
  const isStarter = g?.phase === "playing" && g.starter === p.id;
  const choosing = g?.phase === "double" && !g.starter;
  const name = trunc(p.name || "Player", 12);
  const suffix = p.station || "Junction";
  const w = Math.max(116, Math.max(name.length * 12.5, suffix.length * 8.5) + 34);
  let status = "";
  if (g?.phase === "scoring") {
    const locked = R.isLocked(p, g.round);
    status = chip(locked ? "in the station" : "counting…", locked ? "ok" : "wait");
  } else if (isStarter) {
    status = chip("starts here", "start");
  }
  const a11y = choosing ? `role="button" tabindex="0" aria-label="${esc(R.stationName(p))} starts this round"` : `role="img" aria-label="${esc(R.stationName(p))}"`;
  return `<g class="station${isStarter ? " is-starter" : ""}${choosing ? " is-clickable" : ""}" data-id="${esc(p.id)}" transform="translate(${x.toFixed(1)} ${y.toFixed(1)})" ${a11y}>
    ${isStarter ? '<ellipse class="glow" cx="0" cy="-6" rx="96" ry="82"/>' : ""}
    ${station(hex)}
    <g transform="translate(0 16)">
      <rect x="${-w / 2}" y="0" width="${w}" height="46" rx="5" fill="${IVORY}"/>
      <rect x="${-w / 2}" y="0" width="9" height="46" rx="3" fill="${hex}"/>
      <text x="4" y="24" text-anchor="middle" class="sign-name">${esc(name)}</text>
      <text x="4" y="40" text-anchor="middle" class="sign-suffix">${esc(suffix)}</text>
    </g>
    ${status ? `<g transform="translate(0 -92)">${status}</g>` : ""}
  </g>`;
}

function renderDirection() {
  const layer = document.getElementById("layer-dir");
  const g = state.game;
  const t0 = g?.phase === "playing" && g.starter ? thetaOf(g.starter) : null;
  if (t0 == null) {
    layer.innerHTML = "";
    return;
  }
  let out = "";
  for (let k = 1; k <= 12; k++) {
    const t = t0 + (k * 2 * Math.PI) / 13;
    const [x, y] = trackPt(t);
    const ang = (Math.atan2(RY * Math.cos(t), -RX * Math.sin(t)) * 180) / Math.PI;
    out += `<polygon class="chev" style="animation-delay:${(k * 0.12).toFixed(2)}s" points="-8,-10 9,0 -8,10 -3,0" transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${ang.toFixed(1)})"/>`;
  }
  layer.innerHTML = out;
}

function bubble(x, y, { score, winner }, isNew) {
  const w = winner ? 156 : 96, h = winner ? 78 : 62;
  return `<g class="bubble${winner ? " bubble-win" : ""}${isNew ? " is-new" : ""}" transform="translate(${x.toFixed(1)} ${y.toFixed(1)})">
    <g class="bubble-in">
      <rect x="${-w / 2}" y="${-h}" width="${w}" height="${h}" rx="12"/>
      <polygon points="-11,-1 11,-1 0,13"/>
      <text class="bubble-score" y="${winner ? -32 : -24}" text-anchor="middle">${score}</text>
      <text class="bubble-label" y="${winner ? -12 : -9}" text-anchor="middle">${winner ? "round winner" : score === 1 ? "pip" : "pips"}</text>
    </g>
  </g>`;
}

function renderBubbles() {
  const layer = document.getElementById("layer-bubbles");
  const g = state.game;
  let entries = [];
  if (state.revealed) {
    entries = [...state.revealed.entries()];
  } else if (g?.phase === "standings") {
    const s = seated();
    const scores = s.map((p) => R.roundScore(p, g.round) ?? 0);
    const min = Math.min(...scores);
    entries = s.map((p, i) => [p.id, { score: scores[i], winner: scores[i] === min }]);
  }
  // Only bubbles that have just appeared (or just become the winner) get the pop animation.
  const shown = state.shownBubbles || (state.shownBubbles = new Map());
  if (!entries.length) shown.clear();
  layer.innerHTML = entries
    .map(([id, b]) => {
      const t = thetaOf(id);
      if (t == null) return "";
      const [x, y] = stationPt(t);
      const sig = `${b.score}:${b.winner}`;
      const isNew = shown.get(id) !== sig;
      shown.set(id, sig);
      return bubble(x, y - 98, b, isNew);
    })
    .join("");
}

// Gives each player (up to eight) the free spur that points most nearly at their station.
function spurTrains(players) {
  const free = new Set([0, 45, 90, 135, 180, 225, 270, 315]);
  const out = [];
  players.forEach((p, i) => {
    if (!free.size) return;
    const [x, y] = stationPt(angleFor(i, players.length));
    const want = ((Math.atan2(y - CY, x - CX) * 180) / Math.PI + 360) % 360;
    let best = null, bestGap = 999;
    for (const a of free) {
      const gap = Math.min(Math.abs(a - want), 360 - Math.abs(a - want));
      if (gap < bestGap) [best, bestGap] = [a, gap];
    }
    free.delete(best);
    out.push({ colourId: p.colour, angle: best });
  });
  return out;
}

function renderTrack() {
  const g = state.game;
  const s = seated();
  const showRound = g && ["double", "playing", "scoring", "reveal", "standings"].includes(g.phase);
  document.getElementById("hub-contents").innerHTML = hubContents(HUB_SIZE, showRound ? R.engineFor(g.round) : R.HIGH_DOUBLE, spurTrains(s));
  document.getElementById("layer-stations").innerHTML = s.map((p, i) => stationGroup(p, angleFor(i, s.length))).join("");
  renderDirection();
  renderBubbles();
}

/* ---------- Panel ---------- */

function playerUrl() {
  const u = new URL("play.html", location.href);
  u.search = "";
  u.hash = "";
  u.searchParams.set("g", state.code);
  if (state.be.demo) u.searchParams.set("demo", "1");
  return u.toString();
}

function qrSvg(text) {
  const qr = qrcode(0, "M");
  qr.addData(text);
  qr.make();
  return qr.createSvgTag({ cellSize: 6, margin: 3, scalable: true, alt: "QR code to join this game" });
}

const roundLabel = (g, extra = "") => `<p class="round-label">Round ${g.round + 1} of ${R.ROUNDS}${extra}</p>`;

function footer(showSheet = true) {
  return `<div class="panel-foot">
    ${showSheet ? '<button class="btn btn-quiet" data-action="sheet">Scoresheet</button>' : ""}
    <button class="btn btn-quiet" data-action="mute" aria-pressed="${S.isMuted()}">${S.isMuted() ? "Sound off" : "Sound on"}</button>
  </div>`;
}

function standingsHtml(through, compareTo) {
  const s = seated();
  const rows = R.standings(s, through);
  const prev = compareTo != null && compareTo >= 0 ? new Map(R.standings(s, compareTo).map((r) => [r.player.id, r.pos])) : null;
  return `<ol class="standings">${rows
    .map((r) => {
      const p = r.player;
      let move = "";
      if (prev) {
        const d = prev.get(p.id) - r.pos;
        move = d > 0 ? `<span class="move up" title="Up ${d}">▲ ${d}</span>` : d < 0 ? `<span class="move down" title="Down ${-d}">▼ ${-d}</span>` : '<span class="move same" title="No change">–</span>';
      }
      return `<li><span class="pos">${R.ordinal(r.pos)}</span><span class="dot" style="--c:${R.colourHex(p.colour)}"></span><span class="who">${esc(p.name)}</span><span class="total">${r.total}</span>${move}</li>`;
    })
    .join("")}</ol>`;
}

function namesList(players) {
  const names = players.map((p) => esc(p.name));
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0] || "";
}

function startPanel() {
  return `<header class="brand">
      <h1 class="title">Mexican Train</h1>
      <p class="lead">Scores, rules and a bit of drama for game night.</p>
    </header>
    <fieldset class="setting">
      <legend>The double blank is worth</legend>
      <label><input type="radio" name="doubleBlank" value="0" checked> 0 points</label>
      <label><input type="radio" name="doubleBlank" value="50"> 50 points</label>
    </fieldset>
    <div class="actions">
      <button class="btn btn-primary" id="primary" data-action="new">New game</button>
      ${state.resumeCode ? `<button class="btn" data-action="resume">Resume game ${esc(state.resumeCode)}</button>` : ""}
    </div>`;
}

function lobbyPanel() {
  const s = seated();
  const url = new URL(playerUrl());
  const seats = s.length
    ? `<ol class="seats">${s
        .map(
          (p, i) => `<li>
            <span class="dot" style="--c:${R.colourHex(p.colour)}"></span>
            <span class="seat-name">${esc(p.name)} <small>${esc(p.station || "")}</small></span>
            <span class="seat-tools">
              <button class="icon" data-action="up" data-id="${esc(p.id)}" ${i === 0 ? "disabled" : ""} aria-label="Move ${esc(p.name)} up">↑</button>
              <button class="icon" data-action="down" data-id="${esc(p.id)}" ${i === s.length - 1 ? "disabled" : ""} aria-label="Move ${esc(p.name)} down">↓</button>
              <button class="icon" data-action="remove" data-id="${esc(p.id)}" aria-label="Remove ${esc(p.name)}">✕</button>
            </span>
          </li>`
        )
        .join("")}</ol>`
    : '<p class="empty">Waiting for the first player to scan.</p>';
  return `<h1 class="title">All aboard</h1>
    <div class="join">
      <div class="qr">${qrSvg(playerUrl())}</div>
      <div class="join-text">
        <p class="code-line">Game code<span class="code">${esc(state.code)}</span></p>
        <p class="url">${esc(url.host + url.pathname)}</p>
        ${state.be.demo ? `<p><a href="${esc(playerUrl())}" target="_blank" rel="noopener">Open a test player</a></p>` : ""}
      </div>
    </div>
    <p class="lead">Scan one at a time, going clockwise round the table. Use the arrows to match the seating if anyone jumps the queue.</p>
    ${seats}
    <p class="hint">The double blank is worth ${Number(state.game.settings?.doubleBlank || 0)} points.</p>
    <div class="actions">
      <button class="btn btn-primary" id="primary" data-action="start" ${s.length < 2 ? "disabled" : ""}>Start game</button>
    </div>
    ${footer(false)}`;
}

function doublePanel(g) {
  const n = R.engineFor(g.round);
  const players = seated().length;
  return `${roundLabel(g)}
    <h1 class="title">Who has the ${R.doubleName(n)}?</h1>
    <p class="lead">${R.dealText(players)}. Whoever holds the ${R.doubleName(n)} taps “I've got it!” on their phone.</p>
    ${
      state.nobody
        ? `<div class="notice">Nobody has it yet. Take turns drawing from the boneyard until it turns up, then tap “I've got it!”.</div>`
        : '<div class="actions"><button class="btn" data-action="nobody">Nobody has it</button></div>'
    }
    <p class="hint">Or click a station to choose who starts.</p>
    ${g.round > 0 ? `<h2 class="sub">Standings</h2>${standingsHtml(g.round - 1, null)}` : ""}
    ${footer()}`;
}

function playingPanel(g) {
  const starter = byId(g.starter);
  return `${roundLabel(g)}
    <h1 class="title">${starter ? esc(R.stationName(starter)) : "Someone"} starts</h1>
    <p class="lead">Play goes clockwise. Every train begins with a tile matching the ${R.doubleName(R.engineFor(g.round))}.</p>
    <div class="tip"><p id="tip">${esc(R.TIPS[state.tipIndex % R.TIPS.length])}</p></div>
    <div class="actions">
      <button class="btn btn-primary" id="primary" data-action="roundover">Round over: count up</button>
    </div>
    ${footer()}`;
}

function scoringPanel(g) {
  const s = seated();
  const done = s.filter((p) => R.isLocked(p, g.round)).length;
  return `${roundLabel(g)}
    <h1 class="title">Counting up</h1>
    <p class="lead">${done} of ${s.length} in the station. Scores stay hidden until the reveal.</p>
    <ul class="status-list">${s
      .map((p) => {
        const ok = R.isLocked(p, g.round);
        return `<li class="${ok ? "ok" : "wait"}"><span class="dot" style="--c:${R.colourHex(p.colour)}"></span><span class="who">${esc(p.name)}</span><span class="state">${ok ? "in the station" : "counting…"}</span></li>`;
      })
      .join("")}</ul>
    <div class="actions">
      <button class="btn btn-primary" id="primary" data-action="reveal" ${done < s.length ? "disabled" : ""}>Reveal the round</button>
    </div>
    <p class="hint">Someone's phone gone flat? Enter their score from the scoresheet.</p>
    ${footer()}`;
}

function revealPanel(g) {
  return `${roundLabel(g)}
    <h1 class="title" id="reveal-text">${esc(state.revealText || "The results train is leaving the station…")}</h1>
    <p class="lead">Worst score first. The round winner's station comes last.</p>`;
}

function standingsPanel(g) {
  const s = seated();
  const scores = s.map((p) => R.roundScore(p, g.round) ?? 0);
  const min = Math.min(...scores);
  const winners = s.filter((_, i) => scores[i] === min);
  const last = g.round + 1 >= R.ROUNDS;
  return `${roundLabel(g, " results")}
    <h1 class="title">${namesList(winners)} ${winners.length > 1 ? "share" : "wins"} the round</h1>
    ${standingsHtml(g.round, g.round > 0 ? g.round - 1 : null)}
    <div class="actions">
      <button class="btn btn-primary" id="primary" data-action="next">${last ? "See the final results" : `Next round: ${R.doubleName(R.engineFor(g.round + 1))}`}</button>
      ${last ? "" : '<button class="btn btn-quiet" data-action="finish">Finish the game here</button>'}
    </div>
    ${footer()}`;
}

function finishedPanel(g) {
  const rows = R.standings(seated(), g.round);
  const winners = rows.filter((r) => r.pos === 1).map((r) => r.player);
  const podium = rows.slice(0, 3);
  return `<p class="round-label">Final results after ${g.round + 1} ${g.round === 0 ? "round" : "rounds"}</p>
    <h1 class="title">${namesList(winners)} ${winners.length > 1 ? "share the win" : "wins the game"}</h1>
    <ol class="podium">${podium
      .map(
        (r) => `<li class="place-${r.pos}"><span class="dot" style="--c:${R.colourHex(r.player.colour)}"></span><span class="who">${esc(r.player.name)}</span><span class="total">${r.total}</span><span class="pos">${R.ordinal(r.pos)}</span></li>`
      )
      .join("")}</ol>
    ${rows.length > 3 ? standingsHtml(g.round, null) : ""}
    <div class="actions">
      <button class="btn btn-primary" id="primary" data-action="newgame">Start a new game</button>
    </div>
    ${footer()}`;
}

function renderPanel() {
  const g = state.game;
  let html;
  if (!g) html = startPanel();
  else if (g.phase === "lobby") html = lobbyPanel();
  else if (g.phase === "double") html = doublePanel(g);
  else if (g.phase === "playing") html = playingPanel(g);
  else if (g.phase === "scoring") html = scoringPanel(g);
  else if (g.phase === "reveal") html = revealPanel(g);
  else if (g.phase === "standings") html = standingsPanel(g);
  else html = finishedPanel(g);
  const focusedAction = document.activeElement?.closest?.("#panel [data-action]")?.dataset.action;
  panel.innerHTML = html;
  if (focusedAction) panel.querySelector(`[data-action="${focusedAction}"]`)?.focus();
}

function render() {
  renderTrack();
  renderPanel();
  if (!sheet.hidden) renderSheet();
}

/* ---------- Scoresheet ---------- */

function renderSheet() {
  const g = state.game;
  if (!g) return;
  const s = seated();
  const rounds = Array.from({ length: R.ROUNDS }, (_, r) => r);
  sheet.innerHTML = `<div class="sheet-card" role="dialog" aria-modal="true" aria-labelledby="sheet-title">
    <div class="sheet-head">
      <h2 id="sheet-title">Scoresheet</h2>
      <button class="btn btn-quiet" data-sheet="close">Close</button>
    </div>
    <p class="hint">Columns are the engine double for each round. Click a score to correct it.</p>
    <div class="sheet-scroll">
      <table>
        <thead><tr><th scope="col">Player</th>${rounds.map((r) => `<th scope="col">${R.engineFor(r)}</th>`).join("")}<th scope="col">Total</th></tr></thead>
        <tbody>${s
          .map(
            (p) => `<tr><th scope="row"><span class="dot" style="--c:${R.colourHex(p.colour)}"></span>${esc(p.name)}</th>${rounds
              .map((r) => {
                if (r > g.round) return "<td></td>";
                const v = R.roundScore(p, r);
                return `<td><button class="cell" data-sheet="edit" data-id="${esc(p.id)}" data-round="${r}" aria-label="${esc(p.name)}, round ${r + 1}: ${v ?? "no score"}">${v ?? "–"}</button></td>`;
              })
              .join("")}<td class="sum">${R.totalThrough(p, R.ROUNDS - 1)}</td></tr>`
          )
          .join("")}</tbody>
      </table>
    </div>
  </div>`;
}

function openSheet() {
  renderSheet();
  sheet.hidden = false;
  sheet.querySelector('[data-sheet="close"]')?.focus();
}

function closeSheet() {
  sheet.hidden = true;
  panel.querySelector('[data-action="sheet"]')?.focus();
}

sheet.addEventListener("click", (e) => {
  if (e.target === sheet) return closeSheet();
  const b = e.target.closest("[data-sheet]");
  if (!b) return;
  if (b.dataset.sheet === "close") return closeSheet();
  const p = byId(b.dataset.id);
  const r = Number(b.dataset.round);
  if (!p) return;
  const current = R.roundScore(p, r);
  const input = window.prompt(`Score for ${p.name} in round ${r + 1} (${R.doubleName(R.engineFor(r))})`, current ?? "");
  if (input === null) return;
  const n = Number.parseInt(input, 10);
  if (!Number.isFinite(n) || n < 0) return toast("Scores are whole numbers, 0 or more.");
  safe(() => state.be.updatePlayer(state.code, p.id, { [`scores.${R.roundKey(r)}`]: n, [`locked.${R.roundKey(r)}`]: true }))();
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !sheet.hidden) closeSheet();
});

/* ---------- Game flow ---------- */

function attach(code) {
  state.unsubs.forEach((u) => u());
  state.code = code;
  state.game = null;
  state.players = [];
  state.spotlightKey = null;
  localStorage.setItem(HOST_KEY, code);
  state.unsubs = [state.be.watchGame(code, onGame), state.be.watchPlayers(code, onPlayers)];
}

function detach() {
  state.unsubs.forEach((u) => u());
  state.unsubs = [];
  state.code = null;
  state.game = null;
  state.players = [];
  state.resumeCode = null;
  localStorage.removeItem(HOST_KEY);
  render();
}

function onGame(g) {
  const prev = state.game;
  state.game = g;
  if (!g) {
    detach();
    toast("That game no longer exists. Start a new one.");
    return;
  }
  if (g.phase === "playing" && g.starter) {
    const key = `${g.round}:${g.starter}`;
    if (state.spotlightKey !== key) {
      state.spotlightKey = key;
      if (prev && prev.phase === "double") spotlight(g.starter);
    }
  }
  if (g.phase !== "double") state.nobody = false;
  if (g.phase === "reveal" && !state.revealing) safe(() => state.be.updateGame(state.code, { phase: "standings" }))();
  if (g.phase === "finished" && prev && prev.phase !== "finished") celebrate();
  syncSeats();
  checkClaims();
  render();
}

function onPlayers(list) {
  state.players = list;
  syncSeats();
  checkClaims();
  render();
}

// New players join the end of the seating order; removed players drop out of it.
function syncSeats() {
  const g = state.game;
  if (!g || state.seatSyncing) return;
  const ids = new Set(state.players.map((p) => p.id));
  const current = (g.seatOrder || []).filter((id) => ids.has(id));
  const joined = (p) => state.be.millis(p.joinedAt) ?? Number.MAX_SAFE_INTEGER;
  const newcomers = state.players.filter((p) => !current.includes(p.id)).sort((a, b) => joined(a) - joined(b)).map((p) => p.id);
  const next = [...current, ...newcomers];
  if (next.join("|") === (g.seatOrder || []).join("|")) return;
  state.seatSyncing = true;
  safe(() => state.be.updateGame(state.code, { seatOrder: next }))().finally(() => (state.seatSyncing = false));
}

// The first "I've got it!" for this round's double picks who starts.
function checkClaims() {
  const g = state.game;
  if (!g || g.phase !== "double" || g.starter || state.claiming) return;
  const at = (p) => state.be.millis(p.claim?.at);
  const claims = state.players.filter((p) => p.claim?.round === g.round && at(p) != null && (g.seatOrder || []).includes(p.id)).sort((a, b) => at(a) - at(b));
  if (!claims.length) return;
  state.claiming = true;
  safe(() => state.be.updateGame(state.code, { starter: claims[0].id, phase: "playing" }))().finally(() => (state.claiming = false));
}

async function spotlight(id) {
  await sleep(60);
  const t = thetaOf(id);
  if (t == null) return;
  await moveTrain(t);
  S.whistle(1.3);
}

function screenPos(x, y) {
  const pt = svg.createSVGPoint();
  pt.x = x;
  pt.y = y;
  const sp = pt.matrixTransform(svg.getScreenCTM());
  const r = canvas.getBoundingClientRect();
  return { x: (sp.x - r.left) / r.width, y: (sp.y - r.top) / r.height };
}

function setRevealText(text) {
  state.revealText = text;
  const el = document.getElementById("reveal-text");
  if (el) el.textContent = text;
}

async function runReveal() {
  const g = state.game;
  if (state.revealing || !g) return;
  const r = g.round;
  const list = seated().map((p) => ({ p, score: R.roundScore(p, r) ?? 0 }));
  if (!list.length) return;
  const min = Math.min(...list.map((x) => x.score));
  list.sort((a, b) => b.score - a.score); // worst first, so a winner comes last

  state.revealing = true;
  state.revealed = new Map();
  state.revealText = "The results train is leaving the station…";
  try {
    await state.be.updateGame(state.code, { phase: "reveal" });
  } catch (err) {
    console.error(err);
    state.revealing = false;
    state.revealed = null;
    toast("Couldn't start the reveal. Check the internet connection.");
    return;
  }

  for (let i = 0; i < list.length; i++) {
    const { p, score } = list[i];
    const last = i === list.length - 1;
    const t = thetaOf(p.id);
    if (last) {
      setRevealText("And the round goes to…");
      S.drumroll(2400);
      const started = performance.now();
      if (t != null) await moveTrain(t);
      const left = 2400 - (performance.now() - started);
      if (left > 0) await sleep(left);
      list.filter((x) => x.score === min).forEach((x) => state.revealed.set(x.p.id, { score: x.score, winner: true }));
      renderBubbles();
      setRevealText(`${R.stationName(p)}!`);
      S.whistle(1.6);
      if (t != null) {
        const [x, y] = stationPt(t);
        confetti(canvas, [R.colourHex(p.colour), "#F2C230", IVORY], screenPos(x, y - 60));
      }
      await sleep(3000);
    } else {
      setRevealText(`${R.stationName(p)}…`);
      if (t != null) await moveTrain(t);
      state.revealed.set(p.id, { score, winner: false });
      renderBubbles();
      S.ding(620 + i * 45);
      await sleep(1400);
    }
  }

  state.revealed = null;
  state.revealText = "";
  await safe(() => state.be.updateGame(state.code, { phase: "standings" }))();
  state.revealing = false;
  render();
}

function celebrate() {
  S.whistle(2);
  const s = seated();
  confetti(canvas, [...s.map((p) => R.colourHex(p.colour)), "#F2C230", IVORY], screenPos(CX, CY));
}

async function newGame() {
  if (state.busy) return;
  state.busy = true;
  try {
    const doubleBlank = Number(panel.querySelector('input[name="doubleBlank"]:checked')?.value || 0);
    let code = R.makeCode();
    for (let i = 0; i < 5 && (await state.be.gameExists(code)); i++) code = R.makeCode();
    await state.be.createGame(code, {
      code,
      hostUid: state.be.uid,
      createdAt: state.be.now(),
      phase: "lobby",
      round: 0,
      seatOrder: [],
      starter: null,
      settings: { doubleBlank }
    });
    attach(code);
  } catch (err) {
    console.error(err);
    toast("Couldn't create the game. Check the internet connection and the Firebase settings.");
  } finally {
    state.busy = false;
  }
}

function moveSeat(id, delta) {
  const order = [...(state.game.seatOrder || [])];
  const i = order.indexOf(id);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= order.length) return;
  [order[i], order[j]] = [order[j], order[i]];
  safe(() => state.be.updateGame(state.code, { seatOrder: order }))();
}

const actions = {
  new: () => newGame(),
  resume: () => attach(state.resumeCode),
  up: (b) => moveSeat(b.dataset.id, -1),
  down: (b) => moveSeat(b.dataset.id, 1),
  remove: (b) => {
    const p = byId(b.dataset.id);
    if (!p || !window.confirm(`Remove ${p.name} from the game?`)) return;
    safe(async () => {
      await state.be.deletePlayer(state.code, p.id);
      await state.be.updateGame(state.code, { seatOrder: (state.game.seatOrder || []).filter((id) => id !== p.id) });
    })();
  },
  start: () => safe(() => state.be.updateGame(state.code, { phase: "double", round: 0, starter: null }))(),
  nobody: () => {
    state.nobody = true;
    renderPanel();
  },
  roundover: () => safe(() => state.be.updateGame(state.code, { phase: "scoring" }))(),
  reveal: () => runReveal(),
  next: () => {
    const g = state.game;
    if (g.round + 1 >= R.ROUNDS) return safe(() => state.be.updateGame(state.code, { phase: "finished" }))();
    safe(() => state.be.updateGame(state.code, { round: g.round + 1, phase: "double", starter: null }))();
  },
  finish: () => {
    if (window.confirm("Finish the game after this round?")) safe(() => state.be.updateGame(state.code, { phase: "finished" }))();
  },
  newgame: () => detach(),
  sheet: () => openSheet(),
  mute: () => {
    S.setMuted(!S.isMuted());
    renderPanel();
  }
};

panel.addEventListener("click", (e) => {
  const b = e.target.closest("[data-action]");
  if (!b || b.disabled) return;
  S.unlock();
  actions[b.dataset.action]?.(b);
});

function chooseStarter(el) {
  const g = state.game;
  if (!el || g?.phase !== "double" || g.starter) return;
  S.unlock();
  safe(() => state.be.updateGame(state.code, { starter: el.dataset.id, phase: "playing" }))();
}

svg.addEventListener("click", (e) => chooseStarter(e.target.closest(".station.is-clickable")));
svg.addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === " ") {
    const el = e.target.closest(".station.is-clickable");
    if (el) {
      e.preventDefault();
      chooseStarter(el);
    }
  }
});

// Space or Enter anywhere presses the main button, handy with a wireless keyboard.
document.addEventListener("keydown", (e) => {
  if ((e.key === " " || e.key === "Enter") && (document.activeElement === document.body || !document.activeElement)) {
    const b = document.getElementById("primary");
    if (b && !b.disabled) {
      e.preventDefault();
      b.click();
    }
  }
});

document.addEventListener("pointerdown", () => S.unlock());

setInterval(() => {
  if (state.game?.phase !== "playing") return;
  state.tipIndex++;
  const el = document.getElementById("tip");
  if (el) el.textContent = R.TIPS[state.tipIndex % R.TIPS.length];
}, 12000);

/* ---------- Start ---------- */

async function init() {
  buildTrack();
  renderPanel();
  try {
    state.be = await createBackend();
  } catch (err) {
    console.error(err);
    panel.innerHTML = `<h1 class="title">Can't reach Firebase</h1><p class="lead">Check the internet connection and the settings in js/config.js, then reload the page.</p>`;
    return;
  }
  if (state.be.demo) document.getElementById("demo-banner").hidden = false;
  const saved = localStorage.getItem(HOST_KEY);
  if (saved) {
    const g = await state.be.getGame(saved).catch(() => null);
    if (g && g.hostUid === state.be.uid && g.phase !== "finished") state.resumeCode = saved;
  }
  render();
}

init();
