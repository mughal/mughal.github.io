// The Utilities page, served from a Cloudflare Worker.
//
//   /            the page, with each tool's version, downloads and SHA-256
//                written in from GitHub's releases API (cached for 10 minutes)
//   /dl/<slug>   counts a download, then redirects to the newest release file
//   /stats       visits and downloads, behind a password (STATS_KEY)
//   /latest/<slug>.json
//                the newest release as a small version file, for an app's own
//                "Check for updates" button (see `latest` below). Not counted.
//
// Everything the Worker counts is a number per day in D1. No cookies are set
// and the page loads no script from anywhere. Unique visitors are counted the
// way cookieless analytics do it: a hash of address + browser + a salt that is
// replaced every day, kept only for that day, so nobody can be followed from
// one day to the next and the address itself is never stored.

import PAGE from "./page.html";

const CACHE_SECONDS = 600;

// The tools come from the page itself, so adding a row is still the only edit.
const TOOLS = {};
for (const m of PAGE.matchAll(/<tr class="tool"[^>]*>/g)) {
  const attr = (n) => (m[0].match(new RegExp(n + '="([^"]+)"')) || [])[1];
  const slug = attr("data-slug");
  if (slug) TOOLS[slug] = { repo: attr("data-repo"), asset: attr("data-asset") };
}

const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|telegram|discord|curl|wget|python|go-http|java\/|headless|lighthouse|monitor|uptime/i;

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, "") || "/";

    if (path === "/" || path === "/index.html") return page(request, env, ctx);
    if (path.startsWith("/dl/")) return download(path.slice(4), request, env, ctx);
    if (path === "/stats") return stats(request, env);
    if (path.startsWith("/latest/")) return latest(path.slice(8), request, env, ctx);
    if (path === "/robots.txt") return text("User-agent: *\nDisallow: /dl/\nDisallow: /stats\nDisallow: /latest/\n");
    return text("Not found\n", 404);
  },
};

// ---------------------------------------------------------------- the page

async function page(request, env, ctx) {
  if (request.method !== "GET" && request.method !== "HEAD") return text("Method not allowed\n", 405);

  const rel = {};
  await Promise.all(
    Object.values(TOOLS).map(async (t) => {
      const got = await releases(t.repo, t.asset, env, ctx);
      if (got) rel[t.repo] = got;
    }),
  );

  if (request.method === "GET") ctx.waitUntil(countVisit(request, env));

  const all = Object.values(TOOLS);
  const total = all.every((t) => rel[t.repo]) ? all.reduce((n, t) => n + rel[t.repo].downloads, 0) : null;

  let rw = new HTMLRewriter().on("script#rel", {
    element(el) {
      el.setInnerContent(JSON.stringify(rel).replace(/</g, "\\u003c"), { html: true });
    },
  });
  if (total !== null) {
    rw = rw.on("#n-downloads", { element: (el) => el.setInnerContent(fmt(total)) });
  }
  for (const t of all) {
    const got = rel[t.repo];
    if (!got) continue;
    const row = `tr[data-repo="${t.repo}"]`;
    rw = rw.on(`${row} .count`, { element: (el) => el.setInnerContent(fmt(got.downloads)) });
    if (got.hash) rw = rw.on(`${row} .verify .hash`, { element: (el) => el.setInnerContent(got.hash) });
  }

  const res = new Response(PAGE, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      "referrer-policy": "strict-origin-when-cross-origin",
      "content-security-policy":
        "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    },
  });
  return rw.transform(res);
}

function fmt(n) {
  return Number(n).toLocaleString("en-US");
}

// Version, date, size, downloads and SHA-256 of one tool. Kept in the edge
// cache for ten minutes, and the last good answer in D1, so a GitHub outage or
// a spent rate limit shows the last numbers rather than dashes.
async function releases(repo, asset, env, ctx) {
  const key = new Request(`https://cache.internal/releases/${repo}/${asset}`);
  const cache = caches.default;
  const hit = await cache.match(key);
  if (hit) return hit.json();

  let got = null;
  try {
    const headers = {
      accept: "application/vnd.github+json",
      "user-agent": "utilities-page-worker",
      "x-github-api-version": "2022-11-28",
    };
    if (env.GITHUB_TOKEN) headers.authorization = `Bearer ${env.GITHUB_TOKEN}`;
    const r = await fetch(`https://api.github.com/repos/${repo}/releases?per_page=100`, { headers });
    if (r.ok) {
      const list = await r.json();
      if (Array.isArray(list) && list.length) got = read(list, asset);
    } else {
      console.log("github", repo, r.status);
    }
  } catch (e) {
    console.log("github", repo, String(e));
  }

  if (got) {
    ctx.waitUntil(
      Promise.all([
        cache.put(key, json(got, { "cache-control": `max-age=${CACHE_SECONDS}` })),
        env.DB.prepare("INSERT INTO meta (k, v) VALUES (?1, ?2) ON CONFLICT(k) DO UPDATE SET v = ?2")
          .bind(`rel:${repo}`, JSON.stringify(got))
          .run(),
      ]),
    );
    return got;
  }

  const row = await env.DB.prepare("SELECT v FROM meta WHERE k = ?1").bind(`rel:${repo}`).first();
  if (!row) return null;
  const last = JSON.parse(row.v);
  // Try GitHub again in a minute rather than on every visit.
  ctx.waitUntil(cache.put(key, json(last, { "cache-control": "max-age=60" })));
  return last;
}

