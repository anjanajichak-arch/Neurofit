# 🧠 NeuroFit — Adaptive Brain Training

**Save your brain capacity.** NeuroFit is a zero-dependency web app that runs fully offline (no network calls, no trackers) with
**11 cognitive training games**, endless adaptive levels, a daily challenge, badges and a
real progression system. No build step, no framework, no tracking — just open `index.html`.

---

## ✨ What's inside

| Mode | Category | Trains | How it escalates |
|---|---|---|---|
| 🧩 **Spatial Recall** | Memory | Visuospatial working memory | 3×3 → 7×7 grids, ordered recall (L10), grid **rotates/mirrors** before your turn (L22), amber **decoys** (L34) |
| 🎼 **Sequence Echo** | Memory | Auditory-motor sequencing | 4 → 9 tonal pads, faster playback, **reverse** echo (L15), **audio-only** pads (L40) |
| 🃏 **Memory Match** | Memory | Associative recall | 3 → 15 pairs, shrinking preview, cards **swap seats** (L22), **triple** sets (L30+), fog of matched cards (L50) |
| 🔺 **Pattern Logic** | Reasoning | Inductive reasoning | **15 rule families** unlock progressively (arithmetic → primes → digit-sums → modular → letter ladders → hybrids), gap moves anywhere (L18), up to 6 options |
| 🧮 **Mental Math** | Numeracy | Calculation fluency | + − → × ÷ → order of operations → % → squares/roots → missing operands → negatives → modulo → chains |
| 🧠 **Dual N-Back** | Working Memory | Fluid intelligence / updating | 1-back → 5-back, position-only → **dual position + letter** streams (L7), rising accuracy threshold |
| 🎨 **Stroop Rush** | Focus | Inhibition & task switching | 3 → 8 colours, **rule flips** between INK and WORD (L12), **MISMATCH** rule (L24), rule hides itself (L34) |
| ⚡ **Reflex Grid** | Speed | Reaction time / go-no-go | More & smaller targets, shorter lifetimes, **shape rules** (L18), simultaneous **pairs** (L30), gold bonuses |
| 🔢 **Schulte Scan** | Speed | Peripheral vision & visual search | 3×3 → 7×7, descending (L14), alternating ends (L20), two-colour **Gorbov** tables (L28), alphanumeric (L38), live **reshuffles** (L44) |
| 🔤 **Word Forge** | Verbal | Verbal fluency | 4 → 9 letter anagrams, clue support fades away at L45 |
| ♟️ **Tac-Tactics** | Reasoning | Adversarial planning | Rookie → perfect 3×3 **minimax**, then **4×4 four-in-a-row** with alpha-beta search up to depth 6 |

Every game runs to **level 200** with a smooth difficulty curve — over 2,000 distinct level
configurations in total.

### Systems

- **Session engine** — rounds, lives, combo multiplier, speed-weighted scoring, 3-star ratings.
- **Player progression** — XP, 10 ranks (Novice → Singularity), per-game levels, game unlocks.
- **Daily Challenge** — a deterministic, date-seeded 3-game gauntlet with a streak counter and bonus XP.
- **22 badges** with unlock toasts.
- **Stats dashboard** — accuracy, best reaction, time trained, 7-day XP chart, per-game table.
- **Settings** — 8 accent themes, high contrast, reduce motion, volume, haptics, **assist mode**
  (+1 life / +25 % time), key hints, and export / import / reset of your save.
- **Accessibility & feel** — full keyboard control, `prefers-reduced-motion` support, focus rings,
  responsive down to small phones, tab-away auto-pause.

### Keyboard

| Key | Action |
|---|---|
| `Q` | Quick Train (random unlocked game) |
| `D` | Daily Challenge |
| `S` | Stats & badges |
| `Space` | Pause / resume |
| `Esc` | Quit game / close dialog |
| `1`–`9` | Pick an answer / pad |
| `A` / `L` | N-Back position / letter match |
| `Enter`, `Backspace` | Submit / delete (Math, Word Forge) |

---

## 🚀 Run it

```bash
# simplest — just open the file
open index.html

# or serve it (recommended, mirrors GitHub Pages)
python3 -m http.server 8080
# → http://localhost:8080
```

Progress is stored in `localStorage` under `neurofit.profile.v2`; saves from the original
single-file version are imported automatically on first run.

---

## 🧪 Tests

A headless smoke test boots the real `index.html` in jsdom with a controllable clock and
**fuzz-plays every game at levels 1/12/34/72**, then drives guaranteed clears to cover the
win → level-up → badge path, plus pause/resume, scheduler cleanup, daily progress and
save round-tripping.

```bash
npm install      # jsdom only, dev dependency
npm test
```

Expected output:

```
• loaded 11 games: recall, echo, match, logic, math, nback, stroop, reflex, schulte, word, tactics
• fuzz sessions: 44
• progression ok — levels advance, stars + xp awarded
• pause/resume + scheduler cleanup ok
• daily challenge progress ok
• export / reset / import round-trip ok
✓ smoke test passed
```

---

## 🏗️ Architecture

```
index.html                 # shell markup only
assets/css/
  base.css                 # tokens, resets, background, animations
  layout.css               # header, dashboard, HUD, modals, toasts
  games.css                # board primitives + per-game visuals
assets/js/core/
  util.js                  # DOM helpers, seeded RNG (mulberry32), formatting
  store.js                 # versioned save, migrations, XP/rank maths
  audio.js                 # WebAudio synth + haptics
  fx.js                    # toasts, particles/confetti, shake, score popups
  games.js                 # game registry + difficulty helpers
  achievements.js          # declarative badge rules
  progress.js              # session → XP, stars, levels, history
  daily.js                 # date-seeded daily challenge
  engine.js                # ⭐ pause-aware clock, scheduler, rounds, scoring
assets/js/games/*.js       # one self-contained module per game
assets/js/app.js           # views, dashboard, modals, settings, stats
tests/smoke.mjs            # jsdom fuzz + progression test
```

### Why the engine matters

The previous build ran several `setInterval` timers at once (a global 30 s countdown *and*
per-game timers), rebuilt DOM with `innerHTML.replace()`, and let the tic-tac-toe minimax mutate
the DOM inside its search. Timers leaked across screens, the progress bar fought itself and
input could double-fire.

Everything now hangs off **one `requestAnimationFrame` clock** inside `engine.js`:

- `ctx.after(ms, fn)` / `ctx.every(ms, fn)` are **pause-aware** replacements for `setTimeout`/`setInterval`
  and are flushed automatically on round end, quit or teardown — no leaks, no ghost callbacks.
- The timer bar is animated with `transform: scaleX()` (compositor-only, 60 fps).
- Tab-away, window blur and the pause button all freeze the same clock, so reaction times and
  countdowns stay honest.
- Games are pure modules: implement `round(ctx)`, call `ctx.win()` / `ctx.lose()`; the engine owns
  scoring, lives, combos, results and persistence.

### Adding a game

```js
NF.Games.register({
  id: "myGame", name: "My Game", icon: "🎯", category: "Focus",
  desc: "One-line pitch.", base: 100, unlockLevel: 1,
  rounds: (level) => 5,
  round(ctx) {
    ctx.prompt("Do the thing");
    ctx.setTimer(10);
    ctx.stage.appendChild(/* your UI */);
    // ctx.win({ quality: 1.2 })  |  ctx.lose("why")
  },
});
```

Add the file to `index.html` and it appears on the dashboard, in Quick Train, in the Daily
Challenge rotation and in the stats table automatically.

---

MIT-spirited, hack on it freely. 🧠
