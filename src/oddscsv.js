// User-supplied odds. CSV header (any order): date,team_a,team_b,open_a,open_b,close_a,close_b
// date is YYYY-MM-DD, odds are decimal. open_* may be left out (then only closing odds exist).
// Team names may be old names (Delhi Daredevils); aliases map them to the franchise names in matches.json.
export function parseOddsCsv(text, matches, aliases = {}) {
  const canon = (t) => aliases[t.trim()] || t.trim();
  const lines = text.replace(/\r/g, '').split('\n').filter((l) => l.trim());
  const head = lines.shift().split(',').map((h) => h.trim().toLowerCase());
  const col = (n) => head.indexOf(n);
  for (const need of ['date', 'team_a', 'team_b', 'close_a', 'close_b']) {
    if (col(need) < 0) throw new Error(`missing column: ${need}`);
  }
  const key = (date, x, y) => `${date}|${[x, y].sort().join('|')}`;
  const index = new Map(matches.map((m, i) => [key(m.date, m.a, m.b), i]));
  const market = new Array(matches.length).fill(null);
  let matched = 0, bad = 0;
  for (const line of lines) {
    const f = line.split(',').map((s) => s.trim());
    const a = canon(f[col('team_a')]), b = canon(f[col('team_b')]);
    const i = index.get(key(f[col('date')], a, b));
    const num = (n) => (col(n) < 0 ? NaN : Number(f[col(n)]));
    const close = [num('close_a'), num('close_b')];
    const open = col('open_a') < 0 ? close : [num('open_a'), num('open_b')];
    // unmatched, bad odds, or a second row for a match already loaded (first row wins, so nothing is double counted)
    if (i === undefined || market[i] || ![...close, ...open].every((x) => x > 1)) { bad++; continue; }
    const flip = matches[i].a !== a; // csv lists the teams in the other order
    const sw = (p) => (flip ? [p[1], p[0]] : p);
    market[i] = { i, source: 'user', hasOpen: col('open_a') >= 0, open: sw(open), close: sw(close) };
    matched++;
  }
  return { market, matched, bad };
}
