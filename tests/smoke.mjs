/**
 * NeuroFit headless smoke test.
 *
 * Boots index.html in jsdom with a controllable clock, then fuzz-plays every
 * registered game at several levels: it drives the engine's rAF loop, clicks
 * random live elements and asserts that
 *   - no uncaught error / console.error is produced,
 *   - every session terminates (result payload delivered),
 *   - the store stays consistent.
 *
 * Run:  node tests/smoke.mjs        (needs jsdom available, e.g. NODE_PATH=/tmp/node_modules)
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { JSDOM, VirtualConsole } = require("jsdom");

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const html = readFileSync(path.join(root, "index.html"), "utf8");

const errors = [];
const vc = new VirtualConsole();
vc.on("jsdomError", (e) => {
  // canvas is not implemented in bare jsdom — ignore that one
  if (/not implemented/i.test(e.message)) return;
  errors.push("jsdomError: " + (e.stack || e.message));
});
vc.on("error", (...args) => errors.push("console.error: " + args.join(" ")));

const scriptSrcs = Array.from(html.matchAll(/<script src="([^"]+)"><\/script>/g)).map((m) => m[1]);
const strippedHtml = html.replace(/<script src="[^"]+"><\/script>/g, "");

const dom = new JSDOM(strippedHtml, {
  url: "http://localhost/",
  runScripts: "dangerously",
  pretendToBeVisual: false,
  virtualConsole: vc,
});

const { window } = dom;

/* ------------------------------------------------ controllable clock ---- */
let fakeNow = 0;
let rafQueue = [];
window.requestAnimationFrame = (cb) => {
  rafQueue.push(cb);
  return rafQueue.length;
};
window.cancelAnimationFrame = () => {};
Object.defineProperty(window.performance, "now", { value: () => fakeNow, configurable: true });

