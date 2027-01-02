# Puzzle maker

A kid types their own words and gets a printable word search or crossword, with the
solution on a second page. Czech and English (`?lang=cs`). Everything runs in the
browser; inputs are kept in `localStorage`.

- `engine.js`: builds the puzzles. No DOM, so it can move to its own repo or a
  server later. Browser script (`window.Puzzles`) and Node module.
  - `parseWords(text, {clues})`: one word per line, `word - clue` for crosswords.
    Grid letters are capitals without diacritics (`toGrid`).
  - `wordSearch(words, {level, message, size, seed})`: tries many layouts and keeps
    the one that packs the words tightest, preferring spots where words share
    letters. With a message, it looks for a grid whose leftover squares match the
    message length, so the leftover letters spell it row by row.
  - `crossword(words, {size, seed})`: free-form crossword. Tries layouts for about
    1.5 s and keeps the one with the most words placed, then the densest, then the
    most crossings. Words never touch side by side.
- `index.html`: the page.
- `test.js`: `node puzzle-maker/test.js` checks that every word is where the
  engine says, the leftover letters spell the message and every crossword run is a
  real entry.

Next stage (not built): Claude suggests more words and clues on the kid's theme
through a Worker that holds the API key and caps spending. The layout stays in code.
