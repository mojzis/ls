/* Puzzle engine: builds word searches and crosswords from a list of words.
   Pure code, no page or DOM, so it can move to its own repo or a Worker later.
   Works as a browser script (window.Puzzles) and as a Node module. */
(function (root) {
  'use strict';

  // Seeded random numbers, so one seed always gives the same puzzle.
  function rng(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffle(list, rand) {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // Grid letters: capitals, no diacritics, no spaces or punctuation.
  // "Žluťoučký kůň" -> "ZLUTOUCKYKUN".
  function toGrid(text) {
    return String(text)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase()
      .replace(/[^A-Z]/g, '');
  }

  // Turns raw input into unique words: [{word, display, clue}].
  // Lines may hold "word - clue", "word: clue" or "word = clue".
  function parseWords(text, opts = {}) {
    const seen = new Set();
    const out = [];
    const split = opts.clues ? /\s*(?:\s[-–—=]\s|[:=]|\t)\s*/ : null;
    const lines = opts.clues ? String(text).split(/\n/) : String(text).split(/[\n,;]+/);
    for (const line of lines) {
      let display = line.trim();
      let clue = '';
      if (!display) continue;
      if (split) {
        const m = display.split(split);
        display = m[0].trim();
        clue = m.slice(1).join(' ').trim();
      }
      const word = toGrid(display);
      if (word.length < 2 || seen.has(word)) continue;
      seen.add(word);
      out.push({ word, display, clue });
    }
    return out;
  }

  // ---------------------------------------------------------------- word search

  const DIRS = {
    easy: [[0, 1], [1, 0]],
    medium: [[0, 1], [1, 0], [1, 1], [-1, 1]],
    hard: [[0, 1], [1, 0], [1, 1], [-1, 1], [0, -1], [-1, 0], [-1, -1], [1, -1]],
  };

  // One try: place every word, preferring spots where it shares letters
  // with words already in the grid. Returns null when a word does not fit.
  function placeAll(words, rows, cols, dirs, rand) {
    const grid = new Array(rows * cols).fill('');
    const placed = [];
    for (const w of words) {
      const s = w.word;
      let best = [];
      let bestOverlap = -1;
      const any = [];
      for (const [dr, dc] of dirs) {
        const r0min = dr < 0 ? s.length - 1 : 0;
        const r0max = dr > 0 ? rows - s.length : rows - 1;
        const c0min = dc < 0 ? s.length - 1 : 0;
        const c0max = dc > 0 ? cols - s.length : cols - 1;
        for (let r = r0min; r <= r0max; r++) {
          for (let c = c0min; c <= c0max; c++) {
            let overlap = 0;
            let ok = true;
            for (let i = 0; i < s.length; i++) {
              const g = grid[(r + dr * i) * cols + c + dc * i];
              if (g === '') continue;
              if (g !== s[i]) { ok = false; break; }
              overlap++;
            }
            // A word lying entirely on top of another one would be invisible.
            if (!ok || overlap === s.length) continue;
            const spot = [r, c, dr, dc];
            any.push(spot);
            if (overlap > bestOverlap) { bestOverlap = overlap; best = [spot]; }
            else if (overlap === bestOverlap) best.push(spot);
          }
        }
      }
      if (!any.length) return null;
      // Mostly take the most overlapping spot, sometimes any spot, so tries differ.
      const pool = bestOverlap > 0 && rand() < 0.8 ? best : any;
      const [r, c, dr, dc] = pool[Math.floor(rand() * pool.length)];
      for (let i = 0; i < s.length; i++) grid[(r + dr * i) * cols + c + dc * i] = s[i];
      placed.push({ word: s, display: w.display, r, c, dr, dc });
    }
    return { grid, placed };
  }

  function now() {
    return typeof performance !== 'undefined' ? performance.now() : Date.now();
  }

  // Shapes to try, smallest first. Each side is at least the longest word.
  function shapes(minCells, longest, fixed) {
    if (fixed) return [[fixed, fixed]];
    const list = [];
    for (let r = Math.max(4, Math.min(longest, 6)); r <= 24; r++) {
      for (let c = r; c <= r + 3 && c <= 24; c++) {
        if (Math.max(r, c) < longest || r * c < minCells) continue;
        list.push([r, c]);
      }
    }
    return list.sort((a, b) => a[0] * a[1] - b[0] * b[1] || (a[1] - a[0]) - (b[1] - b[0]));
  }

  /* Builds a word search.
     opts.level: 'easy' (right and down), 'medium' (+ diagonals), 'hard' (+ backwards).
     opts.message: secret message spelled by the leftover letters, read row by row.
     opts.size: fixed square size; otherwise the smallest grid that works.
     Returns {rows, cols, grid, placed, message, extra, unplaced, seed}. */
  function wordSearch(words, opts = {}) {
    const seed = opts.seed ?? Math.floor(Math.random() * 2 ** 31);
    const rand = rng(seed);
    const dirs = DIRS[opts.level] || DIRS.medium;
    const message = toGrid(opts.message || '');
    const budget = opts.budget ?? 1500;
    const list = words.filter((w) => w.word.length >= 2);
    if (!list.length) return { error: 'no-words' };
    const letters = list.reduce((n, w) => n + w.word.length, 0);
    const longest = Math.max(...list.map((w) => w.word.length));
    if (opts.size && longest > opts.size) return { error: 'too-long', word: list.find((w) => w.word.length > opts.size).display };

    const start = now();
    let best = null;
    let bestKey = Infinity;
    let afterFirst = 0;
    const tries = opts.size ? 4000 : 160;
    for (const [rows, cols] of shapes(Math.ceil(letters * 0.55) + message.length, longest, opts.size)) {
      let found = false;
      for (let t = 0; t < tries; t++) {
        // Long words first, with a little shuffling so tries differ.
        const order = shuffle(list, rand).sort((a, b) => b.word.length - a.word.length + (rand() - 0.5) * 3);
        const res = placeAll(order, rows, cols, dirs, rand);
        if (!res) continue;
        const empty = res.grid.filter((g) => g === '').length;
        if (empty < message.length) continue;
        found = true;
        // With a message: leftover cells should match it exactly.
        // Without one: as few empty cells as possible, i.e. the densest grid.
        const key = (empty - message.length) * 1000 + rows * cols;
        if (key < bestKey) { bestKey = key; best = { rows, cols, ...res }; }
        if (message.length && empty === message.length) break;
        if (now() - start > budget) break;
      }
      if (best && (!message.length || bestKey < 1000)) break;
      if (found && ++afterFirst > 6) break;
      if (now() - start > budget * 2) break;
    }
    if (!best) return { error: 'no-fit', seed };

    // Fill leftover cells: the message first, then random letters from the words.
    const pool = list.map((w) => w.word).join('');
    const grid = best.grid.slice();
    let m = 0;
    let extra = 0;
    for (let i = 0; i < grid.length; i++) {
      if (grid[i] !== '') continue;
      if (m < message.length) grid[i] = message[m++];
      else { grid[i] = pool[Math.floor(rand() * pool.length)]; extra++; }
    }
    const rows2 = [];
    for (let r = 0; r < best.rows; r++) rows2.push(grid.slice(r * best.cols, (r + 1) * best.cols));
    return {
      rows: best.rows, cols: best.cols, grid: rows2, placed: best.placed,
      message, extra, unplaced: [], seed,
    };
  }

  // ---------------------------------------------------------------- crossword

  /* One try at a free-form crossword. Words cross only where letters match,
     and never touch side by side. */
  function buildCross(order, maxR, maxC, rand) {
    const cells = new Map(); // "r,c" -> {ch, a: across word here, d: down word here}
    const placed = [];
    let minR = 0, maxRr = 0, minC = 0, maxCc = 0;
    const get = (r, c) => cells.get(r + ',' + c);

    function check(s, r, c, down) {
      const dr = down ? 1 : 0, dc = down ? 0 : 1;
      if (get(r - dr, c - dc) || get(r + dr * s.length, c + dc * s.length)) return -1;
      let crossings = 0;
      for (let i = 0; i < s.length; i++) {
        const rr = r + dr * i, cc = c + dc * i;
        const cell = get(rr, cc);
        if (cell) {
          if (cell.ch !== s[i] || (down ? cell.d : cell.a)) return -1;
          crossings++;
        } else if (get(rr + dc, cc + dr) || get(rr - dc, cc - dr)) {
          return -1; // would sit right next to another word
        }
      }
      const r1 = Math.min(minR, r), r2 = Math.max(maxRr, r + dr * (s.length - 1));
      const c1 = Math.min(minC, c), c2 = Math.max(maxCc, c + dc * (s.length - 1));
      if (r2 - r1 + 1 > maxR || c2 - c1 + 1 > maxC) return -1;
      return crossings;
    }

    function put(w, r, c, down) {
      const s = w.word, dr = down ? 1 : 0, dc = down ? 0 : 1;
      for (let i = 0; i < s.length; i++) {
        const rr = r + dr * i, cc = c + dc * i, k = rr + ',' + cc;
        const cell = cells.get(k) || { ch: s[i] };
        cell[down ? 'd' : 'a'] = true;
        cells.set(k, cell);
      }
      minR = Math.min(minR, r); maxRr = Math.max(maxRr, r + dr * (s.length - 1));
      minC = Math.min(minC, c); maxCc = Math.max(maxCc, c + dc * (s.length - 1));
      placed.push({ ...w, r, c, down });
    }

    let todo = order.slice();
    put(todo.shift(), 0, 0, rand() < 0.5 ? false : order[0].word.length > maxR);
    // Keep passing over the words that did not fit yet, while progress is made.
    for (let progress = true; progress && todo.length;) {
      progress = false;
      const left = [];
      for (const w of todo) {
        const s = w.word;
        const spots = [];
        for (const [k, cell] of cells) {
          const [r, c] = k.split(',').map(Number);
          for (let i = 0; i < s.length; i++) {
            if (s[i] !== cell.ch) continue;
            for (const down of [false, true]) {
              if (down ? cell.d : cell.a) continue;
              const r0 = down ? r - i : r, c0 = down ? c : c - i;
              const x = check(s, r0, c0, down);
              if (x < 1) continue;
              const r1 = Math.min(minR, r0), r2 = Math.max(maxRr, down ? r0 + s.length - 1 : r0);
              const c1 = Math.min(minC, c0), c2 = Math.max(maxCc, down ? c0 : c0 + s.length - 1);
              const area = (r2 - r1 + 1) * (c2 - c1 + 1);
              // More crossings and a smaller box are better; a bit of luck breaks ties.
              spots.push([x * 30 - area * 0.5 + rand() * 12, r0, c0, down]);
            }
          }
        }
        if (!spots.length) { left.push(w); continue; }
        spots.sort((a, b) => b[0] - a[0]);
        const [, r0, c0, down] = spots[0];
        put(w, r0, c0, down);
        progress = true;
      }
      todo = left;
    }
    let crossings = 0;
    for (const cell of cells.values()) if (cell.a && cell.d) crossings++;
    const area = (maxRr - minR + 1) * (maxCc - minC + 1);
    return { cells, placed, unplaced: todo, crossings, minR, minC, rows: maxRr - minR + 1, cols: maxCc - minC + 1, density: cells.size / area };
  }

  /* Builds a crossword from [{word, display, clue}].
     opts.size: largest side of the grid (default 17).
     Returns {rows, cols, cells, across, down, unplaced, seed}. */
  function crossword(words, opts = {}) {
    const seed = opts.seed ?? Math.floor(Math.random() * 2 ** 31);
    const rand = rng(seed);
    const max = opts.size || 17;
    const budget = opts.budget ?? 1500;
    const list = words.filter((w) => w.word.length >= 2 && w.word.length <= max);
    const tooLong = words.filter((w) => w.word.length > max);
    if (!list.length) return { error: 'no-words' };

    const start = now();
    let best = null, bestScore = -Infinity;
    for (let t = 0; t < 5000 && now() - start < budget; t++) {
      const order = shuffle(list, rand).sort((a, b) => b.word.length - a.word.length + (rand() - 0.5) * 6);
      const res = buildCross(order, max, max, rand);
      // Most words first, then the densest grid, then the most crossings.
      const score = res.placed.length * 1000 + res.density * 300 + res.crossings;
      if (score > bestScore) { bestScore = score; best = res; }
    }

    // Number the squares where a word starts, row by row.
    const { rows, cols } = best;
    const grid = [];
    for (let r = 0; r < rows; r++) {
      const row = [];
      for (let c = 0; c < cols; c++) {
        const cell = best.cells.get((r + best.minR) + ',' + (c + best.minC));
        row.push(cell ? { ch: cell.ch, num: 0 } : null);
      }
      grid.push(row);
    }
    const starts = new Map();
    for (const p of best.placed) starts.set((p.r - best.minR) + ',' + (p.c - best.minC) + ',' + (p.down ? 'd' : 'a'), p);
    const across = [], down = [];
    let n = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const a = starts.get(r + ',' + c + ',a'), d = starts.get(r + ',' + c + ',d');
        if (!a && !d) continue;
        grid[r][c].num = ++n;
        const entry = (p) => ({ num: n, word: p.word, display: p.display, clue: p.clue, r, c, len: p.word.length });
        if (a) across.push(entry(a));
        if (d) down.push(entry(d));
      }
    }
    return {
      rows, cols, cells: grid, across, down,
      unplaced: best.unplaced.concat(tooLong).map((w) => w.display),
      crossings: best.crossings, density: best.density, seed,
    };
  }

  const api = { toGrid, parseWords, wordSearch, crossword, rng };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Puzzles = api;
})(this);