function read(releases, wanted) {
  const out = { downloads: 0, version: null, date: null, size: null, hash: null, notes: null, url: null, shaUrl: null };
  let newest = null;
  for (const r of releases) {
    if (r.draft) continue;
    if (!newest) {
      newest = r;
      out.version = r.tag_name;
      out.date = (r.published_at || "").slice(0, 10);
      out.notes = r.html_url;
      const m = (r.body || "").match(/\b[a-f0-9]{64}\b/);
      out.hash = m ? m[0] : null;
    }
    for (const a of r.assets || []) {
      if (a.name === wanted) {
        out.downloads += a.download_count || 0;
        if (r === newest) {
          out.size = a.size;
          out.url = a.browser_download_url || null;
        }
      }
      if (r === newest && a.name === `${wanted}.sha256`) out.shaUrl = a.browser_download_url || null;
    }
  }
  return out;
}

// ---------------------------------------------------------------- updates

// The version file an app reads when its user presses "Check for updates".
// SHA-256 from the release's `<asset>.sha256` file, else the first 64-hex
// string in the release notes; no hash means 503. Not counted or logged.
async function latest(name, request, env, ctx) {
  if (request.method !== "GET" && request.method !== "HEAD") return text("Method not allowed\n", 405);
  const slug = name.replace(/\.json$/, "");
  const t = TOOLS[slug];
  if (!t) return text("Not found\n", 404);

  const got = await releases(t.repo, t.asset, env, ctx);
  if (!got || !got.version || !got.size) return json({ error: "no release found" }, { "cache-control": "no-store" }, 503);

  const tag = got.version;
  const url = got.url || `https://github.com/${t.repo}/releases/download/${tag}/${t.asset}`;
  let sha = null;
  if (got.shaUrl) sha = await shaFile(got.shaUrl);
  if (!sha) sha = got.hash;
  if (!sha) return json({ error: "release has no SHA-256" }, { "cache-control": "no-store" }, 503);

  return json(
    { schema: 1, name: slug, version: tag.replace(/^v/, ""), tag, date: got.date, notes: got.notes, url, size: got.size, sha256: sha.toLowerCase() },
    { "cache-control": "public, max-age=300", "x-content-type-options": "nosniff" },
  );
}

async function shaFile(url) {
  try {
    const r = await fetch(url, { cf: { cacheTtl: 3600, cacheEverything: true } });
    if (!r.ok) return null;
    const m = (await r.text()).match(/\b[a-fA-F0-9]{64}\b/);
    return m ? m[0] : null;
  } catch (e) {
    console.log("sha", url, String(e));
    return null;
  }
}

// ---------------------------------------------------------------- downloads

async function download(slug, request, env, ctx) {
  const t = TOOLS[slug.replace(/\.exe$/, "")];
  if (!t) return text("Not found\n", 404);
  if (request.method === "GET" && !isBot(request)) {
    ctx.waitUntil(bump(env, [["download", slug.replace(/\.exe$/, "")], ["dl-country", `${slug}:${country(request)}`]]));
  }
  return new Response(null, {
    status: 302,
    headers: {
      location: `https://github.com/${t.repo}/releases/latest/download/${t.asset}`,
      "cache-control": "no-store",
    },
  });
}

// ---------------------------------------------------------------- counting

function today() {
  return new Date().toISOString().slice(0, 10);
}

function country(request) {
  return (request.cf && request.cf.country) || "??";
}

function isBot(request) {
  const ua = request.headers.get("user-agent") || "";
  return !ua || BOT.test(ua);
}

