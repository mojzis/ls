# ls

Small static pages, one per folder, published by GitHub Pages from `main` (root).
See [README.md](README.md).

- No build step, no framework. Each page is self-contained: its own HTML, CSS and JS,
  relative paths only. Libraries and fonts from a CDN are fine.
- A new page gets a row in README.md and a link in the root `index.html`.
- Check pages in a browser at desktop and phone width before committing
  (Playwright works: open the file with a `file://` URL).
- When a page grows past one folder's worth of files or needs a build, move it to
  its own repo.
