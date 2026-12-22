// Jádro trenéra: rozbor partie. Nezávisí na prohlížeči, takže jde testovat i v Node.js.
import { Chess } from "./chess.js";

export const NAMES = { p: "pěšcem", n: "jezdcem", b: "střelcem", r: "věží", q: "dámou", k: "králem" };
const VALUES = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
export const LEVELS = [
  { limit: 300, name: "hrubá chyba", sign: "??", color: "#ef5350" },
  { limit: 150, name: "chyba", sign: "?", color: "#ff9800" },
  { limit: 70, name: "nepřesnost", sign: "?!", color: "#fdd835" },
];
const RESULTS = {
  win: "výhra", agreed: "remíza", repetition: "remíza", stalemate: "remíza",
  insufficient: "remíza", "50move": "remíza", timevsinsufficient: "remíza",
};

export const classify = (loss) => LEVELS.find((l) => loss >= l.limit) || null;

// ---------- komunikace se Stockfishem (protokol UCI) ----------

export class UciEngine {
  constructor() { this.handler = null; this.fail = null; }
  send() { throw new Error("send není implementováno"); }
  onLine(line) { if (this.handler) this.handler(line.trim()); }

  _wait(match, onInfo) {
    return new Promise((resolve, reject) => {
      this.fail = reject;
      this.handler = (line) => {
        if (onInfo) onInfo(line);
        if (line.startsWith(match)) { this.handler = null; resolve(line); }
      };
    });
  }

  async init() {
    let p = this._wait("uciok"); this.send("uci"); await p;
    p = this._wait("readyok"); this.send("isready"); await p;
  }

  // Vrací hodnocení z pohledu bílého (v setinách pěšce) a nejlepší pokračování.
  async analyse(fen, depth) {
    let score = null, pv = [];
    const p = this._wait("bestmove", (line) => {
      if (!line.startsWith("info") || line.includes("lowerbound") || line.includes("upperbound")) return;
      const s = line.match(/score (cp|mate) (-?\d+)/);
      const m = line.match(/ pv (.+)$/);
      if (s && m) { score = s; pv = m[1].trim().split(/\s+/); }
    });
    this.send("position fen " + fen);
    this.send("go depth " + depth);
    await p;
    if (!score) return { cp: 0, pv: [] };
    const n = parseInt(score[2], 10);
    let cp = score[1] === "cp" ? n : (n > 0 ? 10000 - n : -10000 - n);
    if (fen.split(" ")[1] === "b") cp = -cp;
    return { cp, pv };
  }
}

export class WorkerEngine extends UciEngine {
  constructor(url) {
    super();
    this.worker = new Worker(url);
    this.worker.onmessage = (e) => String(e.data).split("\n").forEach((l) => this.onLine(l));
    this.worker.onerror = () => { if (this.fail) this.fail(new Error("Šachový engine se nepodařilo načíst.")); };
  }
  send(line) { this.worker.postMessage(line); }
  stop() { this.worker.terminate(); }
}

// ---------- pomocné funkce ----------

function play(chess, uci) {
  return chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
}

export function describe(fen, uci) {
  const c = new Chess(fen);
  const from = uci.slice(0, 2), to = uci.slice(2, 4);
  const piece = c.get(from);
  const capture = !!c.get(to) || (piece.type === "p" && from[0] !== to[0]);
  return `${NAMES[piece.type]} z ${from} na ${to}` + (capture ? " (s braním)" : "");
}

function material(chess, color) {
  let total = 0;
  for (const row of chess.board())
    for (const p of row) if (p) total += VALUES[p.type] * (p.color === color ? 1 : -1);
  return total;
}

// Přehraje očekávané pokračování: změna materiálu a jestli končí matem.
function outcome(fen, line, color) {
  const c = new Chess(fen);
  const start = material(c, color);
  for (let i = 0; i < line.length; i++) {
    const m = play(c, line[i]);
    if (i >= 6 && !m.captured) { c.undo(); break; }
  }
  return { change: material(c, color) - start, mate: c.isCheckmate() };
}

export function why(fen, move, best, bestLine, replyLine) {
  const before = new Chess(fen);
  const color = before.turn();
  const after = new Chess(fen);
  play(after, move);
  const parts = [];
  if (replyLine.length) {
    const o = outcome(after.fen(), replyLine, color);
    const change = o.change + material(after, color) - material(before, color);
    const answer = describe(after.fen(), replyLine[0]);
    if (o.mate) parts.push(`Po tvém tahu ti hrozí mat, soupeř začne ${answer}.`);
    else if (change < 0) parts.push(`Po tvém tahu může soupeř hrát ${answer} a přijdeš o materiál (asi ${-change} b.).`);
  }
  const o = outcome(fen, bestLine, color);
  if (o.mate) parts.push("Lepší tah vedl k matu soupeře.");
  else if (o.change > 0) parts.push(`Lepším tahem bys získal materiál (asi ${o.change} b.).`);
  else {
    const c = new Chess(fen);
    play(c, best);
    if (c.isCheck()) parts.push("Lepší tah dával šach a držel iniciativu v tvých rukou.");
  }
  return parts.join(" ") || "Lepší tah ti dával výrazně silnější postavení.";
}

