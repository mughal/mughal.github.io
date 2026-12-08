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

Three things, and deliberately nothing else: an opening paragraph, with the
running totals in a column down the right; the table of tools; a one-line
footer.

Each row of the table carries the serial number, the name, what the tool does,
and everything needed to get it and check it — the download link, the SHA-256
of that build, and the `Get-FileHash` line to run against the file. Clicking a
row opens a dialog with the full write-up and the same links and hash.

There is one `<dialog>` however many tools the table holds; each tool's detail
lives in a `<template>` cloned into it when its row is clicked. Anything long —
how it works, what it will not touch, the SmartScreen warning — belongs in the
template, not on the page.

Without JavaScript the table still works: the row's name is a plain link to the
source, the download link points at the newest build, and the hash reads
"published with the release".

## Adding a tool

Two pieces, and no code to change.

**1. A row in the table.** Copy the existing `<tr class="tool">`, give it the
next serial number, and set four attributes:

```html
<tr class="tool" tabindex="0" data-repo="owner/repo" data-asset="thing.exe"
    data-name="Thing" data-detail="d-thing">
```

- `data-repo` — where the releases are read from.
- `data-asset` — the file whose downloads are counted, so the checksum file
  sitting beside it is not counted as another copy of the tool.
- `data-name` — the title and breadcrumb in the dialog.
- `data-size` (optional) — the size the dialog shows if GitHub's API cannot be
  reached, such as `about 30 MB`; without it the dialog says `about 20 MB`.
- `data-detail` — the `id` of the template below.

In the last cell, point the **Download** link at
`https://github.com/<owner>/<repo>/releases/latest/download/<file>` — that
always resolves to the newest release, so the page needs no edit when you tag a
new version. It 404s until that repository publishes its first release. Keep
the `<div class="verify">` block with its `.hash` and `.cmd`: the hash is
written into the first, and the second is the command for that file.

**2. A template with the detail.** Copy `<template id="d-lookingglass">`, rename
the `id` to match `data-detail`, and write the long description inside it: a
`<p class="one-line">`, a `<div class="chips">` of `<span class="chip">`s, then
whatever paragraphs and lists the tool deserves.

The dialog's download, source and releases links, and its `Get-FileHash` line,
are built from `data-repo` and `data-asset`, so they need no editing.

## When a tool ships a new release

The Download link and the hash follow the newest release by themselves. The
one thing to edit by hand is the `<div class="news">` in that tool's row:
change the version in `<span class="ver">New in vX.Y.Z</span>` and replace the
list with what that release fixed or added, in a line or two each. It always
describes only the newest release; older notes live on the releases page.

## Where the numbers come from

When the page opens it asks GitHub's own releases API for each tool, and reads
out the version, the file size, the number of downloads and the checksum. One
request per tool, no key, no third party.

The SHA-256 comes from the release notes, where each release workflow writes it
— one regex for a 64-character hex word. It is the same number as the `.sha256`
file beside the exe, so the hash shown in the row is the hash of the file the
Download link gives you.

GitHub's unauthenticated API allows 60 requests an hour per network address,
shared by everything on that network (scripts and other tools included), so it
can run out. Each answer is therefore kept in the browser's `localStorage`, and
when GitHub refuses, the page shows the last numbers that browser saw. If the call fails anyway, what is written into the
HTML stays as it is and the page is no worse than static — so it never shows a
wrong number, and never waits on a request to render.

Download counts are GitHub's own: downloads of the release file, mirrors and
bots included. They say nothing about how many people run the thing.

## What is deliberately not here

No analytics, no trackers, no cookies, no fonts or scripts from anyone else's
server. The page is plain HTML, one block of CSS and a short block of
JavaScript, so a reader can see all of it with *View source* — which is the
whole argument the page makes about the tools themselves.
