import { WorkerEngine, analyseGame, summarize, commentFor, classify } from "./core.js";
import { PIECES } from "./pieces.js";

const $ = (id) => document.getElementById(id);
const el = {
  name: $("name"), depth: $("depth"), run: $("run"), status: $("status"), bar: $("barfill"),
  result: $("result"), summary: $("summary"), board: $("board"), arrows: $("arrows"),
  comment: $("comment"), graph: $("graph"), moves: $("moves"),
};
const st = { plies: [], evals: [], mine: "w", i: 0 };
const SVG = "http://www.w3.org/2000/svg";

try { el.name.value = localStorage.getItem("trener-jmeno") || ""; } catch { /* soukromý režim */ }

// ---------- stahování partie z Chess.com ----------

async function getJson(url) {
  let r;
  try { r = await fetch(url); } catch { throw new Error("Nepodařilo se spojit s Chess.com. Zkontroluj připojení."); }
  if (r.status === 404) throw new Error("Takový uživatel na Chess.com neexistuje.");
  if (!r.ok) throw new Error(`Chess.com neodpovídá (${r.status}). Zkus to později.`);
  return r.json();
}

async function findGame(user) {
  const archives = (await getJson(`https://api.chess.com/pub/player/${encodeURIComponent(user)}/games/archives`)).archives;
  for (const month of [...archives].reverse()) {
    const games = (await getJson(month)).games.filter((g) => g.rules === "chess" && g.pgn);
    if (games.length) return games.reduce((a, g) => (g.end_time > a.end_time ? g : a));
  }
  throw new Error("Nenašel jsem žádnou dohranou partii.");
}

// ---------- šachovnice ----------

const pieceCache = {};
function pieceImage(key) {
  return (pieceCache[key] ||= `url("data:image/svg+xml;utf8,${encodeURIComponent(PIECES[key])}")`);
}

function parseFen(fen) {
  return fen.split(" ")[0].split("/").map((row) => {
    const out = [];
    for (const ch of row) {
      if (/\d/.test(ch)) for (let k = 0; k < +ch; k++) out.push(null);
      else out.push((ch === ch.toUpperCase() ? "w" : "b") + ch.toUpperCase());
    }
    return out;
  });
}

function center(square) {
  const file = "abcdefgh".indexOf(square[0]), rank = +square[1] - 1;
  const flip = st.mine === "b";
  return [(flip ? 7 - file : file) + 0.5, (flip ? rank : 7 - rank) + 0.5];
}

function drawBoard(p) {
  const rows = parseFen(p.fen), flip = st.mine === "b";
  el.board.replaceChildren();
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const rr = flip ? 7 - r : r, ff = flip ? 7 - f : f;
      const name = "abcdefgh"[ff] + (8 - rr);
      const sq = document.createElement("div");
      sq.className = "sq" + ((ff + (7 - rr)) % 2 === 0 ? " dark" : "") + (name === p.from || name === p.to ? " hl" : "");
      const piece = rows[rr][ff];
      if (piece) {
        const d = document.createElement("div");
        d.className = "piece";
        d.style.backgroundImage = pieceImage(piece);
        sq.append(d);
      }
      if (f === 0) sq.insertAdjacentHTML("beforeend", `<span class="coord r">${8 - rr}</span>`);
      if (r === 7) sq.insertAdjacentHTML("beforeend", `<span class="coord f">${"abcdefgh"[ff]}</span>`);
      el.board.append(sq);
    }
  }
}

function arrow(uci, color) {
  const [x1, y1] = center(uci.slice(0, 2)), [x2, y2] = center(uci.slice(2, 4));
  const len = Math.hypot(x2 - x1, y2 - y1), ux = (x2 - x1) / len, uy = (y2 - y1) / len;
  const bx = x2 - ux * 0.38, by = y2 - uy * 0.38;
  const line = document.createElementNS(SVG, "line");
  for (const [k, v] of Object.entries({ x1, y1, x2: bx, y2: by, stroke: color, "stroke-width": 0.16,
    "stroke-linecap": "round", opacity: 0.88 })) line.setAttribute(k, v);
  const head = document.createElementNS(SVG, "polygon");
  head.setAttribute("points", `${x2},${y2} ${bx - uy * 0.22},${by + ux * 0.22} ${bx + uy * 0.22},${by - ux * 0.22}`);
  head.setAttribute("fill", color);
  head.setAttribute("opacity", 0.88);
  el.arrows.append(line, head);
}

// ---------- graf a seznam ----------

function drawGraph() {
  const W = el.graph.clientWidth || 340, H = 90, n = st.plies.length;
  el.graph.setAttribute("viewBox", `0 0 ${W} ${H}`);
  if (!n) { el.graph.innerHTML = ""; return; }
  const y = (v) => H / 2 - Math.max(-1, Math.min(1, v / 600)) * (H / 2 - 7);
  const x = (k) => (k / n) * W;
  let pts = `0,${y(st.evals[0])}`;
  for (let k = 1; k <= n; k++) pts += ` ${x(k - 0.5)},${y(st.evals[k])}`;
  let html = `<rect width="${W}" height="${H}" rx="6" fill="#1f1d1b"/>
    <line x1="0" y1="${H / 2}" x2="${W}" y2="${H / 2}" stroke="#555"/>
    <polyline points="${pts}" fill="none" stroke="#e0e0e0" stroke-width="2"/>`;
  for (const p of st.plies) {
    const l = p.mine && classify(p.loss);
    if (l) html += `<circle cx="${x(p.i + 0.5)}" cy="${y(st.evals[p.i + 1])}" r="4.5" fill="${l.color}"/>`;
  }
  html += `<line x1="${x(st.i + 0.5)}" y1="0" x2="${x(st.i + 0.5)}" y2="${H}" stroke="#4fc3f7" stroke-width="2"/>`;
  el.graph.innerHTML = html;
}

