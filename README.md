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

## How the page is laid out

The tools are a table — serial number, name, what it does, downloads, and a
download link — and clicking a row opens a dialog with the full write-up and
the same download link. There is one `<dialog>` on the page however many tools
the table holds; each tool's detail lives in a `<template>` that is cloned into
it when its row is clicked.

Without JavaScript the table still works: the row's name is a plain link to the
source, and the download link in the row is a plain link to the newest build.

## Adding a tool

Two pieces, and no code to change.

**1. A row in the table.** Copy the existing `<tr class="tool">`, give the next
serial number, and set three attributes:

```html
<tr class="tool" tabindex="0" data-repo="owner/repo" data-asset="thing.exe"
    data-name="Thing" data-detail="d-thing">
```

- `data-repo` — where the releases are read from.
- `data-asset` — the file whose downloads are counted, so the checksum file
  sitting beside it is not counted as another copy of the tool.
- `data-name` — the title and breadcrumb in the dialog.
- `data-detail` — the `id` of the template below.

Keep the `<b class="dl">` in the downloads cell: the count is written into it.

**2. A template with the detail.** Copy `<template id="d-lookingglass">`, rename
the `id` to match `data-detail`, and write the long description inside it. A
`<p class="one-line">`, a `<div class="chips">` of `<span class="chip">`s, then
whatever paragraphs and lists the tool deserves.

The dialog's download, source and releases links are built from `data-repo` and
`data-asset`, so they need no editing. In the row itself, point the **Download**
link at
`https://github.com/<owner>/<repo>/releases/latest/download/<file>` — that
always resolves to the newest release, so the page needs no edit when you tag a
new version. It 404s until that repository publishes its first release.

## Where the numbers come from

When the page opens it asks GitHub's own releases API for each tool, and fills
in the version, the file size and the number of downloads — in the table row
and, when a row is opened, in the dialog. One request per tool, no key, no
third party.

GitHub's unauthenticated API allows 60 requests an hour per visitor, which one
page load will not trouble. If the call fails anyway, the em-dashes written
into the HTML stay as they are and the page is no worse than static — so it
never shows a wrong number, and never waits on a request to render.

Counts are GitHub's own: downloads of the release file, mirrors and bots
included. They say nothing about how many people run the thing, and the page
says so.

## Where the checksum comes from

Each release workflow computes the SHA-256 of the exe and writes it into the
release notes (and into a `.sha256` file beside the exe). The page reads it out
of the notes in the same releases call it already makes — one regex for a
64-character hex word — and shows it in the dialog next to the `Get-FileHash`
command, so "check the file" has something to check against without leaving the
page.

If that call fails, the dialog links to the release page instead, where the
hash is published either way. A tool whose release notes do not contain a hash
simply shows that link.

## What is deliberately not here

No analytics, no trackers, no cookies, no fonts or scripts from anyone else's
server. The page is plain HTML, one block of CSS and a short block of
JavaScript, so a reader can see all of it with *View source* — which is the
whole argument the page makes about the tools themselves.
