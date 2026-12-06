# mughal.github.io

The Utilities page: one entry per tool, each linking to its source and to the
binary GitHub Actions built from it.

`index.html` is the whole site — no build step, no generator, no dependencies.
Edit it and push; GitHub Pages serves it as it is.

## Publishing

In this repository's **Settings → Pages**, set *Source* to **Deploy from a
branch**, branch `master` (or `main`), folder `/ (root)`. The site then appears
at <https://mughal.github.io> within a minute or two of each push.

## Adding a tool

Copy the `<section class="tool">` block in `index.html` and change the name,
the description and the three links:

- **Download** — `https://github.com/<user>/<repo>/releases/latest/download/<file>.exe`
  always points at the newest release, so the page never needs updating when
  you tag a new one.
- **Source** — the repository.
- **All releases** — `…/releases`, for older versions and their checksums.

The download link 404s until that repository has published its first release.

## What is deliberately not here

No analytics, no fonts or scripts from anyone else's server, no cookies. The
page is plain HTML and one block of CSS, so a reader can see all of it with
*View source*.