function buildList() {
  el.moves.replaceChildren();
  for (const p of st.plies) {
    const l = classify(p.loss);
    const li = document.createElement("li");
    li.className = p.mine ? "" : l ? "good" : "opp";
    if (p.mine && l) li.style.color = l.color;
    for (const t of [p.mine ? "Ty" : "Soupeř", p.number, p.san, l ? l.sign : ""]) {
      const s = document.createElement("span");
      s.textContent = t;
      li.append(s);
    }
    li.addEventListener("click", () => show(p.i));
    el.moves.append(li);
  }
}

// ---------- zobrazení tahu ----------

function show(i) {
  if (!st.plies.length) return;
  st.i = i = Math.max(0, Math.min(st.plies.length - 1, i));
  const p = st.plies[i];
  drawBoard(p);
  el.arrows.replaceChildren();
  const l = classify(p.loss);
  if (l && p.best && p.best !== p.uci) {
    arrow(p.uci, p.mine ? "#d32f2f" : "#ef6c00");
    arrow(p.best, "#1565c0");
  } else {
    arrow(p.uci, p.mine ? "#2e7d32" : "#757575");
  }
  el.comment.replaceChildren(...commentFor(p).map((line) => {
    const para = document.createElement("p");
    para.className = line.k;
    para.textContent = line.t;
    return para;
  }));
  [...el.moves.children].forEach((li, k) => li.classList.toggle("sel", k === i));
  const li = el.moves.children[i];
  if (li && (li.offsetTop < el.moves.scrollTop || li.offsetTop + li.offsetHeight > el.moves.scrollTop + el.moves.clientHeight))
    el.moves.scrollTop = li.offsetTop - el.moves.clientHeight / 2;
  drawGraph();
}

function mistakes() {
  return st.plies.filter((p) => p.mine && classify(p.loss)).map((p) => p.i);
}

function jump(step) {
  const m = mistakes();
  if (!m.length) return;
  const pick = step > 0 ? m.find((k) => k > st.i) ?? m[0] : [...m].reverse().find((k) => k < st.i) ?? m[m.length - 1];
  show(pick);
}

// ---------- spuštění rozboru ----------

function setStatus(text, fraction) {
  el.status.textContent = text;
  if (fraction !== undefined) el.bar.style.width = `${Math.round(fraction * 100)}%`;
}

async function run() {
  const user = el.name.value.trim().toLowerCase();
  if (!user) { setStatus("Nejdřív napiš své jméno z Chess.com."); return; }
  try { localStorage.setItem("trener-jmeno", el.name.value.trim()); } catch { /* nevadí */ }
  el.run.disabled = true;
  el.result.hidden = true;
  setStatus("Stahuji partii…", 0);
  let engine;
  try {
    const game = await findGame(user);
    st.mine = game.white.username.toLowerCase() === user ? "w" : "b";
    setStatus("Spouštím šachový engine…", 0.02);
    engine = new WorkerEngine("stockfish-19-lite-single.js");
    await engine.init();
    const { plies, evals } = await analyseGame(game.pgn, st.mine, engine, +el.depth.value,
      (k, n) => setStatus(`Analyzuji pozici ${k} z ${n}…`, 0.05 + 0.95 * (k / Math.max(n, 1))));
    st.plies = plies; st.evals = evals;
    el.summary.replaceChildren(...summarize(plies, game, st.mine).map((t) => {
      const d = document.createElement("div");
      d.textContent = t;
      return d;
    }));
    buildList();
    el.result.hidden = false;
    setStatus("Hotovo.", 1);
    const m = mistakes();
    show(m.length ? m[0] : 0);
    el.result.scrollIntoView?.({ behavior: "smooth", block: "start" });
  } catch (e) {
    setStatus("Něco se pokazilo: " + (e.message || e), 0);
  } finally {
    if (engine) engine.stop();
    el.run.disabled = false;
  }
}

el.run.addEventListener("click", run);
el.name.addEventListener("keydown", (e) => { if (e.key === "Enter") run(); });
$("prev").addEventListener("click", () => show(st.i - 1));
$("next").addEventListener("click", () => show(st.i + 1));
$("prevMistake").addEventListener("click", () => jump(-1));
$("nextMistake").addEventListener("click", () => jump(1));
el.graph.addEventListener("click", (e) => {
  const r = el.graph.getBoundingClientRect();
  show(Math.floor(((e.clientX - r.left) / r.width) * st.plies.length));
});
document.addEventListener("keydown", (e) => {
  if (["INPUT", "SELECT"].includes(document.activeElement.tagName)) return;
  if (e.key === "ArrowLeft") show(st.i - 1);
  if (e.key === "ArrowRight") show(st.i + 1);
});
window.addEventListener("resize", drawGraph);
