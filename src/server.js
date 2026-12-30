/*
 * Genuine Undead — landing hub.
 *
 * Serves the static hub page (public/) and one small JSON endpoint,
 * /api/status, that fetches live status from the raffle and games
 * services *server-side* (so the browser never has to deal with
 * cross-subdomain CORS) and returns a compact, non-sensitive summary:
 *   - open raffles (and whether a draw is pending / one is scheduled)
 *   - open game lobbies (and how many tables are in progress)
 *
 * The subdomains can be overridden with RAFFLE_URL / GAMES_URL env vars.
 */
const path = require('path');
const express = require('express');

const app = express();
const PORT = process.env.PORT || 8080;

const RAFFLE_URL = (process.env.RAFFLE_URL || 'https://raffle.playgenuine.games').replace(/\/$/, '');
const GAMES_URL  = (process.env.GAMES_URL  || 'https://games.playgenuine.games').replace(/\/$/, '');

// Tiny in-memory cache so a burst of visitors doesn't hammer the upstreams.
const CACHE_MS = 8000;
let cache = { at: 0, data: null };

async function fetchJSON(url, ms = 4000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctrl.signal, headers: { accept: 'application/json' } });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.json();
  } finally {
    clearTimeout(timer);
  }
}

async function buildStatus() {
  const out = {
    raffle: { ok: false, open: [], awaiting: 0, upcoming: 0 },
    games:  { ok: false, waiting: [], playing: [], live: 0 },
    shine:  { ok: false, players: 0, today: 0, top: [] },
    damage: { ok: false, online: 0, rooms: [] },
    dig:    { ok: false, today: 0 },
    spin:   { ok: false, today: 0 },
  };

  // ── Rise and Shine: players this season and the top 3, from the games server.
  try {
    const data = await fetchJSON(`${GAMES_URL}/rise-and-shine/api/status`);
    out.shine = {
      ok: !!data.ok,
      season: typeof data.season === 'string' ? data.season.slice(0, 40) : 'Beta',
      players: Number(data.players) || 0,
      today: Number(data.today) || 0,
      top: (Array.isArray(data.top) ? data.top : []).slice(0, 3)
        .map(p => ({ name: String(p.name || '?').slice(0, 32), lv: Number(p.lv) || 1, side: p.side === 'y' ? 'y' : 'c' })),
    };
  } catch (_) { /* leave shine.ok = false */ }

  // ── Unearthed: how many people dug today.
  try {
    const data = await fetchJSON(`${GAMES_URL}/unearthed/api/status`);
    out.dig = { ok: !!data.ok, today: Number(data.today) || 0 };
  } catch (_) { /* leave dig.ok = false */ }

  // ── Rise and Spin: how many people played today.
  try {
    const data = await fetchJSON(`${GAMES_URL}/rise-and-spin/api/status`);
    out.spin = { ok: !!data.ok, today: Number(data.today) || 0 };
  } catch (_) { /* leave spin.ok = false */ }

  // ── Genuine Damage: how many people are there, and the open rooms.
  try {
    const data = await fetchJSON(`${GAMES_URL}/genuine-damage/api/status`);
    out.damage = {
      ok: !!data.ok,
      online: Number(data.online) || 0,
      rooms: (Array.isArray(data.rooms) ? data.rooms : []).slice(0, 20)
        .map(r => ({ host: String(r.host || '?').slice(0, 16), mode: String(r.mode || '').slice(0, 16),
          players: Number(r.players) || 0, max: Number(r.max) || 0, status: r.status === 'playing' ? 'playing' : 'waiting' })),
    };
  } catch (_) { /* leave damage.ok = false */ }

  // ── Raffle: /api/rounds/active returns open + scheduled + awaiting-draw rounds.
  try {
    const data = await fetchJSON(`${RAFFLE_URL}/api/rounds/active`);
    const rounds = Array.isArray(data.rounds) ? data.rounds : [];
    out.raffle.ok = true;
    out.raffle.open = rounds
      .filter(r => r.status === 'open')
      .map(r => ({
        id: r.id,
        prize: r.prize_description || null,
        image: r.prize_image_url || null,
        tickets: r.ticketCount ?? null,
        maxTickets: r.max_tickets ?? null,
        buyers: r.uniqueBuyerCount ?? null,
        closesAt: r.closes_at || null,
      }));
    out.raffle.awaiting = rounds.filter(r => r.status === 'committed' || r.status === 'frozen').length;
    out.raffle.upcoming = rounds.filter(r => r.status === 'scheduled').length;
  } catch (_) { /* leave raffle.ok = false */ }

  // ── Games: /api/lobbies returns the live lobby list (waiting + in-progress).
  try {
    const data = await fetchJSON(`${GAMES_URL}/api/lobbies`);
    // Genuine Damage has its own card
    const lobbies = (Array.isArray(data.lobbies) ? data.lobbies : []).filter(l => l && l.game !== 'Genuine Damage');
    out.games.ok = true;
    out.games.waiting = lobbies
      .filter(l => l.status === 'waiting')
      .map(l => ({ game: l.game || 'Game', host: l.host || '?', players: l.players ?? 0, max: l.max ?? 0 }));
    out.games.playing = lobbies
      .filter(l => l.status === 'playing')
      .map(l => ({ game: l.game || 'Game', host: l.host || '?' }));
    out.games.live = out.games.playing.length;
  } catch (_) { /* leave games.ok = false */ }

  return out;
}

app.get('/api/status', async (req, res) => {
  const now = Date.now();
  if (!cache.data || now - cache.at >= CACHE_MS) {
    cache = { at: now, data: await buildStatus() };
  }
  res.set('cache-control', 'no-store');
  res.json(cache.data);
});

app.get('/healthz', (req, res) => res.type('text').send('ok'));

app.use(express.static(path.join(__dirname, '..', 'public'), { extensions: ['html'] }));

// a wrong address gets its own page, the same one as on the games and the raffle
app.get('*', (req, res) => {
  if (/\.\w+$/.test(req.path)) return res.status(404).type('text').send('Not found');
  res.status(404).sendFile(path.join(__dirname, '..', 'public', 'site', '404.html'));
});

app.listen(PORT, () => console.log(`Genuine Undead home on port ${PORT}`));
