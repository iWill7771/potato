// ბლექჯეკი — გაშვება: node server.js   (PORT გარემოს ცვლადით შეიძლება პორტის შეცვლა)
// სერვერი არის ავტორიტეტი: ინახავს ქარხანას (6 დასტა), ამოწმებს ყველა მოქმედებას და თამაშობს დილერის მაგივრად.
// წესები: დილერი ჩერდება ყველა 17-ზე, ბლექჯეკი იხდის 3:2, ფსონი ნებისმიერია (მინ. 10, მაქს. შენი ჟეტონები); გაორმაგება პირველ ორ კარტზე, გაყოფა (სულ 4 ხელამდე),
// გაყოფილ ტუზებზე თითო კარტია; გაყოფილი 21 ბლექჯეკად არ ითვლება. დილერი ბლექჯეკს ამოწმებს დარიგებისთანავე.
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const PORT = +process.env.PORT || 3000;
const GRACE = +process.env.GRACE_MS || 30000;
const START = 1000, MINB = 10, SEATS = 5, DECKS = 6;
const BET_MS = 20000, TURN_MS = 25000, DEAL_MS = +process.env.DEAL_MS || 650, NEXT_MS = +process.env.NEXT_MS || 7000;
const AMTS = [10, 20, 50, 100, 500, 1000];
const MIME = { '.html': 'text/html;charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.mp3': 'audio/mpeg' };
const clean = (x) => String(x || '').replace(/[<>&"'`]/g, '').trim().slice(0, 20);
const rnd = (n) => Math.floor(Math.random() * n);
const P = {}, R = {}, bank = {}; // P: token -> {res, rid, off}; R: მაგიდები; bank: token -> ჟეტონები
let rid = 0;
const send = (tok, m) => { const p = P[tok]; if (p && p.res) p.res.write('data:' + JSON.stringify(m) + '\n\n'); };

// ---------------------------------------------------------------- კარტები
// კარტი 0..51: rank = c % 13 (0 = ტუზი, 9..12 = 10, ვალეტი, ქალი, მეფე), suit = c / 13
const val = (c) => { const r = c % 13; return r === 0 ? 11 : r > 9 ? 10 : r + 1; };
function score(cs) { let s = 0, a = 0; for (const c of cs) { s += val(c); if (c % 13 === 0) a++; } while (s > 21 && a) { s -= 10; a--; } return s; }
const isBJ = (h) => !h.split && h.cards.length === 2 && score(h.cards) === 21;
const makeShoe = () => { const s = []; for (let d = 0; d < DECKS; d++) for (let c = 0; c < 52; c++) s.push(c); for (let i = s.length - 1; i > 0; i--) { const j = rnd(i + 1); [s[i], s[j]] = [s[j], s[i]]; } return s; };
const mkHand = (bet) => ({ cards: [], bet, done: false, split: false, res: null, pay: 0 });

// ---------------------------------------------------------------- მაგიდა
function setT(r, ms, fn) { clearTimeout(r.timer); r.dl = Date.now() + ms; r.tot = ms; r.timer = setTimeout(() => { r.timer = null; if (!r.dead) fn(); }, ms); }
function clearT(r) { clearTimeout(r.timer); r.timer = null; r.dl = 0; }
function view(r, me) {
  const hid = (i) => i === 1 && r.hide;
  return {
    t: 'st', v: r.v, id: r.id, name: r.name, phase: r.phase, you: r.seats.indexOf(me), min: MINB, msg: r.msg,
    turn: r.turn, left: r.timer ? Math.max(0, r.dl - Date.now()) : 0, tot: r.tot || 1,
    dealer: { cards: r.dealer.map((c, i) => (hid(i) ? -1 : c)) },
    seats: r.seats.map((p) => ({
      name: p.name, chips: p.chips, bet: p.bet, rdy: p.rdy, last: p.last, gone: p.gone, off: !(P[p.tok] && (P[p.tok].res || Date.now() - (P[p.tok].seen || 0) < 6000)),
      hands: p.hands.map((h) => ({ cards: h.cards, bet: h.bet, done: h.done, split: h.split, res: h.res, pay: h.pay })),
    })),
  };
}
const push = (r) => { r.v = (r.v || 0) + 1; for (const p of r.seats) if (!p.gone && P[p.tok] && P[p.tok].rid === r.id) send(p.tok, view(r, p)); };
const list = () => Object.values(R).filter((r) => !r.priv && r.seats.filter((p) => !p.gone).length < SEATS)
  .map((r) => ({ id: r.id, name: r.name, n: r.seats.filter((p) => !p.gone).length, max: SEATS, lock: r.pw ? 1 : 0 }));
const bc = () => { const l = list(); for (const k in P) send(k, { t: 'tables', l }); };
function removeTable(r) { r.dead = true; clearT(r); delete R[r.id]; for (const p of r.seats) if (P[p.tok] && P[p.tok].rid === r.id) P[p.tok].rid = 0; bc(); }

// მოთამაშის მიმდინარე მდგომარეობა (პასუხად /api-ზე და /state-ზე — SSE-ს რომ დაგვიანდეს, თამაში მაინც არ გაჭედავს)
const mine = (tok) => { const p = P[tok], r = p && R[p.rid], s = r && r.seats.find((x) => x.tok === tok); return s ? view(r, s) : { t: 'hi', ing: false, l: list() }; };
function checkReady(r) {
  if (r.phase !== 'bet' || !r.seats.length || !r.seats.every((p) => p.rdy)) return;
  if (r.seats.some((p) => p.bet > 0)) deal(r); else { r.seats.forEach((p) => (p.rdy = false)); push(r); }
}
function deal(r) {
  clearT(r);
  const act = r.seats.filter((p) => p.bet > 0);
  if (!act.length) { r.seats.forEach((p) => (p.rdy = false)); return push(r); }
  if (r.shoe.length < DECKS * 13) r.shoe = makeShoe(); // 25% ქარხანა დარჩა — ახალი ამოირია
  r.phase = 'deal'; r.dealer = []; r.hide = true; r.turn = null; r.msg = '';
  for (const p of r.seats) { p.hands = []; p.rdy = false; if (p.bet > 0) { p.last = p.bet; p.hands.push(mkHand(p.bet)); p.bet = 0; } }
  const seq = [];
  for (let k = 0; k < 2; k++) { for (const p of act) seq.push(p.hands[0].cards); seq.push(r.dealer); }
  const g = ++r.gen; let i = 0;
  const step = () => {
    if (r.dead || r.gen !== g) return;
    if (i < seq.length) { seq[i++].push(r.shoe.pop()); push(r); setTimeout(step, DEAL_MS); } else afterDeal(r);
  };
  step(); bc();
}
function afterDeal(r) {
  for (const p of r.seats) for (const h of p.hands) if (isBJ(h)) h.done = true;
  if (score(r.dealer) === 21) { // დილერს ბლექჯეკი აქვს
    for (const p of r.seats) for (const h of p.hands) h.done = true;
    return dealerPlay(r);
  }
  r.phase = 'play'; nextTurn(r);
}
function nextTurn(r) {
  for (let pi = 0; pi < r.seats.length; pi++) {
    const p = r.seats[pi];
    if (p.gone) continue;
    for (let hi = 0; hi < p.hands.length; hi++) if (!p.hands[hi].done) {
      r.turn = { p: pi, h: hi };
      setT(r, TURN_MS, () => play(r, p, 'stand'));
      return push(r);
    }
  }
  r.turn = null; dealerPlay(r);
}
function play(r, p, a) {
  if (r.phase !== 'play' || !r.turn || r.seats[r.turn.p] !== p) return;
  const h = p.hands[r.turn.h];
  if (!h || h.done) return;
  const two = h.cards.length === 2;
  if (a === 'hit') { h.cards.push(r.shoe.pop()); if (score(h.cards) >= 21) h.done = true; }
  else if (a === 'stand') h.done = true;
  else if (a === 'double') {
    if (!two || p.chips < h.bet) return;
    p.chips -= h.bet; h.bet *= 2; h.cards.push(r.shoe.pop()); h.done = true;
  } else if (a === 'split') {
    if (!two || p.hands.length >= 4 || p.chips < h.bet || val(h.cards[0]) !== val(h.cards[1])) return;
    p.chips -= h.bet;
    const aces = h.cards[0] % 13 === 0, n = mkHand(h.bet);
    n.cards = [h.cards.pop()]; n.split = h.split = true;
    h.cards.push(r.shoe.pop()); n.cards.push(r.shoe.pop());
    p.hands.splice(p.hands.indexOf(h) + 1, 0, n);
    for (const x of [h, n]) if (aces || score(x.cards) === 21) x.done = true;
  } else return;
  nextTurn(r);
}
function dealerPlay(r) {
  clearT(r); r.phase = 'dealer'; r.turn = null; r.hide = false; push(r);
  const g = ++r.gen;
  const need = r.seats.some((p) => p.hands.some((h) => score(h.cards) <= 21 && !isBJ(h)));
  const step = () => {
    if (r.dead || r.gen !== g) return;
    if (need && score(r.dealer) < 17) { r.dealer.push(r.shoe.pop()); push(r); setTimeout(step, DEAL_MS + 250); } else settle(r);
  };
  setTimeout(step, DEAL_MS + 150);
}
function settle(r) {
  const ds = score(r.dealer), dbj = r.dealer.length === 2 && ds === 21;
  for (const p of r.seats) {
    for (const h of p.hands) {
      const s = score(h.cards); let res, pay = 0;
      if (isBJ(h)) { if (dbj) { res = 'push'; pay = h.bet; } else { res = 'bj'; pay = Math.floor(h.bet * 2.5); } }
      else if (s > 21) res = 'bust';
      else if (dbj) res = 'lose';
      else if (ds > 21 || s > ds) { res = 'win'; pay = h.bet * 2; }
      else if (s === ds) { res = 'push'; pay = h.bet; }
      else res = 'lose';
      h.res = res; h.pay = pay; p.chips += pay;
    }
    bank[p.tok] = p.chips;
  }
  r.phase = 'result'; r.turn = null; push(r);
  setT(r, NEXT_MS, () => newRound(r));
}
function newRound(r) {
  clearT(r);
  r.seats = r.seats.filter((p) => !p.gone);
  if (!r.seats.length) return removeTable(r);
  r.phase = 'bet'; r.dealer = []; r.hide = true; r.turn = null; r.msg = '';
  for (const p of r.seats) {
    p.hands = []; p.bet = 0; p.rdy = false;
    if (p.chips < MINB) { p.chips = START; bank[p.tok] = START; r.msg = p.name + ' — ახალი ჟეტონები: ' + START; }
  }
  push(r); bc();
}
function seat(r, tok, un) {
  const p = { tok, name: clean(un) || 'მოთამაშე', chips: bank[tok] >= MINB ? bank[tok] : START, bet: 0, last: 0, hands: [], rdy: false, gone: false };
  r.seats.push(p); P[tok].rid = r.id; return p;
}
function leave(tok) {
  const pl = P[tok], r = pl && R[pl.rid];
  if (pl) pl.rid = 0;
  if (!r) return;
  const p = r.seats.find((x) => x.tok === tok);
  if (!p) return;
  if (r.phase === 'bet') {
    p.chips += p.bet; bank[tok] = p.chips; r.seats.splice(r.seats.indexOf(p), 1);
    if (!r.seats.length) return removeTable(r);
    checkReady(r); push(r);
  } else {
    p.gone = true; bank[tok] = p.chips; p.hands.forEach((h) => (h.done = true));
    if (r.phase === 'play' && r.turn && r.seats[r.turn.p] === p) nextTurn(r); else push(r);
  }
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
  let r = R[pl.rid];
  if (m.t === 'create') {
    if (r) leave(tok);
    r = R[++rid] = { id: rid, name: clean(m.name) || clean(m.un) || 'მაგიდა', pw: m.solo ? '' : String(m.pw || '').slice(0, 12), priv: m.solo ? 1 : 0, seats: [], dealer: [], shoe: makeShoe(), phase: 'bet', hide: true, turn: null, msg: '', gen: 0, dl: 0, tot: 1, timer: null, dead: false };
    seat(r, tok, m.un); push(r); return bc();
  }
  if (m.t === 'join') {
    const t = R[m.tid];
    if (!t || t.priv || t.seats.filter((p) => !p.gone).length >= SEATS) return send(tok, { t: 'nojoin' });
    if (t.pw && String(m.pw || '') !== t.pw) return send(tok, { t: 'badpw' });
    if (r === t) return;
    if (r) leave(tok);
    seat(t, tok, m.un); push(t); return bc();
  }
  if (m.t === 'leave') return leave(tok);
  if (!r) return;
  const p = r.seats.find((x) => x.tok === tok);
  if (!p || p.gone) return;
  if (['hit', 'stand', 'double', 'split'].includes(m.t)) return play(r, p, m.t);
  if (r.phase !== 'bet' || p.rdy) return;
  if (m.t === 'bet') {
    const a = +m.amt;
    if (!AMTS.includes(a) || a > p.chips) return;
    p.chips -= a; p.bet += a;
    if (!r.timer) setT(r, BET_MS, () => deal(r));
  } else if (m.t === 'setbet') { // ნებისმიერი თანხა (მთელი რიცხვი) ან „ყველა ჟეტონი“
    const a = Math.floor(+m.amt);
    if (!Number.isFinite(a) || a < MINB || a > p.chips + p.bet) return;
    p.chips += p.bet - a; p.bet = a;
    if (!r.timer) setT(r, BET_MS, () => deal(r));
  } else if (m.t === 'clear') { p.chips += p.bet; p.bet = 0; }
  else if (m.t === 'rebet') {
    p.chips += p.bet; p.bet = 0;
    const a = Math.min(p.last, p.chips);
    if (a >= MINB) { p.chips -= a; p.bet = a; if (!r.timer) setT(r, BET_MS, () => deal(r)); }
  } else if (m.t === 'rdy') { p.rdy = true; push(r); return checkReady(r); }
  else return;
  push(r);
}
function dropped(tok) {
  const p = P[tok];
  if (!p) return;
  clearTimeout(p.off);
  const chk = () => { // თუ /state-ით ან /api-ით ისევ ცოცხალია, არ გავრიყავთ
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
    r.write('retry: 1000\n\n'); // EventSource 1 წამში დაუკავშირდეს, არა 3-ში
    const room = R[p.rid];
    send(tok, { t: 'hi', ing: !!room });
    bc();
    if (room) push(room);
    const hb = setInterval(() => { p.seen = Date.now(); r.write(': hb\n\n'); }, 10000);
    q.on('close', () => { clearInterval(hb); if (p.res === r) { p.res = null; dropped(tok); } });
  } else if (u.pathname === '/state') {
    const tok = u.searchParams.get('tok') || '';
    if (!/^[\w-]{8,64}$/.test(tok)) { r.writeHead(400); return r.end(); }
    let p = P[tok];
    if (!p) { p = P[tok] = { tok, rid: 0 }; p.seen = Date.now(); dropped(tok); }
    p.seen = Date.now();
    r.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); r.end(JSON.stringify(mine(tok)));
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
    console.log('ბლექჯეკი — სერვერი გაშვებულია');
    console.log('  ამ კომპიუტერზე:  http://localhost:' + PORT);
    for (const list of Object.values(os.networkInterfaces())) for (const a of list || []) if (a.family === 'IPv4' && !a.internal) console.log('  ლოკალურ ქსელში:  http://' + a.address + ':' + PORT);
  });
process.on('uncaughtException', (e) => console.error(e));
module.exports = { server, score, isBJ };
