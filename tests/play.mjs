/**
 * NeuroFit playthrough test.
 *
 * Where smoke.mjs fuzzes (failure paths), this file plays *correctly*: it
 * reads the live DOM the way a human would and produces winning input for
 * Spatial Recall, Memory Match, Schulte Scan and Mental Math. It proves the
 * happy path — round → round → level cleared → progression — really works.
 *
 * Run: node tests/play.mjs
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { JSDOM, VirtualConsole } = require("jsdom");

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const html = readFileSync(path.join(root, "index.html"), "utf8");
const srcs = Array.from(html.matchAll(/<script src="([^"]+)"><\/script>/g)).map((m) => m[1]);

const errors = [];
const vc = new VirtualConsole();
vc.on("jsdomError", (e) => { if (!/not implemented/i.test(e.message)) errors.push(e.message); });
vc.on("error", (...a) => errors.push(a.join(" ")));

const dom = new JSDOM(html.replace(/<script src="[^"]+"><\/script>/g, ""), {
  url: "http://localhost/", runScripts: "dangerously", virtualConsole: vc,
});
const { window } = dom;
const D = window.document;

let fakeNow = 0;
let raf = [];
window.requestAnimationFrame = (cb) => raf.push(cb);
window.cancelAnimationFrame = () => {};
Object.defineProperty(window.performance, "now", { value: () => fakeNow, configurable: true });
const tick = (ms) => { fakeNow += ms; const q = raf; raf = []; q.forEach((f) => f(fakeNow)); };

for (const s of srcs) window.eval(readFileSync(path.join(root, s), "utf8"));
D.dispatchEvent(new window.Event("DOMContentLoaded"));
await new Promise((r) => setTimeout(r, 60));

const NF = window.NF;
const click = (node) => {
  node.dispatchEvent(new window.MouseEvent("pointerdown", { bubbles: true }));
  node.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
};

/* --------------------------------------------------------------- helpers */
function startGame(id, level) {
  let payload = null;
  NF.Engine.start(NF.Games.get(id), { level, onFinish: (p) => (payload = p) });
  return () => payload;
}

function report(name, payload) {
  if (!payload) throw new Error(`${name}: never finished`);
  if (!payload.cleared) throw new Error(`${name}: a perfect player failed to clear (${payload.reason})`);
  console.log(`   ✓ ${name} cleared — score ${payload.score}, ${payload.stars}★, +${payload.xp} XP`);
  NF.Engine.stop(true);
}

/* -------------------------------------------------------- Spatial Recall */
function playRecall(level) {
  const done = startGame("recall", level);
  const tilesOf = () => Array.from(D.querySelectorAll("#stage .tile"));
  let seq = [];
  let answered = false;
  let board = null;
  for (let i = 0; i < 4000 && !done(); i++) {
    tick(25);
    const tiles = tilesOf();
    const b = D.querySelector("#stage .board");
    if (b !== board) { board = b; seq = []; answered = false; } // new round
    if (!tiles.length) { seq = []; answered = false; continue; }
    // memorise: record every tile while it is lit
    tiles.forEach((t, idx) => {
      if (t.classList.contains("lit") && seq[seq.length - 1] !== idx) seq.push(idx);
    });
    // answer: tiles become enabled
    if (!answered && seq.length && tiles.every((t) => !t.disabled)) {
      answered = true;
      seq.forEach((idx) => click(tiles[idx]));
      seq = [];
    }
  }
  return done();
}

/* ----------------------------------------------------------- Memory Match */
function playMatch(level) {
  const done = startGame("match", level);
  for (let i = 0; i < 8000 && !done(); i++) {
    tick(25);
    const cards = Array.from(D.querySelectorAll("#stage .card-tile"));
    if (!cards.length) continue;
    // wait out the preview and any in-flight flip animation
    if (cards.some((c) => c.classList.contains("flipped") && !c.classList.contains("matched"))) continue;
    const unmatched = cards.filter((c) => !c.classList.contains("matched"));
    if (!unmatched.length) continue;
    const sym = unmatched[0].dataset.sym;
    unmatched.filter((c) => c.dataset.sym === sym).forEach(click);
  }
  return done();
}

