'use strict';
// დომინო, ქსელური თამაში. სერვერი ამოწმებს ყველა სვლას და მოწინააღმდეგის ქვებს არავის უგზავნის
// (რაუნდის დასრულების შემდეგ გარდა).
const http = require('http'), fs = require('fs'), path = require('path');
const PORT = +process.env.PORT || 3000, GRACE = 30000, TURN_MS = 60000;
const EMO = ['👍', '😂', '😮', '😡', '🔥', '🤝'];
// თამაშის სახეობები. draw: ბაზრიდან აღება; sc: სვლისას ქულების სისტემა; end: რაუნდის დასრულების ქულები
const MODES = {
  block:   { draw: 0, sc: 0,    target: 50,  end: 'exact' },
  draw:    { draw: 1, sc: 0,    target: 50,  end: 'exact' },
  muggins: { draw: 1, sc: 5,    target: 100, end: 'r5' },
  ft:      { draw: 0, sc: 'ft', target: 61,  end: 'bonus', exact: 1 },
};
const P = {}, R = {};
let rid = 0;

const sum = (h) => h.reduce((s, t) => s + t[0] + t[1], 0);
const key = (t) => (t[0] == t[1] ? 100 + t[0] : t[0] + t[1]);
const best = (h) => Math.max(...h.map(key));
const r5 = (x) => Math.round(x / 5) * 5;
const clean = (x) => String(x || '').replace(/[<>&"'`]/g, '').trim().slice(0, 20) || 'მოთამაშე';
// ბოლოების ჯამი: ბოლოზე დადებული დუბლი ორივე ნახევრით ითვლება; ერთი ქვის შემთხვევაში ორივე მისი მხარე
const cnt = (C) => {
  if (!C.length) return 0;
  const L = C[0], R = C[C.length - 1];
  if (C.length == 1) return L[0] + L[1];
  return (L[0] == L[1] ? L[0] * 2 : L[0]) + (R[0] == R[1] ? R[1] * 2 : R[1]);
};
const gainOf = (cfg, n) => {
  if (n <= 0) return 0;
  if (cfg.sc == 5) return n % 5 == 0 ? n : 0;
  if (cfg.sc == 'ft') return (n % 3 == 0 ? n / 3 : 0) + (n % 5 == 0 ? n / 5 : 0);
  return 0;
};
const sides = (C, t) => {
  if (!C.length) return ['x'];
  const a = C[0][0], b = C[C.length - 1][1], s = [];
  if (t.includes(a) && !(C.length == 1 && a == b)) s.push('L');
  if (t.includes(b)) s.push('R');
  return s;
};
const canMove = (r, s) => r.H[s].some((t) => sides(r.C, t).length);
// ბაზრიდან აღება: მხოლოდ ბაზრიან რეჟიმებში და ბოლო ორი ქვა ბაზარში უნდა დარჩეს
const canDraw = (r) => MODES[r.mode].draw && r.Y.length > 2;
const online = (r, s) => { const t = r.seats[s], p = t && P[t]; return p && p.res ? 1 : 0; };
const send = (tok, m) => { const p = P[tok]; if (p && p.res) p.res.write('data:' + JSON.stringify(m) + '\n\n'); };

// ღია ოთახების სია; თითოეულ მოთამაშეს ეუბნება, რომელია მისი საკუთარი ოთახი
const bc = () => {
  const open = Object.values(R).filter((r) => !r.seats[1]);
  for (const k in P) send(k, { t: 'tables', l: open.map((r) => ({ id: r.id, host: r.names[0], mode: r.mode, mine: r.seats[0] === k })) });
};

const view = (r, s) => ({
  t: 'st', seat: s, names: r.names, hand: r.H[s], mode: r.mode, target: MODES[r.mode].target,
  oppN: r.H[1 - s].length, oppH: r.over ? r.H[1 - s] : null,
  yN: r.Y.length, C: r.C, nl: r.nl || 0, turn: r.turn, sc: r.sc, over: r.over, res: r.res, ready: r.ready, mw: r.mw,
  opOn: online(r, 1 - s),
  left: r.dl && !r.over ? Math.max(0, r.dl - Date.now()) : null,
});

// keep=1: მდგომარეობის გაგზავნა სვლის ტაიმერის გადატვირთვის გარეშე
const push = (r, keep) => {
  if (!keep) arm(r);
  r.seats.forEach((t, s) => t && send(t, view(r, s)));
};

// სვლის ტაიმერი: თუ მოთამაშე დროზე არ ითამაშებს, სერვერი თვითონ გააკეთებს სვლას
function arm(r) {
  clearTimeout(r.tm);
  r.dl = 0;
  if (r.over || !r.seats[1]) return;
  const ms = r.fast ? 1200 : TURN_MS;
  r.fast = 0;
  r.dl = Date.now() + ms;
  r.tm = setTimeout(() => auto(r), ms);
}
function auto(r) {
  if (R[r.id] !== r || r.over) return;
  const s = r.turn, h = r.H[s];
  const L = h.map((t, i) => [i, sides(r.C, t)]).filter((x) => x[1].length);
  if (L.length) {
    const [i, ss] = L[(Math.random() * L.length) | 0];
    turnOf(r, s, { t: 'play', i, side: ss[(Math.random() * ss.length) | 0] });
  } else if (canDraw(r)) { r.fast = 1; turnOf(r, s, { t: 'draw' }); }
  else turnOf(r, s, { t: 'pass' });
}

function deal(r) {
  const d = [];
  for (let a = 0; a <= 6; a++) for (let b = a; b <= 6; b++) d.push([a, b]);
  for (let i = d.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [d[i], d[j]] = [d[j], d[i]]; }
  r.H = [d.splice(0, 7), d.splice(0, 7)]; r.Y = d; r.C = []; r.nl = 0; r.passes = 0; r.over = 0; r.res = null; r.mw = null; r.ready = [0, 0];
  r.turn = r.last >= 0 ? r.last : best(r.H[0]) > best(r.H[1]) ? 0 : 1;
}
function finish(r, w, why) {
  const cfg = MODES[r.mode];
  r.over = 1;
  const a = sum(r.H[0]), b = sum(r.H[1]);
  let pts = 0;
  if (why == 'block') w = a < b ? 0 : b < a ? 1 : -1;
  if (w >= 0 && why != 'target') {
    const base = why == 'block' ? Math.abs(a - b) : (w ? a : b);
    pts = cfg.end == 'exact' ? base : cfg.end == 'r5' ? r5(base) : 1;
    if (cfg.exact && r.sc[w] + pts > cfg.target) pts = 0; // ზუსტად მიზნამდე: ზედმეტი არ ითვლება
  }
  if (w >= 0) { r.sc[w] += pts; r.last = w; if (r.sc[w] >= cfg.target) r.mw = w; }
  r.res = { w, pts, why, sums: [a, b] };
  push(r);
}
function turnOf(r, s, m) {
  if (r.over || r.turn != s) return;
  const h = r.H[s], cfg = MODES[r.mode];
  if (m.t == 'play') {
    const i = m.i;
    if (!Number.isInteger(i) || i < 0 || i >= h.length || !sides(r.C, h[i]).includes(m.side)) return;
    const t = h.splice(i, 1)[0], e = r.C.length ? [r.C[0][0], r.C[r.C.length - 1][1]] : null;
    if (!e) r.C.push(t);
    else if (m.side == 'L') { r.nl++; r.C.unshift(t[1] == e[0] ? t : [t[1], t[0]]); }
    else r.C.push(t[0] == e[1] ? t : [t[1], t[0]]);
    r.passes = 0;
    let g = gainOf(cfg, cnt(r.C));
    if (g && cfg.exact && r.sc[s] + g > cfg.target) g = 0;
    if (g) {
      r.sc[s] += g;
      r.seats.forEach((t2) => t2 && send(t2, { t: 'pts', s, pts: g }));
      if (r.sc[s] >= cfg.target) return finish(r, s, 'target');
    }
    if (!h.length) return finish(r, s, 'out');
    r.turn = 1 - s;
  } else if (m.t == 'draw') {
    if (canMove(r, s) || !canDraw(r)) return;
    h.push(r.Y.pop());
  } else if (m.t == 'pass') {
    if (canMove(r, s) || canDraw(r)) return;
    if (++r.passes >= 2) return finish(r, -1, 'block');
    r.turn = 1 - s;
  }
  push(r);
}
function leaveRoom(tok) {
  const p = P[tok], r = p && R[p.rid];
  if (!r) return p && (p.rid = 0);
  clearTimeout(r.tm);
  const o = r.seats.find((t) => t && t !== tok);
  o && send(o, { t: 'left' });
  delete R[r.id];
  r.seats.forEach((t) => t && P[t] && (P[t].rid = 0));
  bc();
}
function handle(tok, m) {
  const p = P[tok];
  if (!p || typeof m.t != 'string') return;
  if (m.t == 'create') {
    leaveRoom(tok);
    const mode = MODES[m.mode] ? m.mode : 'muggins';
    const r = (R[++rid] = { id: rid, mode, seats: [tok, null], names: [clean(m.un), ''], sc: [0, 0], last: -1 });
    p.rid = r.id;
    send(tok, { t: 'made' });
    return bc();
  }
  if (m.t == 'join') {
    const r = R[m.tid];
    if (!r || r.seats[1]) return send(tok, { t: 'nojoin' });
    if (r.seats[0] == tok) return;
    leaveRoom(tok);
    r.seats[1] = tok; r.names[1] = clean(m.un); p.rid = r.id;
    deal(r); push(r);
    return bc();
  }
  if (m.t == 'leave') return leaveRoom(tok);
  const r = R[p.rid];
  if (!r || !r.seats[1]) return;
  const s = r.seats.indexOf(tok);
  if (m.t == 'emo') {
    if (!EMO.includes(m.e) || Date.now() - (p.emoAt || 0) < 1500) return;
    p.emoAt = Date.now();
    return send(r.seats[1 - s], { t: 'emo', e: m.e });
  }
  if (m.t == 'next') {
    if (!r.over) return;
    r.ready[s] = 1;
    if (r.ready[0] && r.ready[1]) { if (r.mw != null) { r.sc = [0, 0]; r.last = -1; } deal(r); }
    return push(r);
  }
  turnOf(r, s, m);
}

http.createServer((q, res) => {
  const u = new URL(q.url, 'http://x');
  if (u.pathname == '/ev') {
    const tok = u.searchParams.get('tok') || '';
    if (!/^[\w-]{8,64}$/.test(tok)) { res.writeHead(400); return res.end(); }
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.write('retry: 2000\n\n');
    let p = P[tok];
    if (p) { clearTimeout(p.off); p.res && p.res.end(); } else p = P[tok] = { rid: 0 };
    p.res = res;
    const r = R[p.rid];
    send(tok, { t: 'hi' });
    bc();
    if (r && r.seats[1]) push(r, 1);
    else if (r) send(tok, { t: 'made' });
    const hb = setInterval(() => res.write(': hb\n\n'), 20000);
    // res 'close' (არა req): ახალ Node-ში req-ის 'close' მოთხოვნის დასრულებისას ირთვება, არა კავშირის გაწყვეტისას
    res.on('close', () => {
      clearInterval(hb);
      if (p.res === res) {
        p.res = null;
        const rr = R[p.rid];
        if (rr && rr.seats[1]) push(rr, 1); // მოწინააღმდეგე ხედავს, რომ კავშირი გაწყდა
        p.off = setTimeout(() => { if (!p.res) { leaveRoom(tok); delete P[tok]; } }, GRACE);
      }
    });
  } else if (u.pathname == '/api' && q.method == 'POST') {
    let b = '';
    q.on('data', (d) => { b += d; if (b.length > 1000) q.destroy(); }).on('end', () => {
      try { const m = JSON.parse(b); if (m && typeof m.id == 'string') handle(m.id, m); } catch (e) { console.error(e); }
      res.writeHead(204); res.end();
    });
  } else if (u.pathname == '/' || u.pathname == '/index.html') {
    fs.readFile(path.join(__dirname, 'index.html'), (e, buf) => {
      if (e) { res.writeHead(500); return res.end(); }
      res.writeHead(200, { 'Content-Type': 'text/html;charset=utf-8', 'Cache-Control': 'no-cache' });
      res.end(buf);
    });
  } else if (u.pathname == '/health') {
    res.writeHead(200, { 'Content-Type': 'text/plain' }); res.end('ok');
  } else { res.writeHead(404); res.end(); }
}).listen(PORT, '0.0.0.0', () => console.log('დომინო: http://localhost:' + PORT));
process.on('uncaughtException', (e) => console.error(e));
