# mughal.github.io

The Utilities page: free Windows tools built with AI coding assistants, each
linking to its own source and to the binary GitHub Actions built from it.

`index.html` is the whole site — no build step, no generator, no dependencies,
and nothing loaded from anyone else's server. Edit it and push; GitHub Pages
serves it as it is.

## Publishing

In **Settings → Pages**, *Source* is **Deploy from a branch**, branch `master`,
folder `/ (root)`. The site appears at <https://mughal.github.io> within a
minute or two of each push.

## Adding a tool

Copy the `<section class="tool">` block and change the name, the descriptions
and the links. Two attributes on that element do the rest:

```html
<section class="tool" data-repo="owner/repo" data-asset="thing.exe">
```

- `data-repo` — where the releases are read from.
- `data-asset` — the file whose downloads are counted, so the checksum file
  sitting beside it is not counted as another copy of the tool.

Keep the `<p class="facts">` line with its `.v`, `.sz` and `.dl` spans: the
version, size and download count are written into those.

Links to use:

- **Download** — `https://github.com/<owner>/<repo>/releases/latest/download/<file>`
  always points at the newest release, so the page needs no edit when you tag a
  new version. It 404s until that repository publishes its first release.
- **Source** — the repository.
- **All releases** — `…/releases`, for older versions and their checksums.

## Where the numbers come from

When the page opens it asks GitHub's own releases API for each tool, and fills
in the version, the file size and the number of downloads. One request per
tool, no key, no third party.

GitHub's unauthenticated API allows 60 requests an hour per visitor, which one
page load will not trouble. If the call fails anyway, the em-dashes written
into the HTML stay as they are and the page is no worse than static — so it
never shows a wrong number, and never waits on a request to render.

Counts are GitHub's own: downloads of the release file, mirrors and bots
included. They say nothing about how many people run the thing, and the page
says so.

## What is deliberately not here

No analytics, no trackers, no cookies, no fonts or scripts from anyone else's
server. The page is plain HTML, one block of CSS and about thirty lines of
JavaScript, so a reader can see all of it with *View source* — which is the
whole argument the page makes about the tools themselves.
