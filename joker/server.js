// ჯოკერი — გაშვება: node server.js   (PORT გარემოს ცვლადით შეიძლება პორტის შეცვლა)
// 4 ადგილი: ადამიანები და/ან ბოტები. სერვერი არის ავტორიტეტი: ურევს, ამოწმებს ყველა სვლას
// და თამაშობს ბოტების (და გამოსულების / უმოქმედოების) მაგივრად. წესები და ბოტები: joker.js
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const J = require('./joker.js');

const PORT = +process.env.PORT || 3000;
const GRACE = +process.env.GRACE_MS || 30000; // რამდენ ხანს ელოდება დაკარგული კავშირის დაბრუნებას
const BOT_MS = +process.env.BOT_MS || 900; // ბოტის „ფიქრის“ დრო
const SHOW_MS = +process.env.SHOW_MS || 1500; // რამდენ ხანს ჩანს სრული ხელი მაგიდაზე
const NEXT_MS = +process.env.NEXT_MS || 6000; // ხელებს შორის პაუზა (შედეგის სანახავად)
const DEAL_MS = +process.env.DEAL_MS || 1200; // დარიგების ანიმაციის დრო
const TURN_MS = +process.env.TURN_MS || 35000; // ონლაინ ოთახში სვლის დრო; მერე ბოტი ითამაშებს მის მაგივრად
const MIME = { '.html': 'text/html;charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.mp3': 'audio/mpeg' };