// ---------- rozbor celé partie ----------

async function evaluate(engine, fen, depth) {
  const c = new Chess(fen);
  if (c.isCheckmate()) return { cp: c.turn() === "w" ? -1000 : 1000, pv: [] };
  if (c.isGameOver()) return { cp: 0, pv: [] };
  const r = await engine.analyse(fen, depth);
  return { cp: Math.max(-1000, Math.min(1000, r.cp)), pv: r.pv };
}

export async function analyseGame(pgn, mine, engine, depth, progress) {
  const game = new Chess();
  game.loadPgn(pgn);
  const moves = game.history({ verbose: true });
  if (!moves.length) throw new Error("Partie nemá žádné tahy.");
  const fens = [moves[0].before, ...moves.map((m) => m.after)];
  const evals = [], lines = [];
  for (let k = 0; k < fens.length; k++) {
    progress(k, fens.length - 1);
    const r = await evaluate(engine, fens[k], depth);
    evals.push(r.cp);
    lines.push(r.pv);
  }
  const plies = moves.map((m, i) => {
    const sign = m.color === "w" ? 1 : -1;
    const uci = m.from + m.to + (m.promotion || "");
    const best = lines[i][0] || null;
    const loss = uci === best ? 0 : Math.max(0, sign * (evals[i] - evals[i + 1]));
    return {
      i, fen: fens[i], uci, from: m.from, to: m.to, san: m.san, color: m.color,
      mine: m.color === mine, loss, best, bestLine: lines[i], replyLine: lines[i + 1],
      number: Number(fens[i].split(" ")[5]) + (m.color === "w" ? "." : "..."),
    };
  });
  const s = mine === "w" ? 1 : -1;
  return { plies, evals: evals.map((e) => e * s) };
}

export function summarize(plies, game, mine) {
  const me = mine === "w" ? game.white : game.black;
  const opp = mine === "w" ? game.black : game.white;
  const lines = [`Soupeř: ${opp.username}      Výsledek: ${RESULTS[me.result] || "prohra"}`];
  const my = plies.filter((p) => p.mine);
  if (!my.length) return lines;
  const counts = { "nepřesnost": 0, chyba: 0, "hrubá chyba": 0 };
  const phases = { "v zahájení": 0, "ve střední hře": 0, "v koncovce": 0 };
  for (const p of my) {
    const l = classify(p.loss);
    if (!l) continue;
    counts[l.name]++;
    const n = Number(p.fen.split(" ")[5]);
    phases[n <= 10 ? "v zahájení" : n <= 30 ? "ve střední hře" : "v koncovce"]++;
  }
  const best = my.filter((p) => p.uci === p.best).length;
  const avg = my.reduce((a, p) => a + p.loss, 0) / my.length / 100;
  lines.push(`Nejlepších tahů: ${best} z ${my.length}`);
  lines.push(`Nepřesností: ${counts["nepřesnost"]}   Chyb: ${counts.chyba}   Hrubých chyb: ${counts["hrubá chyba"]}`);
  lines.push(`Průměrná ztráta: ${avg.toFixed(1)} pěšce na tah`);
  const worst = my.reduce((a, p) => (p.loss > a.loss ? p : a), my[0]);
  if (classify(worst.loss)) lines.push(`Nejhorší okamžik: ${worst.number} ${worst.san}`);
  const top = Object.keys(phases).reduce((a, k) => (phases[k] > phases[a] ? k : a), "v zahájení");
  if (phases[top]) lines.push(`Nejvíc chyb děláš ${top}.`);
  return lines;
}

// Text pod šachovnicí: pole { k: druh řádku, t: text }.
export function commentFor(p) {
  const label = classify(p.loss);
  const head = `${p.number} ${p.san}`;
  if (p.mine) {
    if (label) {
      return [
        { k: "head", t: `Tvůj tah: ${head}  –  ${label.name} ${label.sign}` },
        { k: "red", t: `Červeně: ${describe(p.fen, p.uci)}.` },
        { k: "blue", t: `Modře: lepší bylo ${describe(p.fen, p.best)}.` },
        { k: "plain", t: `Proč: ${why(p.fen, p.uci, p.best, p.bestLine, p.replyLine)}` },
      ];
    }
    if (p.uci === p.best) return [
      { k: "head", t: `Tvůj tah: ${head}  –  nejlepší tah ✓` },
      { k: "plain", t: "Přesně tak by hrál i Stockfish." }];
    return [
      { k: "head", t: `Tvůj tah: ${head}  –  dobrý tah.` },
      { k: "plain", t: "Stockfish by zvolil trochu jiný, ale tvůj je v pořádku." }];
  }
  if (label) return [
    { k: "head", t: `Tah soupeře: ${head}  –  soupeř chyboval (${label.name}).` },
    { k: "blue", t: `Lepší pro něj bylo táhnout ${describe(p.fen, p.best)} (modře).` },
    { k: "plain", t: "Podívej se na další tah, jestli ses toho chytil." }];
  return [{ k: "head", t: `Tah soupeře: ${head}.` }];
}