/* ----------------------------------------------------------- Schulte Scan */
function playSchulte(level) {
  const done = startGame("schulte", level);
  for (let i = 0; i < 6000 && !done(); i++) {
    tick(25);
    const target = D.querySelector(".schulte-target b");
    const tiles = Array.from(D.querySelectorAll("#stage .tile"));
    if (!target || !tiles.length) continue;
    const want = target.textContent.trim();
    const wantColor = target.getAttribute("style") || "";
    const hit = tiles.find((t) => {
      if (t.classList.contains("dead") || t.textContent.trim() !== want) return false;
      const isRed = (t.style.color || "").includes("255") || (t.style.color || "").includes("#ff");
      const wantRed = wantColor.includes("#ff") || wantColor.includes("255");
      const isAccent = (t.style.color || "").includes("accent");
      const wantAccent = wantColor.includes("accent");
      return isRed === wantRed && isAccent === wantAccent;
    });
    if (hit) click(hit);
  }
  return done();
}

/* ------------------------------------------------------------ Mental Math */
function solve(text) {
  const t = text.replace(/\s+/g, " ").replace("= ?", "").trim();
  let m;
  if ((m = t.match(/^(-?\d+)% of (\d+)$/))) return Math.round((+m[1] / 100) * +m[2]);
  if ((m = t.match(/^(\d+)²$/))) return +m[1] * +m[1];
  if ((m = t.match(/^√(\d+)$/))) return Math.sqrt(+m[1]);
  if ((m = t.match(/^(\d+) mod (\d+)$/))) return +m[1] % +m[2];
  if ((m = t.match(/^(\d+) × \? = (\d+)$/))) return +m[2] / +m[1];
  if ((m = t.match(/^\? \+ (\d+) = (\d+)$/))) return +m[2] - +m[1];
  const expr = t.replace(/−/g, "-").replace(/×/g, "*").replace(/÷/g, "/");
  if (!/^[-\d+*/ ().]+$/.test(expr)) throw new Error("cannot parse problem: " + text);
  // eslint-disable-next-line no-new-func
  return Function(`"use strict";return (${expr})`)();
}

function playMath(level) {
  const done = startGame("math", level);
  let lastText = "";
  for (let i = 0; i < 6000 && !done(); i++) {
    tick(25);
    const disp = D.querySelector("#stage .big-display");
    if (!disp) { lastText = ""; continue; }
    const text = disp.textContent;
    if (text === lastText) continue;
    lastText = text;
    const answer = solve(text);
    const pad = Array.from(D.querySelectorAll(".numpad button"));
    const digitBtn = (ch) => pad.find((b) => b.textContent.trim() === ch);
    if (answer < 0) click(digitBtn("±"));
    String(Math.abs(answer)).split("").forEach((ch) => click(digitBtn(ch)));
    const submit = Array.from(D.querySelectorAll("#stage .btn")).find((b) => /Submit/.test(b.textContent));
    click(submit);
  }
  return done();
}

/* -------------------------------------------------------------- run them */
console.log("• playing with a perfect solver");
report("Spatial Recall L5 (unordered)", playRecall(5));
report("Spatial Recall L14 (ordered)", playRecall(14));
report("Memory Match L4", playMatch(4));
report("Memory Match L24 (swapping)", playMatch(24));
report("Schulte Scan L3", playSchulte(3));
report("Schulte Scan L16 (descending)", playSchulte(16));
report("Mental Math L1", playMath(1));
report("Mental Math L30 (precedence)", playMath(30));
report("Mental Math L70 (negatives)", playMath(70));

const recall = NF.Store.game("recall");
if (recall.clears < 2) throw new Error("clears not recorded");
if (recall.level < 6) throw new Error("recall level did not advance from clears");
console.log("• progression recorded — recall level", recall.level, "clears", recall.clears);

if (errors.length) {
  console.error("\n✗ runtime errors:\n" + errors.slice(0, 10).join("\n"));
  process.exit(1);
}
console.log("\n✓ playthrough test passed");
process.exit(0);