function tick(ms) {
  fakeNow += ms;
  const q = rafQueue;
  rafQueue = [];
  q.forEach((cb) => cb(fakeNow));
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* --------------------------------------------------------------- boot --- */
// Load the app's scripts in document order, then fire DOMContentLoaded.
for (const src of scriptSrcs) {
  const code = readFileSync(path.join(root, src), "utf8");
  try {
    window.eval(code);
  } catch (e) {
    throw new Error(`failed evaluating ${src}: ${e.stack || e.message}`);
  }
}
window.document.dispatchEvent(new window.Event("DOMContentLoaded", { bubbles: true }));
await sleep(80);

const NF = window.NF;
if (!NF) throw new Error("NF namespace missing — scripts did not load");

const games = NF.Games.all();
console.log(`• loaded ${games.length} games:`, games.map((g) => g.id).join(", "));
if (games.length < 11) throw new Error("expected at least 11 games");

/* --------------------------------------------------------- fuzz play --- */
const CLICKABLE = ".tile:not([disabled]), .opt:not([disabled]), .color-opt:not([disabled]), " +
  ".ttt-cell, .card-tile, .letter-tile, .nb-btn, .target, .numpad button, .btn";

function clickRandom(doc, rand) {
  const stage = doc.getElementById("stage");
  if (!stage) return;
  const nodes = Array.from(stage.querySelectorAll(CLICKABLE)).filter((n) => !n.disabled);
  if (!nodes.length) return;
  const node = nodes[Math.floor(rand() * nodes.length)];
  const Ev = window.MouseEvent;
  node.dispatchEvent(new Ev("pointerdown", { bubbles: true }));
  node.dispatchEvent(new Ev("click", { bubbles: true }));
}

let seed = 12345;
const rand = () => {
  seed = (seed * 1103515245 + 12345) & 0x7fffffff;
  return seed / 0x7fffffff;
};

const results = [];
let sessions = 0;

for (const game of games) {
  for (const level of [1, 12, 34, 72]) {
    let finished = null;
    NF.Engine.start(game, { level, onFinish: (p) => (finished = p) });
    sessions++;

    // Drive up to 15 virtual minutes; every game must finish well inside that.
    let steps = 0;
    while (!finished && steps < 9000) {
      tick(100);
      if (steps % 3 === 0) clickRandom(window.document, rand);
      steps++;
    }
    if (!finished) {
      throw new Error(`${game.id} @ level ${level}: session never finished (possible stuck round)`);
    }
    if (typeof finished.score !== "number" || Number.isNaN(finished.score)) {
      throw new Error(`${game.id} @ level ${level}: bad score ${finished.score}`);
    }
    results.push(`${game.id}@${level} ${finished.cleared ? "cleared" : "ended"} score=${finished.score} rounds=${finished.session.round}`);
    NF.Engine.stop(true);
  }
}

console.log("• fuzz sessions:", sessions);
results.slice(0, 8).forEach((r) => console.log("   -", r));

/* --------------------------------------------- progression coverage --- */
// Fuzz clicking mostly exercises failure paths, so drive a few guaranteed
// clears through the engine to cover win -> level-up -> achievements.
function playPerfect(game, level) {
  let payload = null;
  NF.Engine.start(game, { level, onFinish: (p) => (payload = p) });
  let guard = 0;
  while (!payload && guard++ < 4000) {
    tick(100);
    if (NF.Engine.running && !NF.Engine.paused && NF.Engine.session.round > 0 && !payload) {
      NF.Engine._roundWin({ points: 100, delay: 0 });
    }
  }
  if (!payload) throw new Error(`${game.id}: perfect run never finished`);
  return payload;
}

for (const id of ["recall", "logic", "math", "reflex", "tactics", "nback"]) {
  const game = NF.Games.get(id);
  const before = NF.Store.game(id).level;
  const p = playPerfect(game, before);
  if (!p.cleared) throw new Error(`${id}: forced win run did not clear`);
  if (p.stars !== 3) throw new Error(`${id}: expected 3 stars, got ${p.stars}`);
  const after = NF.Store.game(id).level;
  if (after !== before + 1) throw new Error(`${id}: level did not advance (${before} -> ${after})`);
  if (!(p.xp > 0)) throw new Error(`${id}: no xp awarded`);
  NF.Engine.stop(true);
}
console.log("• progression ok — levels advance, stars + xp awarded");

/* ----------------------------------------------------- engine hygiene -- */
const g0 = NF.Games.get("recall");
NF.Engine.start(g0, { level: 5, onFinish: () => {} });
tick(500);
NF.Engine.pause(false);
const clockAtPause = NF.Engine.clock;
tick(3000);
if (NF.Engine.clock !== clockAtPause) throw new Error("clock advanced while paused");
NF.Engine.resume();
tick(300);
if (!(NF.Engine.clock > clockAtPause)) throw new Error("clock frozen after resume");
NF.Engine.stop(true);
if (NF.Engine.tasks.length !== 0) throw new Error("scheduled tasks leaked after stop");
if (NF.Engine.running) throw new Error("engine still running after stop");
console.log("• pause/resume + scheduler cleanup ok");

/* ------------------------------------------------------ daily + save -- */
const dailyStep = NF.Daily.nextStep();
if (dailyStep) {
  const dg = NF.Games.get(dailyStep.id);
  let dp = null;
  NF.Engine.start(dg, { level: dailyStep.level, daily: true, seed: 42, onFinish: (p) => (dp = p) });
  let guard = 0;
  while (!dp && guard++ < 4000) {
    tick(100);
    if (NF.Engine.running && NF.Engine.session.round > 0) NF.Engine._roundWin({ points: 50, delay: 0 });
  }
  if (!dp || !dp.cleared) throw new Error("daily run failed to clear");
  if (!NF.Store.data.daily.steps.some((st) => st.done)) throw new Error("daily step not marked done");
  NF.Engine.stop(true);
  console.log("• daily challenge progress ok");
}

const exported = NF.Store.export();
NF.Store.reset();
if (NF.Store.data.totalScore !== 0) throw new Error("reset did not clear score");
NF.Store.import(exported);
if (NF.Store.data.totalScore === 0) throw new Error("import did not restore score");
console.log("• export / reset / import round-trip ok");

/* ------------------------------------------------------ store checks --- */
const d = NF.Store.data;
if (!(d.xp >= 0) || !(d.totalScore >= 0)) throw new Error("store totals corrupted");
Object.entries(d.games).forEach(([id, g]) => {
  if (!(g.level >= 1) || Number.isNaN(g.level)) throw new Error(`bad level for ${id}`);
  if (Number.isNaN(g.best)) throw new Error(`bad best for ${id}`);
});
const json = NF.Store.export();
JSON.parse(json);
console.log("• store ok — xp:", d.xp, "score:", d.totalScore, "games tracked:", Object.keys(d.games).length);

/* ---------------------------------------------------------- ui checks -- */
NF.App.showView("stats");
if (!window.document.getElementById("statsBody").children.length) throw new Error("stats view empty");
NF.App.showView("home");
if (!window.document.getElementById("gameGrid").children.length) throw new Error("dashboard empty");
NF.Daily.build();
if (NF.Store.data.daily.steps.length !== 3) throw new Error("daily challenge malformed");
console.log("• views + daily ok");

if (errors.length) {
  console.error("\n✗ runtime errors detected:\n" + errors.slice(0, 12).join("\n"));
  process.exit(1);
}
console.log("\n✓ smoke test passed");
process.exit(0);
