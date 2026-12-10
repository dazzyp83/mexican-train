// One interface, two backends:
//  - Firebase (Firestore + anonymous sign-in) for real games with phones.
//  - Demo, which keeps everything in this browser's storage so the app can be tried in tabs on one computer.

import { firebaseConfig, FIREBASE_VERSION } from "./config.js";

export function isDemo() {
  const params = new URLSearchParams(location.search);
  return params.has("demo") || !firebaseConfig.apiKey;
}

export async function createBackend() {
  return isDemo() ? demoBackend() : firebaseBackend();
}

// Sets a value at a dotted path such as "scores.r3".
function setPath(obj, path, value) {
  const parts = path.split(".");
  let o = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    if (typeof o[parts[i]] !== "object" || o[parts[i]] === null) o[parts[i]] = {};
    o = o[parts[i]];
  }
  o[parts[parts.length - 1]] = value;
}

function demoBackend() {
  let uid = sessionStorage.getItem("mtd-uid");
  if (!uid) {
    uid = "demo-" + Math.random().toString(36).slice(2, 10);
    sessionStorage.setItem("mtd-uid", uid);
  }
  const key = (code) => "mtd:" + code;
  const read = (code) => JSON.parse(localStorage.getItem(key(code)) || "null");
  const listeners = new Set();
  const notify = (code) => queueMicrotask(() => listeners.forEach((l) => l(code)));

  const write = (code, fn) => {
    const s = read(code) || { game: null, players: {} };
    fn(s);
    localStorage.setItem(key(code), JSON.stringify(s));
    notify(code);
  };

  window.addEventListener("storage", (e) => {
    if (e.key && e.key.startsWith("mtd:")) notify(e.key.slice(4));
  });

  const watch = (code, pick, cb) => {
    const l = (c) => {
      if (c === code) cb(pick(read(code)));
    };
    listeners.add(l);
    queueMicrotask(() => l(code));
    return () => listeners.delete(l);
  };

  return {
    demo: true,
    uid,
    now: () => Date.now(),
    millis: (v) => (typeof v === "number" ? v : null),
    async gameExists(code) {
      return !!read(code)?.game;
    },
    async getGame(code) {
      return read(code)?.game ?? null;
    },
    async createGame(code, data) {
      write(code, (s) => {
        s.game = data;
        s.players = {};
      });
    },
    async updateGame(code, patch) {
      write(code, (s) => {
        for (const [k, v] of Object.entries(patch)) setPath(s.game, k, v);
      });
    },
    watchGame(code, cb) {
      return watch(code, (s) => s?.game ?? null, cb);
    },
    watchPlayers(code, cb) {
      return watch(code, (s) => Object.entries(s?.players || {}).map(([id, p]) => ({ id, ...p })), cb);
    },
    async setPlayer(code, id, data) {
      write(code, (s) => {
        s.players[id] = { ...(s.players[id] || {}), ...data };
      });
    },
    async updatePlayer(code, id, patch) {
      write(code, (s) => {
        if (!s.players[id]) throw new Error("Player not found");
        for (const [k, v] of Object.entries(patch)) setPath(s.players[id], k, v);
      });
    },
    async deletePlayer(code, id) {
      write(code, (s) => {
        delete s.players[id];
      });
    }
  };
}

async function firebaseBackend() {
  const base = `https://www.gstatic.com/firebasejs/${FIREBASE_VERSION}`;
  const [{ initializeApp }, authMod, fs] = await Promise.all([
    import(`${base}/firebase-app.js`),
    import(`${base}/firebase-auth.js`),
    import(`${base}/firebase-firestore.js`)
  ]);

  const app = initializeApp(firebaseConfig);
  const auth = authMod.getAuth(app);
  await auth.authStateReady();
  if (!auth.currentUser) await authMod.signInAnonymously(auth); // silent: no login screen for anyone
  const uid = auth.currentUser.uid;
  const db = fs.getFirestore(app);

  const gameRef = (code) => fs.doc(db, "games", code);
  const playerRef = (code, id) => fs.doc(db, "games", code, "players", id);

  return {
    demo: false,
    uid,
    now: () => fs.serverTimestamp(),
    millis: (v) => (v && typeof v.toMillis === "function" ? v.toMillis() : null),
    async gameExists(code) {
      return (await fs.getDoc(gameRef(code))).exists();
    },
    async getGame(code) {
      const snap = await fs.getDoc(gameRef(code));
      return snap.exists() ? snap.data() : null;
    },
    createGame: (code, data) => fs.setDoc(gameRef(code), data),
    updateGame: (code, patch) => fs.updateDoc(gameRef(code), patch),
    watchGame(code, cb) {
      return fs.onSnapshot(gameRef(code), (snap) => cb(snap.exists() ? snap.data() : null));
    },
    watchPlayers(code, cb) {
      return fs.onSnapshot(fs.collection(db, "games", code, "players"), (snap) =>
        cb(snap.docs.map((d) => ({ id: d.id, ...d.data() })))
      );
    },
    setPlayer: (code, id, data) => fs.setDoc(playerRef(code, id), data, { merge: true }),
    updatePlayer: (code, id, patch) => fs.updateDoc(playerRef(code, id), patch),
    deletePlayer: (code, id) => fs.deleteDoc(playerRef(code, id))
  };
}