async function bump(env, pairs) {
  const day = today();
  const stmt = env.DB.prepare(
    "INSERT INTO counts (day, metric, key, n) VALUES (?1, ?2, ?3, 1) " +
      "ON CONFLICT(day, metric, key) DO UPDATE SET n = n + 1",
  );
  await env.DB.batch(pairs.map(([metric, key]) => stmt.bind(day, metric, key)));
}

async function countVisit(request, env) {
  try {
    if (isBot(request)) {
      await bump(env, [["bot", ""]]);
      return;
    }
    const pairs = [["view", ""], ["country", country(request)]];
    const ref = request.headers.get("referer");
    if (ref) {
      try {
        const host = new URL(ref).hostname.replace(/^www\./, "");
        if (host && host !== new URL(request.url).hostname) pairs.push(["referrer", host]);
      } catch (e) {}
    }

    const day = today();
    const salt = await dailySalt(env, day);
    const ip = request.headers.get("cf-connecting-ip") || "";
    const ua = request.headers.get("user-agent") || "";
    const h = await sha256(`${salt}|${ip}|${ua}`);
    const seen = await env.DB.prepare("INSERT OR IGNORE INTO seen (day, h) VALUES (?1, ?2)").bind(day, h).run();
    if (seen.meta.changes > 0) pairs.push(["visitor", ""]);
    await bump(env, pairs);
  } catch (e) {
    console.log("count", String(e));
  }
}

// A random salt per day. Yesterday's salt and hashes are deleted as soon as a
// new day starts, after which nobody can tell whether two visits came from the
// same person.
async function dailySalt(env, day) {
  const row = await env.DB.prepare("SELECT v FROM meta WHERE k = 'salt'").first();
  if (row) {
    const [d, s] = row.v.split(" ");
    if (d === day) return s;
  }
  const s = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
  await env.DB.batch([
    env.DB.prepare("INSERT INTO meta (k, v) VALUES ('salt', ?1) ON CONFLICT(k) DO UPDATE SET v = ?1").bind(`${day} ${s}`),
    env.DB.prepare("DELETE FROM seen WHERE day < ?1").bind(day),
  ]);
  // Two first visits of the day can race here; the second write wins and the
  // first visitor may be counted twice. That is one visitor a day at most.
  const again = await env.DB.prepare("SELECT v FROM meta WHERE k = 'salt'").first();
  return again.v.split(" ")[1];
}

async function sha256(s) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// ---------------------------------------------------------------- stats

