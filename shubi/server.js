// შუბი და დროშა — გაშვება: node server.js (PORT გარემოს ცვლადი)
// ბრძოლას ორივე ბრაუზერი თვითონ ითვლის (ერთნაირი seed-ით); სერვერი მხოლოდ ბრძანებებსა და საათს გზავნის.
const http = require('http'), fs = require('fs'), path = require('path');
const PORT = +process.env.PORT || 3000;
const FILE = path.join(__dirname, 'index.html');
const LEAD = 5; // ბრძანება სრულდება 5 ნაბიჯის (~0.2 წმ) შემდეგ, ორივესთან ერთდროულად
const P = {}, R = {}; // P: token -> {res, room, gone}; R: ოთახები
const clean = (x) => String(x || '').replace(/[<>&"'`]/g, '').trim().slice(0, 20);
const send = (t, m) => { const p = P[t]; if (p && p.res) p.res.write('data:' + JSON.stringify(m) + '\n\n'); };
const list = () => ({ t: 'lobby', l: Object.values(R).filter((r) => r.pl.length === 1).map((r) => ({ id: r.id, name: r.pl[0].name })) });
const broadcast = () => { const m = list(); for (const t in P) if (!P[t].room) send(t, m); };
const faction = (f) => (Number.isInteger(+f) && +f >= 0 && +f < 6 ? +f : 0);

const tickOf = (r) => Math.floor((Date.now() - r.start) * 24 / 1000);
const startMsg = (r, seat) => ({ t: 'start', seat, seed: r.seed, names: r.pl.map((p) => p.name), f: r.pl.map((p) => p.f), n: tickOf(r) + LEAD, cmds: r.cmds });
const all = (r, m) => r.pl.forEach((p) => send(p.tok, m));
function newGame(r) {
  r.seed = (Math.random() * 2 ** 31) | 0; r.cmds = []; r.again = new Set(); r.start = Date.now(); r.sent = 0; r.live = true;
  r.pl.forEach((p, seat) => send(p.tok, startMsg(r, seat)));
}
function leave(tok) {
  const p = P[tok], r = p && R[p.room];
  if (!r) return;
  p.room = null;
  const other = r.pl.find((q) => q.tok !== tok);
  delete R[r.id];
  if (other) { P[other.tok].room = null; send(other.tok, { t: 'closed', msg: 'მოწინააღმდეგე გავიდა.' }); }
  broadcast();
}

setInterval(() => {
  for (const r of Object.values(R)) {
    if (!r.live) continue;
    const n = tickOf(r);
    if (n - r.sent >= 2) { r.sent = n; all(r, { t: 'clk', n: n + LEAD }); }
    if (n > 7300) r.live = false;
  }
}, 25);
setInterval(() => {
  for (const [tok, p] of Object.entries(P)) {
    if (p.res) p.res.write(':\n\n');
    else if (Date.now() - p.gone > 30000) { leave(tok); delete P[tok]; }
  }
}, 5000);

function act(tok, m) {
  const p = P[tok], r = R[p.room];
  if (m.a === 'create' || m.a === 'join') {
    const me = { tok, name: clean(m.name) || 'მოთამაშე', f: faction(m.f) };
    const target = m.a === 'join' ? R[String(m.id).toUpperCase()] : null;
    if (m.a === 'join' && (!target || target.pl.length > 1)) return send(tok, { t: 'closed', msg: 'ოთახი აღარ არის თავისუფალი.' });
    if (target && target.id === p.room) return;
    leave(tok);
    if (target) { target.pl.push(me); p.room = target.id; newGame(target); }
    else {
      const id = Math.random().toString(36).slice(2, 7).toUpperCase();
      R[id] = { id, pl: [me] }; p.room = id; send(tok, { t: 'wait', id });
    }
    return broadcast();
  }
  if (m.a === 'leave') return leave(tok);
  if (!r || r.pl.length < 2) return;
  const i = r.pl.findIndex((q) => q.tok === tok);
  if (m.a === 'again') { r.again.add(tok); if (r.again.size === 2) newGame(r); return; }
  if (['rel', 'charge', 'surrender'].includes(m.a) && r.cmds.length < 3000) {
    const c = [tickOf(r) + LEAD, i, m.a, Math.max(0, Math.min(5, m.sel | 0)), Math.max(0, Math.min(7, m.lane | 0))];
    r.cmds.push(c); all(r, { t: 'cmd', c });
  }
}

http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname === '/ev') {
    const tok = u.searchParams.get('tok') || '';
    if (!/^[a-z0-9]{8,40}$/.test(tok)) { res.writeHead(400); return res.end(); }
    req.socket.setNoDelay(true);
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', 'X-Accel-Buffering': 'no' });
    res.write('retry: 1000\n\n');
    const p = P[tok] || (P[tok] = { room: null });
    if (p.res) p.res.end();
    p.res = res;
    res.on('close', () => { if (p.res === res) { p.res = null; p.gone = Date.now(); if (R[p.room]) all(R[p.room], { t: 'away', v: true }); } });
    const r = R[p.room];
    if (!r) send(tok, list());
    else if (r.pl.length < 2) send(tok, { t: 'wait', id: r.id });
    else { send(tok, startMsg(r, r.pl.findIndex((q) => q.tok === tok))); all(r, { t: 'away', v: r.pl.some((q) => !P[q.tok].res) }); }
    return;
  }
  if (u.pathname === '/api' && req.method === 'POST') {
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 1000) req.destroy(); });
    req.on('end', () => {
      try { const m = JSON.parse(body); if (Object.hasOwn(P, m.tok)) act(m.tok, m); res.writeHead(204); }
      catch (e) { console.error(e.message); res.writeHead(400); }
      res.end();
    });
    return;
  }
  if (u.pathname === '/' || u.pathname === '/index.html') {
    res.writeHead(200, { 'Content-Type': 'text/html;charset=utf-8', 'Cache-Control': 'no-cache' });
    return fs.createReadStream(FILE).pipe(res);
  }
  if (u.pathname === '/battle.mp3') {
    return fs.readFile(path.join(__dirname, 'battle.mp3'), (e, b) => {
      if (e) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { 'Content-Type': 'audio/mpeg', 'Content-Length': b.length, 'Cache-Control': 'max-age=86400' });
      res.end(b);
    });
  }
  res.writeHead(404); res.end();
}).listen(PORT, () => console.log('შუბი და დროშა: http://localhost:' + PORT));