const clean = (x) => String(x || '').replace(/[<>&"'`]/g, '').trim().slice(0, 20);
const rnd = (n) => Math.floor(Math.random() * n);
const BOT = 'BOT';
const P = {}, R = {}; // P: token -> { tok, res, rid, off, seen, sq };  R: ოთახები
let rid = 0, mseq = 0;
const isHuman = (t) => t && t !== BOT;
const isOff = (tok) => !(P[tok] && (P[tok].res || Date.now() - (P[tok].seen || 0) < 6000));
const humans = (r) => r.seats.filter(isHuman).length;
const send = (tok, m) => { const p = P[tok]; if (p && p.res) p.res.write('data:' + JSON.stringify(m) + '\n\n'); };

// ---------------------------------------------------------------- ოთახების სია
const list = () => Object.values(R).filter((r) => !r.priv && !r.M && r.seats.includes(null))
  .map((r) => ({ id: r.id, name: r.name, n: humans(r), max: 4, k: r.k, lock: r.pw ? 1 : 0 }));
const bc = () => { const l = list(); for (const k in P) send(k, { t: 'tables', l }); };
function removeRoom(r) {
  r.dead = true;
  if (r.M) clearTimeout(r.M.tm);
  delete R[r.id];
  r.seats.forEach((t) => isHuman(t) && P[t] && P[t].rid === r.id && (P[t].rid = 0));
  bc();
}

// ---------------------------------------------------------------- მდგომარეობა მოთამაშისთვის
// მოთამაშეს გადაეცემა მხოლოდ საკუთარი კარტი (9 კარტიან ხელზე — კოზირის ამრჩევს მხოლოდ პირველი 3)
function roomMsg(r, seat) {
  return { t: 'room', rid: r.id, v: r.v, name: r.name, names: r.names.slice(), seat, host: seat === 0, k: r.k, lock: r.pw ? 1 : 0 };
}
function view(r, seat) {
  const M = r.M, g = M.g;
  let hand = g.hands[seat].slice();
  if (g.phase === 'trump') hand = g.turn === seat ? J.sortH(hand.slice(0, 3)) : [];
  const play = M.phase === 'play' && g.phase === 'play' && g.turn === seat;
  const top = M.phase === 'over' ? Math.max(...M.tot) : 0;
  return {
    t: 'st', rid: r.id, v: r.v, mid: M.id, seat, name: r.name, names: r.names.slice(),
    bots: r.seats.map((t) => (t === BOT ? 1 : 0)), off: r.seats.map((t) => (isHuman(t) && isOff(t) ? 1 : 0)),
    k: r.k, solo: r.priv ? 1 : 0, phase: M.phase, ph: g.phase, i: M.i, hn: M.plan.length, p: M.plan[M.i].p,
    n: g.n, dealer: g.dealer, turn: g.turn, trump: g.trump, tcard: g.tcard, bids: g.bids.slice(), took: g.took.slice(),
    cnt: g.hands.map((h) => h.length), hand, legal: play ? J.legal(g, seat) : [],
    forb: g.phase === 'bid' && g.turn === seat ? J.forb(g, seat) : -1,
    trick: g.trick, ls: g.ls, win: g.win, tot: M.tot.slice(), hist: M.hist, last: M.last, plan: M.plan, chat: (r.chat || []).slice(-40),
    winners: M.phase === 'over' ? M.tot.map((x, i) => (x === top ? i : -1)).filter((i) => i >= 0) : [],
    left: M.dl ? Math.max(0, M.dl - Date.now()) : 0, tms: TURN_MS,
  };
}
const msgFor = (r, s) => (r.M ? view(r, s) : roomMsg(r, s));
const push = (r) => { r.v = (r.v || 0) + 1; r.seats.forEach((tok, s) => { if (isHuman(tok) && P[tok] && P[tok].rid === r.id) send(tok, msgFor(r, s)); }); };
// პასუხად /api-ზე და /state-ზე — SSE-ს რომ დაგვიანდეს, თამაში მაინც არ გაჭედავს
const mine = (tok) => {
  const p = P[tok], r = p && R[p.rid], s = r ? r.seats.indexOf(tok) : -1;
  return s >= 0 ? msgFor(r, s) : { t: 'hi', ing: false, l: list() };
};

// ---------------------------------------------------------------- მატჩი
function startMatch(r) {
  if (r.M) clearTimeout(r.M.tm);
  r.M = { id: ++mseq, plan: J.plan(r.k), i: 0, dealer: rnd(4), tot: [0, 0, 0, 0], fs: [], hist: [], phase: 'play', g: null, last: null, stage: 0, hold: 0, tm: null, dl: 0 };
  newDeal(r);
}
function newDeal(r) {
  const M = r.M, pl = M.plan[M.i];
  M.g = J.deal(pl.n, M.dealer);
  M.phase = 'play';
  M.last = null;
  M.hold = Date.now() + DEAL_MS;
  commit(r);
}
const commit = (r) => { after(r); push(r); }; // ჯერ ტაიმერი (რომ მის დროს view-ში მოხვდეს), მერე გაგზავნა

// მდგომარეობის შემდეგ: ვის რიგია? ბოტი / გამოსული ადამიანი ითამაშებს თვითონ, ონლაინ ადამიანს ტაიმერი ეძლევა
function after(r) {
  const M = r.M;
  if (!M || r.dead) return;
  const st = ++M.stage;
  clearTimeout(M.tm);
  M.dl = 0;
  const go = (ms, f) => { M.tm = setTimeout(() => { if (!r.dead && r.M === M && M.stage === st) f(); }, Math.max(ms, M.hold - Date.now())); };
  if (M.phase === 'over') return;
  if (M.phase === 'handover') return go(NEXT_MS, () => nextDeal(r));
  const g = M.g;
  if (g.phase === 'show') return go(SHOW_MS, () => collect(r));
  const s = g.turn, tok = r.seats[s];
  if (tok === BOT || isOff(tok)) return go(BOT_MS + rnd(500), () => botAct(r, s));
  if (!r.priv) { M.dl = Math.max(Date.now() + TURN_MS, M.hold + TURN_MS); go(TURN_MS, () => botAct(r, s)); }
}
function botAct(r, s) {
  const M = r.M, g = M.g;
  if (!M || M.phase !== 'play' || g.turn !== s) return;
  if (g.phase === 'trump') return doTrump(r, s, J.botTrump(g, s));
  if (g.phase === 'bid') return doBid(r, s, J.botBid(g, s));
  if (g.phase === 'play') {
    let a;
    try { a = J.botPlay(g, s); } catch (e) { console.error(e); }
    if (a && doPlay(r, s, a.c, a.jm, a.js)) return;
    const c = J.legal(g, s)[0]; // სარეზერვო: ნებისმიერი ნებადართული კარტი
    doPlay(r, s, c, 'h', 0);
  }
}
function doTrump(r, s, t) {
  const g = r.M.g;
  if (r.M.phase !== 'play' || g.phase !== 'trump' || g.turn !== s || !Number.isInteger(t) || t < -1 || t > 3) return false;
  g.trump = t;
  g.phase = 'bid';
  g.hands.forEach(J.sortH); // დანარჩენი კარტიც „იხსნება“
  commit(r);
  return true;
}
function doBid(r, s, b) {
  const g = r.M.g;
  if (r.M.phase !== 'play' || g.phase !== 'bid' || g.turn !== s || !Number.isInteger(b) || b < 0 || b > g.n || b === J.forb(g, s)) return false;
  g.bids[s] = b;
  if (g.bids.every((x) => x >= 0)) { g.phase = 'play'; g.turn = (g.dealer + 1) % 4; } else g.turn = (s + 1) % 4;
  commit(r);
  return true;
}
function doPlay(r, s, c, jm, js) {
  const M = r.M, g = M.g;
  if (M.phase !== 'play' || !Number.isInteger(c)) return false;
  if (!J.playCard(g, s, c, jm === 'l' ? 'l' : 'h', Number.isInteger(js) ? js : -1)) return false;
  commit(r);
  return true;
}
function collect(r) {
  const M = r.M, g = M.g;
  if (M.phase !== 'play' || g.phase !== 'show') return;
  const w = g.win;
  g.took[w]++;
  g.last = { trick: g.trick.slice(), win: w };
  g.trick = []; g.ls = -1; g.win = -1;
  if (!g.hands[0].length) { g.phase = 'done'; g.turn = -1; return endDeal(r); }
  g.phase = 'play'; g.turn = w;
  commit(r);
}
// ხელის დასრულება: ქულები + ფულკის პრემია (ყველა დაკვეთა შეასრულა → ემატება საუკეთესო ხელის ქულა)
function endDeal(r) {
  const M = r.M, g = M.g, pl = M.plan[M.i];
  const pts = [0, 1, 2, 3].map((i) => J.score(g.bids[i], g.took[i]));
  M.tot = M.tot.map((x, i) => x + pts[i]);
  const f = M.fs[pl.p] || (M.fs[pl.p] = { ok: [1, 1, 1, 1], best: [-1e9, -1e9, -1e9, -1e9] });
  for (let i = 0; i < 4; i++) { if (g.bids[i] !== g.took[i]) f.ok[i] = 0; f.best[i] = Math.max(f.best[i], pts[i]); }
  const row = { n: g.n, p: pl.p, dealer: g.dealer, trump: g.trump, tcard: g.tcard, bids: g.bids.slice(), took: g.took.slice(), pts };
  M.hist.push(row);
  M.last = row;
  const pEnd = M.i + 1 >= M.plan.length || M.plan[M.i + 1].p !== pl.p;
  if (pEnd) {
    const bonus = [0, 1, 2, 3].map((i) => (f.ok[i] ? f.best[i] : 0));
    M.tot = M.tot.map((x, i) => x + bonus[i]);
    M.hist.push({ bonus, p: pl.p });
  }
  if (M.i + 1 >= M.plan.length) M.phase = 'over'; else M.phase = 'handover';
  commit(r);
}
function nextDeal(r) {
  const M = r.M;
  if (M.phase !== 'handover') return;
  M.i++;
  M.dealer = (M.dealer + 1) % 4;
  newDeal(r);
}

// ---------------------------------------------------------------- ოთახები
function begin(r) { // ცარიელ ადგილებს ბოტები იკავებენ და თამაში იწყება
  r.seats.forEach((t, i) => { if (!t) { r.seats[i] = BOT; r.names[i] = 'ბოტი ' + i; } });
  startMatch(r);
}
function leave(tok) {
  const pl = P[tok], r = pl && R[pl.rid];
  if (pl) pl.rid = 0;
  if (!r) return;
  const s = r.seats.indexOf(tok);
  if (s < 0) return;
  if (!r.M) { // მაგიდა ჯერ არ დაწყებულა
    if (s === 0) { r.seats.forEach((t) => isHuman(t) && t !== tok && send(t, { t: 'closed' })); return removeRoom(r); }
    r.seats[s] = null; r.names[s] = '';
    push(r);
    return bc();
  }
  r.seats[s] = BOT; r.names[s] = 'ბოტი'; // დაწყებულ თამაშში მის ადგილს ბოტი იკავებს
  if (!humans(r)) return removeRoom(r);
  commit(r);
  bc();
}
function handle(tok, m) {
  const pl = P[tok];
  if (!pl) return;
  pl.seen = Date.now();
  if (m.sq) { // განმეორებით გაგზავნილი ბრძანება (retry) ორჯერ არ შესრულდეს
    pl.sq = pl.sq || [];
    if (pl.sq.includes(m.sq)) return;
    pl.sq.push(m.sq); if (pl.sq.length > 40) pl.sq.shift();
  }
  const r = R[pl.rid];
  if (m.t === 'create' || m.t === 'solo') {
    if (r) leave(tok);
    const solo = m.t === 'solo', un = clean(m.un) || 'მოთამაშე', k = [1, 2, 3, 4].includes(+m.k) ? +m.k : 2;
    const room = (R[++rid] = {
      id: rid, name: clean(m.name) || un, pw: solo ? '' : String(m.pw || '').slice(0, 12), priv: solo ? 1 : 0, k, v: 0,
      seats: [tok, solo ? BOT : null, solo ? BOT : null, solo ? BOT : null],
      names: [un, solo ? 'ბოტი 1' : '', solo ? 'ბოტი 2' : '', solo ? 'ბოტი 3' : ''], M: null, dead: false,
    });
    pl.rid = room.id;
    if (solo) startMatch(room); else push(room);
    return bc();
  }
  if (m.t === 'join') {
    const t = R[m.tid], si = t && !t.M && !t.priv ? t.seats.indexOf(null) : -1;
    if (si < 0) return send(tok, { t: 'nojoin' });
    if (t.seats.includes(tok)) return;
    if (t.pw && String(m.pw || '') !== t.pw) return send(tok, { t: 'badpw' });
    if (r) leave(tok);
    t.seats[si] = tok; t.names[si] = clean(m.un) || 'მოთამაშე'; pl.rid = t.id;
    if (t.seats.includes(null)) push(t); else begin(t);
    return bc();
  }
  if (m.t === 'leave') return leave(tok);
  if (!r) return;
  if (m.t === 'chat') { // ჩატი: მხოლოდ ოთახში მჯდომებს, სიხშირის შეზღუდვით
    const s = r.seats.indexOf(tok), x = String(m.x || '').replace(/[<>]/g, '').trim().slice(0, 140);
    if (s < 0 || !x || Date.now() - (pl.ct || 0) < 600) return;
    pl.ct = Date.now();
    (r.chat = r.chat || []).push({ s, x });
    if (r.chat.length > 60) r.chat.shift();
    return push(r);
  }
  if (m.t === 'go') { if (!r.M && r.seats[0] === tok) { begin(r); bc(); } return; }
  if (!r.M) return;
  const s = r.seats.indexOf(tok);
  if (s < 0) return;
  switch (m.t) {
    case 'trump': return doTrump(r, s, +m.s);
    case 'bid': return doBid(r, s, +m.b);
    case 'play': return doPlay(r, s, +m.c, m.jm, +m.js);
    case 'again': if (r.M.phase === 'over') startMatch(r); return;
  }
}
// კავშირი გაწყდა: ადგილი ინახება GRACE მილიწამს, მერე ბოტი იკავებს
function dropped(tok) {
  const p = P[tok];
  if (!p) return;
  clearTimeout(p.off);
  const chk = () => {
    if (p.res || Date.now() - (p.seen || 0) < GRACE - 2000) { p.off = setTimeout(chk, 3000); return; }
    leave(tok); delete P[tok]; bc();
  };
  p.off = setTimeout(chk, GRACE);
  const r = R[p.rid]; if (r) push(r); // დანარჩენებს ეჩვენებათ „კავშირი გაწყდა“
}

// ---------------------------------------------------------------- HTTP
const server = http.createServer((q, r) => {
  const u = new URL(q.url, 'http://x');
  r.setHeader('Access-Control-Allow-Origin', '*');
  if (u.pathname === '/ev') {
    const tok = u.searchParams.get('tok') || '';
    if (!/^[\w-]{8,64}$/.test(tok)) { r.writeHead(400); return r.end(); }
    r.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    let p = P[tok];
    if (p) { clearTimeout(p.off); p.res && p.res.end(); } else p = P[tok] = { tok, rid: 0 };
    p.res = r; p.seen = Date.now();
    r.write('retry: 1000\n\n');
    const room = R[p.rid];
    send(tok, { t: 'hi', ing: !!room });
    bc();
    if (room) { const s = room.seats.indexOf(tok); if (s >= 0) send(tok, msgFor(room, s)); }
    const hb = setInterval(() => { p.seen = Date.now(); r.write(': hb\n\n'); }, 10000);
    q.on('close', () => { clearInterval(hb); if (p.res === r) { p.res = null; dropped(tok); } });
  } else if (u.pathname === '/state') {
    const tok = u.searchParams.get('tok') || '';
    if (!/^[\w-]{8,64}$/.test(tok)) { r.writeHead(400); return r.end(); }
    let p = P[tok];
    if (!p) { p = P[tok] = { tok, rid: 0 }; p.seen = Date.now(); dropped(tok); }
    p.seen = Date.now();
    r.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    r.end(JSON.stringify(mine(tok)));
  } else if (u.pathname === '/api' && q.method === 'POST') {
    let b = '';
    q.on('data', (d) => { b += d; if (b.length > 2000) q.destroy(); }).on('end', () => {
      let id = '';
      try {
        const m = JSON.parse(b); id = String(m.id || '');
        if (/^[\w-]{8,64}$/.test(id)) { if (!P[id]) { P[id] = { tok: id, rid: 0 }; dropped(id); } handle(id, m); }
      } catch (e) { console.error(e); }
      r.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      r.end(JSON.stringify(P[id] ? mine(id) : { t: 'hi', ing: false, l: list() }));
    });
  } else if (u.pathname === '/health') { r.writeHead(200); r.end('ok'); }
  else {
    let rel;
    try { rel = decodeURIComponent(u.pathname); } catch (e) { r.writeHead(400); return r.end(); }
    const f = path.join(__dirname, rel === '/' ? 'index.html' : rel), ct = MIME[path.extname(f).toLowerCase()];
    if (!ct || !f.startsWith(__dirname + path.sep)) { r.writeHead(404); return r.end(); }
    fs.readFile(f, (e, buf) => {
      if (e) { r.writeHead(404); return r.end(); }
      r.writeHead(200, { 'Content-Type': ct, 'Cache-Control': 'no-cache' }); r.end(buf);
    });
  }
});
server.keepAliveTimeout = 0; server.requestTimeout = 0; server.headersTimeout = 0; // ჰაბის პროქსის ძველ სოკეტებზე არ გაუფუჭდეს მოთხოვნა
if (require.main === module)
  server.listen(PORT, '0.0.0.0', () => {
    console.log('ჯოკერი — სერვერი გაშვებულია');
    console.log('  ამ კომპიუტერზე:  http://localhost:' + PORT);
    for (const list of Object.values(os.networkInterfaces())) for (const a of list || []) if (a.family === 'IPv4' && !a.internal) console.log('  ლოკალურ ქსელში:  http://' + a.address + ':' + PORT);
  });
process.on('uncaughtException', (e) => console.error(e));
module.exports = { server };