async function stats(request, env) {
  if (!env.STATS_KEY || !authorised(request, env.STATS_KEY)) {
    return new Response("Password needed\n", {
      status: 401,
      headers: { "www-authenticate": 'Basic realm="Utilities stats", charset="UTF-8"', "cache-control": "no-store" },
    });
  }

  const url = new URL(request.url);
  const days = Math.min(Math.max(parseInt(url.searchParams.get("days") || "30", 10) || 30, 1), 365);
  const since = new Date(Date.now() - (days - 1) * 86400000).toISOString().slice(0, 10);

  const { results } = await env.DB.prepare(
    "SELECT day, metric, key, n FROM counts WHERE day >= ?1 ORDER BY day DESC",
  )
    .bind(since)
    .all();

  const slugs = Object.keys(TOOLS);
  const byDay = new Map();
  const tops = { country: new Map(), referrer: new Map() };
  const totals = { view: 0, visitor: 0, bot: 0 };
  const dlTotals = Object.fromEntries(slugs.map((s) => [s, 0]));

  for (let i = 0; i < days; i++) {
    const d = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
    byDay.set(d, { view: 0, visitor: 0, dl: Object.fromEntries(slugs.map((s) => [s, 0])) });
  }
  for (const r of results) {
    const d = byDay.get(r.day);
    if (r.metric === "view" || r.metric === "visitor" || r.metric === "bot") {
      totals[r.metric] += r.n;
      if (d && r.metric !== "bot") d[r.metric] += r.n;
    } else if (r.metric === "download") {
      dlTotals[r.key] = (dlTotals[r.key] || 0) + r.n;
      if (d) d.dl[r.key] = (d.dl[r.key] || 0) + r.n;
    } else if (tops[r.metric]) {
      tops[r.metric].set(r.key, (tops[r.metric].get(r.key) || 0) + r.n);
    }
  }

  const dlAll = Object.values(dlTotals).reduce((a, b) => a + b, 0);
  const max = Math.max(1, ...[...byDay.values()].map((d) => d.view));
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const top = (m) =>
    [...m.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 12)
      .map(([k, n]) => `<tr><td>${esc(k)}</td><td class="n">${fmt(n)}</td></tr>`)
      .join("") || `<tr><td colspan="2" class="none">None yet</td></tr>`;

  const rows = [...byDay.entries()]
    .map(
      ([d, v]) =>
        `<tr><td>${d}</td><td class="bar"><span style="width:${Math.round((v.view / max) * 100)}%"></span></td>` +
        `<td class="n">${fmt(v.visitor)}</td><td class="n">${fmt(v.view)}</td>` +
        slugs.map((s) => `<td class="n">${fmt(v.dl[s] || 0)}</td>`).join("") +
        `</tr>`,
    )
    .join("");

  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<meta name="color-scheme" content="light dark"><title>Utilities: visits and downloads</title>
<style>
:root{--bg:#fff;--fg:#15181c;--muted:#5c6570;--faint:#8b949e;--line:#e4e7ec;--card:#fafbfc;--accent:#1f5fd0}
@media (prefers-color-scheme:dark){:root{--bg:#121418;--fg:#e8eaed;--muted:#9aa3ad;--faint:#767f89;--line:#262a31;--card:#181b20;--accent:#7ea2f7}}
body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.5 "Segoe UI",system-ui,sans-serif}
.wrap{max-width:1000px;margin:0 auto;padding:40px 20px}
h1{font-size:26px;margin:0 0 4px;letter-spacing:-.02em}p{color:var(--muted);margin:0 0 22px}
.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin-bottom:26px}
.tile{border:1px solid var(--line);border-radius:10px;background:var(--card);padding:12px 14px}
.tile b{display:block;font-size:24px;letter-spacing:-.02em}.tile span{color:var(--muted);font-size:13px}
h2{font-size:15px;margin:26px 0 8px}
table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}
th,td{text-align:left;padding:6px 8px;border-bottom:1px solid var(--line);font-size:14px}
th{font-size:12px;text-transform:uppercase;letter-spacing:.05em;color:var(--faint)}
.n{text-align:right}.none{color:var(--faint)}
.bar{width:35%}.bar span{display:block;height:10px;border-radius:3px;background:var(--accent);min-width:1px}
.two{display:grid;grid-template-columns:1fr 1fr;gap:24px}@media(max-width:640px){.two{grid-template-columns:1fr}.bar{display:none}}
a{color:var(--accent)}
</style></head><body><div class="wrap">
<h1>Visits and downloads</h1>
<p>Last ${days} days, from ${since} (UTC). <a href="?days=7">7</a> · <a href="?days=30">30</a> · <a href="?days=90">90</a> · <a href="?days=365">365</a> days.
Downloads here are clicks on this page's Download buttons; the page itself shows GitHub's own all-time counts.</p>
<div class="tiles">
<div class="tile"><b>${fmt(totals.visitor)}</b><span>visitors (unique per day)</span></div>
<div class="tile"><b>${fmt(totals.view)}</b><span>page views</span></div>
${slugs.map((s) => `<div class="tile"><b>${fmt(dlTotals[s] || 0)}</b><span>${esc(s)} downloads</span></div>`).join("")}
<div class="tile"><b>${totals.visitor ? Math.round((dlAll / totals.visitor) * 100) : 0}%</b><span>downloads per visitor</span></div>
</div>
<h2>By day</h2>
<table><thead><tr><th>Day</th><th class="bar">Views</th><th class="n">Visitors</th><th class="n">Views</th>
${slugs.map((s) => `<th class="n">${esc(s)}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table>
<div class="two">
<div><h2>Countries</h2><table><tbody>${top(tops.country)}</tbody></table></div>
<div><h2>Came from</h2><table><tbody>${top(tops.referrer)}</tbody></table></div>
</div>
<p style="margin-top:24px">Bots and link previews skipped: ${fmt(totals.bot)}.</p>
</div></body></html>`;

  return new Response(html, {
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex" },
  });
}

function authorised(request, key) {
  const h = request.headers.get("authorization") || "";
  if (!h.startsWith("Basic ")) return false;
  let pass = "";
  try {
    pass = atob(h.slice(6)).split(":").slice(1).join(":");
  } catch (e) {
    return false;
  }
  const a = new TextEncoder().encode(pass);
  const b = new TextEncoder().encode(key);
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

// ---------------------------------------------------------------- helpers

function text(body, status = 200) {
  return new Response(body, { status, headers: { "content-type": "text/plain; charset=utf-8" } });
}

function json(obj, headers = {}, status = 200) {
  return new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json", ...headers } });
}
