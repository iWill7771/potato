// ჩაძირობანა — გაშვება: node server.js   (PORT გარემოს ცვლადით შეიძლება პორტის შეცვლა)
// სერვერი არის ავტორიტეტი: ინახავს ორივე ფლოტს, ამოწმებს სროლებს და თამაშობს ბოტის მაგივრად.
// წესები: 10×10, ფლოტი 1×4 + 2×3 + 3×2 + 4×1, გემები ერთმანეთს არ ეხება (დიაგონალითაც), დარტყმის შემდეგ ისევ შენ ისვრი.
const http = require('http'),
  fs = require('fs'),
  os = require('os'),
  path = require('path');
const PORT = +process.env.PORT || 3000;
const GRACE = +process.env.GRACE_MS || 30000;
const BOT_MS = +process.env.BOT_MS || 750;
const LENS = [4, 3, 3, 2, 2, 2, 1, 1, 1, 1];
const BOT = 'BOT';
const MIME = { '.html': 'text/html;charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.mp3': 'audio/mpeg' };
const clean = (x) => String(x || '').replace(/[<>&"'`]/g, '').trim().slice(0, 20);
const rnd = (n) => Math.floor(Math.random() * n);
const P = {}, // token -> { res, rid, off }
  R = {}; // id -> ოთახი
let rid = 0,
  gid = 0;
const send = (tok, m) => {
  const p = P[tok];
  if (p && p.res) p.res.write('data:' + JSON.stringify(m) + '\n\n');
};
const isH = (t) => t && t !== BOT;
const bc = () => {
  const l = Object.values(R)
    .filter((r) => !r.seats[1] && !r.priv)
    .map((r) => ({ id: r.id, name: r.name, host: r.names[0], lock: r.pw ? 1 : 0 }));
  for (const k in P) send(k, { t: 'tables', l });
};

// ---------------------------------------------------------------- გეომეტრია
const nb8 = (i) => {
  const r = (i / 10) | 0,
    c = i % 10,
    o = [];
  for (let dr = -1; dr <= 1; dr++)
    for (let dc = -1; dc <= 1; dc++) {
      const y = r + dr,
        x = c + dc;
      if ((dr || dc) && y >= 0 && y < 10 && x >= 0 && x < 10) o.push(y * 10 + x);
    }
  return o;
};
// კლიენტის ფლოტის შემოწმება: 10 გემი სწორი ზომებით, სწორი ხაზი, ერთმანეთს არ ეხება
function validFleet(ships) {
  if (!Array.isArray(ships) || ships.length !== 10) return null;
  if (ships.map((s) => (Array.isArray(s) ? s.length : 0)).sort((a, b) => b - a).join() !== LENS.join()) return null;
  const own = new Array(100).fill(-1),
    out = [];
  for (let k = 0; k < 10; k++) {
    const s = ships[k];
    if (!s.every((i) => Number.isInteger(i) && i >= 0 && i < 100)) return null;
    const c = s.slice().sort((a, b) => a - b),
      h = c.every((v, j) => !j || v === c[j - 1] + 1),
      v = c.every((x, j) => !j || x === c[j - 1] + 10);
    if (!h && !v) return null;
    if (h && c.length > 1 && (c[0] % 10) + c.length > 10) return null;
    for (const i of c) {
      if (own[i] !== -1) return null;
      own[i] = k;
    }
    out.push({ cells: c, hit: 0 });
  }
  for (let i = 0; i < 100; i++) if (own[i] >= 0) for (const j of nb8(i)) if (own[j] >= 0 && own[j] !== own[i]) return null;
  return { ships: out, own };
}
function randomFleet() {
  for (;;) {
    const own = new Array(100).fill(-1),
      ships = [];
    let ok = true;
    for (const L of LENS) {
      let placed = false;
      for (let t = 0; t < 300 && !placed; t++) {
        const h = Math.random() < 0.5,
          r = rnd(h ? 10 : 11 - L),
          c = rnd(h ? 11 - L : 10);
        const cells = Array.from({ length: L }, (_, k) => (h ? r * 10 + c + k : (r + k) * 10 + c));
        if (cells.some((i) => own[i] >= 0 || nb8(i).some((j) => own[j] >= 0))) continue;
        cells.forEach((i) => (own[i] = ships.length));
        ships.push({ cells, hit: 0 });
        placed = true;
      }
      if (!placed) {
        ok = false;
        break;
      }
    }
    if (ok) return { ships, own };
  }
}

// ---------------------------------------------------------------- ბოტი
// K: 0 უცნობი, 1 ცდომა, 2 დარტყმა (გემი ჯერ ცოცხალია), 3 ჩაძირული
function botPick(lv, K, left) {
  const unk = [];
  for (let i = 0; i < 100; i++) if (K[i] === 0) unk.push(i);
  const hits = [];
  for (let i = 0; i < 100; i++) if (K[i] === 2) hits.push(i);
  const n4 = (i) => [i - 10, i + 10, i % 10 ? i - 1 : -1, i % 10 < 9 ? i + 1 : -1].filter((j) => j >= 0 && j < 100 && K[j] === 0);
  const pick = (a) => a[rnd(a.length)];
  if (lv === 0) {
    if (hits.length && Math.random() < 0.3) {
      const c = hits.flatMap(n4);
      if (c.length) return pick(c);
    }
    return pick(unk);
  }
  if (lv === 1) {
    if (hits.length) {
      // ორი დარტყმა ერთ ხაზზე — ვაგრძელებთ ხაზს
      const ext = [];
      for (const h of hits)
        for (const d of [1, 10])
          if (K[h + d] === 2 && (d === 10 || h % 10 < 9))
            for (const e of [h - d, h + 2 * d]) if (e >= 0 && e < 100 && K[e] === 0 && (d === 10 || ((e / 10) | 0) === ((h / 10) | 0))) ext.push(e);
      if (ext.length) return pick(ext);
      const a = hits.flatMap(n4);
      if (a.length) return pick(a);
    }
    const par = unk.filter((i) => (((i / 10) | 0) + (i % 10)) % 2 === 0);
    return pick(par.length ? par : unk);
  }
  // რთული: ალბათობის რუკა — ყველა შესაძლო განლაგება დარჩენილი გემებისთვის
  const W = new Float64Array(100);
  for (const L of left)
    for (const h of [true, false])
      for (let r = 0; r < (h ? 10 : 11 - L); r++)
        for (let c = 0; c < (h ? 11 - L : 10); c++) {
          const cells = Array.from({ length: L }, (_, k) => (h ? r * 10 + c + k : (r + k) * 10 + c));
          if (cells.some((i) => K[i] === 1 || K[i] === 3)) continue;
          const hc = cells.filter((i) => K[i] === 2).length;
          if (hits.length && !hc) continue;
          const w = hc ? Math.pow(30, hc) : 1;
          for (const i of cells) if (K[i] === 0) W[i] += w;
        }
  let best = -1,
    bw = -1;
  for (const i of unk) {
    const w = W[i] + Math.random() * 0.01;
    if (w > bw) {
      bw = w;
      best = i;
    }
  }
  return best >= 0 ? best : pick(unk);
}

// ---------------------------------------------------------------- თამაში
function newGame(r) {
  r.G = { id: ++gid, fl: [null, r.seats[1] === BOT ? randomFleet() : null], fire: [new Uint8Array(100), new Uint8Array(100)], sunk: [[], []], turn: -1, winner: -1, why: null };
  r.phase = 'place';
  r.ready = [false, r.seats[1] === BOT];
  r.stage = (r.stage || 0) + 1;
}
function view(r, s, ev) {
  const G = r.G,
    o = 1 - s;
  return {
    t: 'st',
    seat: s,
    gid: G.id,
    phase: r.phase,
    turn: G.turn,
    ready: r.ready,
    my: G.fl[s] ? G.fl[s].ships.map((x) => x.cells) : null,
    inc: Array.from(G.fire[s]),
    out: Array.from(G.fire[o]),
    sunk: G.sunk[o].map((k) => G.fl[o].ships[k].cells),
    mine: G.sunk[s].length, // რამდენი ჩემი გემი ჩაიძირა
    winner: G.winner,
    why: G.why,
    reveal: r.phase === 'over' && G.fl[o] ? G.fl[o].ships.map((x) => x.cells) : null,
    ev: ev || [],
  };
}
const push = (r, ev) => r.seats.forEach((t, s) => isH(t) && send(t, view(r, s, ev)));
function after(r) {
  const st = ++r.stage;
  if (r.phase === 'play' && r.seats[r.G.turn] === BOT)
    setTimeout(() => {
      if (!r.dead && r.stage === st && r.phase === 'play') botFire(r);
    }, BOT_MS + rnd(450));
}
function botFire(r) {
  const G = r.G,
    K = new Uint8Array(100),
    left = [];
  for (let i = 0; i < 100; i++) K[i] = G.fire[0][i];
  G.fl[0].ships.forEach((sh, k) => {
    if (G.sunk[0].includes(k)) sh.cells.forEach((i) => (K[i] = 3));
    else left.push(sh.cells.length);
  });
  fire(r, 1, botPick(r.bot | 0, K, left));
}
function fire(r, s, cell) {
  const G = r.G,
    o = 1 - s;
  if (r.phase !== 'play' || G.turn !== s || !Number.isInteger(cell) || cell < 0 || cell > 99 || G.fire[o][cell]) return;
  const F = G.fl[o],
    k = F.own[cell];
  let res = 'miss',
    halo = [];
  if (k < 0) {
    G.fire[o][cell] = 1;
    G.turn = o;
  } else {
    G.fire[o][cell] = 2;
    const sh = F.ships[k];
    sh.hit++;
    res = 'hit';
    if (sh.hit === sh.cells.length) {
      res = 'sunk';
      G.sunk[o].push(k);
      for (const c of sh.cells) for (const j of nb8(c)) if (!G.fire[o][j]) (G.fire[o][j] = 1), halo.push(j);
      if (G.sunk[o].length === 10) {
        G.winner = s;
        G.why = 'win';
        r.phase = 'over';
      }
    }
  }
  push(r, [{ k: 'shot', s, cell, res, halo }]);
  after(r);
}
function leaveRoom(tok) {
  const r = R[P[tok].rid];
  if (!r) return (P[tok].rid = 0);
  const o = r.seats[1 - r.seats.indexOf(tok)];
  if (isH(o)) send(o, r.phase === 'over' || !r.seats[1] ? { t: 'left' } : { t: 'dc', why: 'left' });
  removeRoom(r);
}
function removeRoom(r) {
  r.dead = true;
  delete R[r.id];
  r.seats.forEach((t) => isH(t) && P[t] && P[t].rid === r.id && (P[t].rid = 0));
  bc();
}
function enter(r, tok, seat) {
  send(tok, { t: 'go', seat, names: r.names, bot: r.bot });
  send(tok, view(r, seat, []));
}
function handle(tok, m) {
  const p = P[tok];
  if (!p) return;
  const r = R[p.rid];
  if (m.t === 'create' || m.t === 'bot') {
    if (r) leaveRoom(tok);
    const un = clean(m.un) || 'მოთამაშე',
      isBot = m.t === 'bot';
    const room = (R[++rid] = { id: rid, name: clean(m.name) || un, pw: isBot ? '' : String(m.pw || '').slice(0, 12), priv: isBot ? 1 : 0, seats: [tok, isBot ? BOT : null], names: [un, isBot ? '' : ''], bot: isBot ? Math.max(0, Math.min(2, +m.lv | 0)) : null, dead: false });
    p.rid = room.id;
    if (isBot) {
      newGame(room);
      enter(room, tok, 0);
    } else send(tok, { t: 'made', tid: room.id });
    return bc();
  }
  if (m.t === 'join') {
    const jt = R[m.tid];
    if (!jt || jt.seats[1]) return send(tok, { t: 'nojoin' });
    if (jt.seats[0] === tok) return;
    if (jt.pw && String(m.pw || '') !== jt.pw) return send(tok, { t: 'badpw' });
    if (r) leaveRoom(tok);
    jt.seats[1] = tok;
    jt.names[1] = clean(m.un) || 'მოთამაშე';
    p.rid = jt.id;
    newGame(jt);
    enter(jt, jt.seats[0], 0);
    enter(jt, tok, 1);
    return bc();
  }
  if (m.t === 'leave') return r && leaveRoom(tok);
  if (!r || !r.G || !r.seats[1]) return;
  const s = r.seats.indexOf(tok),
    G = r.G,
    o = r.seats[1 - s];
  switch (m.t) {
    case 'fleet': {
      if (r.phase !== 'place' || r.ready[s]) return;
      const F = validFleet(m.ships);
      if (!F) return send(tok, { t: 'badfleet' });
      G.fl[s] = F;
      r.ready[s] = true;
      if (r.ready[0] && r.ready[1]) {
        r.phase = 'play';
        G.turn = rnd(2);
      }
      push(r, []);
      return after(r);
    }
    case 'fire':
      return fire(r, s, m.cell);
    case 'sf':
      if (r.phase === 'over') return;
      r.phase = 'over';
      G.winner = 1 - s;
      G.why = 'sf' + s;
      return push(r, []), after(r);
    case 'rq':
      if (r.phase !== 'over') return;
      if (o === BOT) return newGame(r), push(r, []);
      return send(o, { t: 'rq' });
    case 'rn':
      return isH(o) && send(o, { t: 'rn' });
    case 'ra':
      if (r.phase !== 'over' || !isH(o)) return;
      send(o, { t: 'ra' });
      newGame(r);
      return push(r, []);
  }
}
function dropped(tok) {
  const p = P[tok];
  if (!p) return;
  const r = R[p.rid];
  if (!r) return void delete P[tok];
  const live = () => !!(r.seats[1] && r.phase !== 'over');
  p.off = setTimeout(() => {
    if (R[r.id] === r) {
      const o = r.seats[1 - r.seats.indexOf(tok)];
      if (isH(o)) send(o, live() ? { t: 'dc' } : { t: 'left' });
      removeRoom(r);
    }
    delete P[tok];
  }, live() ? GRACE : 15000);
}

const server = http.createServer((q, r) => {
  const u = new URL(q.url, 'http://x');
  r.setHeader('Access-Control-Allow-Origin', '*');
  if (u.pathname === '/ev') {
    const tok = u.searchParams.get('tok') || '';
    if (!/^[\w-]{8,64}$/.test(tok)) {
      r.writeHead(400);
      return r.end();
    }
    r.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    let p = P[tok];
    if (p) {
      clearTimeout(p.off);
      p.res && p.res.end();
    } else p = P[tok] = { tok, rid: 0 };
    p.res = r;
    const room = R[p.rid],
      ing = !!(room && room.seats[1] && room.G);
    send(tok, { t: 'hi', ing });
    bc();
    if (ing) enter(room, tok, room.seats.indexOf(tok));
    else if (room) send(tok, { t: 'made', tid: room.id });
    const hb = setInterval(() => r.write(': hb\n\n'), 20000);
    q.on('close', () => {
      clearInterval(hb);
      if (p.res === r) {
        p.res = null;
        dropped(tok);
      }
    });
  } else if (u.pathname === '/api' && q.method === 'POST') {
    let b = '';
    q.on('data', (d) => {
      b += d;
      if (b.length > 4000) q.destroy();
    }).on('end', () => {
      try {
        const m = JSON.parse(b);
        if (typeof m.id === 'string') handle(m.id, { ...m, un: m.un });
      } catch (e) {
        console.error(e);
      }
      r.writeHead(204);
      r.end();
    });
  } else if (u.pathname === '/health') {
    r.writeHead(200);
    r.end('ok');
  } else {
    let rel;
    try {
      rel = decodeURIComponent(u.pathname);
    } catch (e) {
      r.writeHead(400);
      return r.end();
    }
    const f = path.join(__dirname, rel === '/' ? 'index.html' : rel),
      ct = MIME[path.extname(f).toLowerCase()];
    if (!ct || !f.startsWith(__dirname + path.sep)) {
      r.writeHead(404);
      return r.end();
    }
    fs.readFile(f, (e, buf) => {
      if (e) {
        r.writeHead(404);
        return r.end();
      }
      r.writeHead(200, { 'Content-Type': ct, 'Cache-Control': 'no-cache' });
      r.end(buf);
    });
  }
});
if (require.main === module)
  server.listen(PORT, '0.0.0.0', () => {
    console.log('ჩაძირობანა — სერვერი გაშვებულია');
    console.log('  ამ კომპიუტერზე:  http://localhost:' + PORT);
    for (const list of Object.values(os.networkInterfaces())) for (const a of list || []) if (a.family === 'IPv4' && !a.internal) console.log('  ლოკალურ ქსელში:  http://' + a.address + ':' + PORT);
  });
process.on('uncaughtException', (e) => console.error(e));
module.exports = { server, validFleet, randomFleet, botPick };
