-- One number per day, per metric, per key. Nothing here identifies a person.
--   view, visitor, bot      key ''
--   country                 key 'PK', 'US', ...      (page views)
--   referrer                key 'news.ycombinator.com', ...
--   download                key 'trantor', 'lookingglass'
--   dl-country              key 'trantor:PK', ...
CREATE TABLE IF NOT EXISTS counts (
  day    TEXT NOT NULL,
  metric TEXT NOT NULL,
  key    TEXT NOT NULL DEFAULT '',
  n      INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, metric, key)
);

-- Today's visitor hashes, deleted when the day changes (see dailySalt).
CREATE TABLE IF NOT EXISTS seen (
  day TEXT NOT NULL,
  h   TEXT NOT NULL,
  PRIMARY KEY (day, h)
);

-- The daily salt, and the last good answer from GitHub for each repository.
CREATE TABLE IF NOT EXISTS meta (
  k TEXT PRIMARY KEY,
  v TEXT NOT NULL
);
