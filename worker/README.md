# The Utilities page on Cloudflare

Served at <https://utils.hrvertica.com> by a Cloudflare Worker. `src/page.html`
is the page; edit it exactly as the top-level README describes (rows,
templates, the "New in" box). The Worker reads the tools from the rows, so
adding a row needs no code change.

What the Worker adds:

- **Numbers written in on the server.** Version, size, downloads and SHA-256
  come from GitHub's releases API with a token (5,000 requests an hour), are
  cached for 10 minutes, and the last good answer is kept in D1. Visitors never
  call GitHub, so its rate limit never shows up as dashes.
- **Counting without tracking.** `/dl/<slug>` counts a click and redirects to
  `https://github.com/<repo>/releases/latest/download/<asset>`. A page view
  counts one view, the country Cloudflare reports and the referring site.
  Unique visitors are a hash of address + browser + a random salt that is
  replaced daily; yesterday's hashes and salt are deleted, and no address is
  stored. No cookies, no script. Bots and link previews are counted apart.
- **`/stats`**, behind a password: visitors, views and downloads per day, top
  countries and referring sites. `?days=7|30|90|365`.

## Deploy

```
cd worker
npm install
npx wrangler login                       # once
npx wrangler d1 create utils-stats       # once; put the id in wrangler.toml
npx wrangler d1 execute utils-stats --remote --file schema.sql   # once
npx wrangler secret put GITHUB_TOKEN     # fine-grained, public repos read-only
npx wrangler secret put STATS_KEY        # the /stats password
npx wrangler deploy
```

`wrangler deploy` also creates the `utils.hrvertica.com` DNS record and
certificate (the `custom_domain` route in `wrangler.toml`).

Local run: put `GITHUB_TOKEN=` and `STATS_KEY=` in `.dev.vars`, run the schema
with `--local`, then `npx wrangler dev`.
