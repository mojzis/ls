// Checks the puzzle engine: node puzzle-maker/test.js
const assert = require('node:assert');
const P = require('./engine.js');

const names = 'Halt Will Horace Alyss Gilan Crowley Tug Abelard Bow Arrow Cloak Ranger Forest Morgarath Erak Svengal Evanlyn Cassandra Skandia Araluen Redmont Baron Arald Kicker Saxe Blaze Quiver';
const words = P.parseWords(names.split(' ').join('\n'));

assert.strictEqual(P.toGrid('Žluťoučký kůň'), 'ZLUTOUCKYKUN');
assert.deepStrictEqual(P.parseWords('Tug\ntug\n  \nA', {}).map((w) => w.word), ['TUG']);
assert.deepStrictEqual(P.parseWords('Kůň - zvíře\nLes: stromy', { clues: true }).map((w) => [w.word, w.clue]), [['KUN', 'zvíře'], ['LES', 'stromy']]);

// Word search: every word is where it says, and the leftover letters spell the message.
for (const level of ['easy', 'medium', 'hard']) {
  for (const seed of [1, 2, 3]) {
    const message = 'Meet me at the cabin tonight';
    const ws = P.wordSearch(words, { level, message, seed, budget: 400 });
    assert.ok(!ws.error, ws.error);
    const used = new Set();
    for (const p of ws.placed) {
      let s = '';
      for (let i = 0; i < p.word.length; i++) {
        s += ws.grid[p.r + p.dr * i][p.c + p.dc * i];
        used.add((p.r + p.dr * i) * ws.cols + p.c + p.dc * i);
      }
      assert.strictEqual(s, p.word);
    }
    assert.strictEqual(ws.placed.length, words.length);
    const left = ws.grid.flat().filter((_, i) => !used.has(i)).join('');
    assert.ok(left.startsWith(P.toGrid(message)), left);
    assert.strictEqual(left.length, P.toGrid(message).length + ws.extra);
  }
}

// Crossword: every run of two or more letters is one of the words, and the numbers match.
const clued = P.parseWords(names.split(' ').map((w) => w + ' - clue for ' + w).join('\n'), { clues: true });
for (const seed of [1, 2, 3]) {
  const cw = P.crossword(clued, { seed, budget: 400 });
  const entries = cw.across.concat(cw.down);
  assert.strictEqual(entries.length + cw.unplaced.length, clued.length);
  const runs = [];
  const at = (r, c) => (r >= 0 && c >= 0 && r < cw.rows && c < cw.cols ? cw.cells[r][c] : null);
  for (const down of [false, true]) {
    for (let r = 0; r < cw.rows; r++) {
      for (let c = 0; c < cw.cols; c++) {
        if (!at(r, c) || at(r - (down ? 1 : 0), c - (down ? 0 : 1))) continue;
        let s = '';
        for (let i = 0; at(r + (down ? i : 0), c + (down ? 0 : i)); i++) s += at(r + (down ? i : 0), c + (down ? 0 : i)).ch;
        if (s.length > 1) runs.push([r, c, down, s]);
      }
    }
  }
  assert.strictEqual(runs.length, entries.length);
  for (const [r, c, down, s] of runs) {
    const e = (down ? cw.down : cw.across).find((x) => x.r === r && x.c === c);
    assert.ok(e && e.word === s && cw.cells[r][c].num === e.num, s);
  }
  assert.ok(cw.density > 0.35, 'too sparse: ' + cw.density);
}
console.log('ok');
