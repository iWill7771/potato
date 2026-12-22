// შუბი და დროშა — გაშვება: node server.js (PORT გარემოს ცვლადი)
// სერვერი ითვლის ბრძოლას; წესებს კითხულობს პირდაპირ index.html-დან, რომ ორჯერ არ ეწეროს.
const http = require('http'), fs = require('fs'), path = require('path'), vm = require('vm');
const PORT = +process.env.PORT || 3000;
const FILE = path.join(__dirname, 'index.html');
const html = fs.readFileSync(FILE, 'utf8');
const cut = (a, b) => html.slice(html.indexOf(a), html.indexOf(b));
const sim = vm.createContext({});
vm.runInContext('var G=null,C=null,opt={diff:100};function beep(){}\n' +
  cut('// ---------- data ----------', '// ---------- state ----------') +
  cut('const W=960', '// ---------- battle drawing ----------') +
  '\nfinish=w=>{G.over=true;G.win=w};var api={side,tick,release,charge,types:Object.keys(U)};', sim);
const SLOTS = ['spear', 'sword', 'archer', 'halberd', 'axe', 'rider'];
const P = {}, R = {}; // P: token -> {res, room, gone}; R: ოთახები
const clean = (x) => String(x || '').replace(/[<>&"'`]/g, '').trim().slice(0, 20);
const send = (t, m) => { const p = P[t]; if (p && p.res) p.res.write('data:' + JSON.stringify(m) + '\n\n'); };
const list = () => ({ t: 'lobby', l: Object.values(R).filter((r) => r.pl.length === 1).map((r) => ({ id: r.id, name: r.pl[0].name })) });
const broadcast = () => { const m = list(); for (const t in P) if (!P[t].room) send(t, m); };
const faction = (f) => (Number.isInteger(+f) && +f >= 0 && +f < 6 ? +f : 0);

function newGame(r) {
  r.G = { units: [], shots: [], marks: [], pops: [], score: 0, time: 7200, frame: 0, over: false, allow: 0, uid: 0,
    sides: r.pl.map((p) => sim.api.side(p.f, SLOTS, {}, false)) };
  r.again = new Set(); r.start = Date.now(); r.done = 0;
}
const r1 = (n) => Math.round(n * 10) / 10;
function push(r) {
  const G = r.G;
  const m = { t: 'st', names: r.pl.map((p) => p.name), f: r.pl.map((p) => p.f), slots: SLOTS,
    s: G.sides.map((s) => [s.t, s.kills, s.charge]), score: G.score, time: G.time, frame: G.frame, over: G.over, win: G.win,
    u: G.units.map((u) => [u.id, u.side, u.type, u.lane, r1(u.x), r1(u.hp), u.max, r1(u.swing), +u.moving, u.flash, r1(u.phase)]),
    p: G.shots.map((p) => [r1(p.x), p.y, p.d, p.sp, r1(p.off), +p.j, +p.m]),
    k: G.marks.map((k) => [r1(k.x), k.y, k.c, r1(k.a)]), n: G.pops.map((n) => [r1(n.x), r1(n.y), n.t, r1(n.a)]) };
  r.pl.forEach((p, seat) => (G.over || !(P[p.tok].res && P[p.tok].res.writableLength > 8000)) && send(p.tok, { ...m, seat, away: r.pl.some((q) => !P[q.tok].res) }));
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
  const now = Date.now();
  for (const r of Object.values(R)) {
    if (!r.G) continue;
    // რეალური დროის მიხედვით 24 ნაბიჯი წამში
    const due = Math.floor((now - r.start) * 24 / 1000);
    if (due - r.done < 2 && !r.G.over) continue; // ზუსტად ყოველ 2 ნაბიჯზე ვაგზავნით
    if (r.G.over) continue;
    sim.G = r.G;
    let n = 0;
    while (r.done < due && !r.G.over && n++ < 6) {
      sim.api.tick(); r.done++;
      for (const u of r.G.units) if (!u.id) u.id = ++r.G.uid;
    }
    if (r.done < due) r.done = due;
    if (n) push(r);
  }
}, 20);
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
    if (target) { target.pl.push(me); p.room = target.id; newGame(target); push(target); }
    else {
      const id = Math.random().toString(36).slice(2, 7).toUpperCase();
      R[id] = { id, pl: [me], G: null }; p.room = id; send(tok, { t: 'wait', id });
    }
    return broadcast();
  }
  if (m.a === 'leave') return leave(tok);
  if (!r || !r.G) return;
  const G = r.G, i = r.pl.findIndex((q) => q.tok === tok);
  if (m.a === 'again' && G.over) { r.again.add(tok); if (r.again.size === 2) { newGame(r); push(r); } return; }
  if (G.over) return;
  if (m.a === 'surrender') { G.over = true; G.win = 1 - i; return push(r); }
  if (m.a === 'rel' || m.a === 'charge') {
    const s = G.sides[i];
    s.sel = Math.max(0, Math.min(SLOTS.length - 1, m.sel | 0));
    s.lane = Math.max(0, Math.min(7, m.lane | 0));
    sim.G = G;
    sim.api[m.a === 'rel' ? 'release' : 'charge'](i);
    for (const u of G.units) if (!u.id) u.id = ++G.uid;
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
    res.on('close', () => { if (p.res === res) { p.res = null; p.gone = Date.now(); } });
    const r = R[p.room];
    if (!r) send(tok, list()); else if (r.G) push(r); else send(tok, { t: 'wait', id: r.id });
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
  res.writeHead(404); res.end();
}).listen(PORT, () => console.log('შუბი და დროშა: http://localhost:' + PORT));
