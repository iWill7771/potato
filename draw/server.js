// გაშვება: node server.js   (PORT გარემოს ცვლადით შეიძლება პორტის შეცვლა)
// სერვერი არის ავტორიტეტი: სიტყვას მხოლოდ მხატვარი იღებს, გამოცნობას და ქულებს სერვერი ამოწმებს.
const http = require('http'),
  fs = require('fs'),
  os = require('os'),
  path = require('path');
const WORDS = [...new Set(require('./words.js'))];

const PORT = +process.env.PORT || 3000;
const GRACE = +process.env.GRACE_MS || 30000; // რამდენ ხანს ელოდება დაკარგული კავშირის დაბრუნებას
const CHOOSE_MS = +process.env.CHOOSE_MS || 15000; // სიტყვის არჩევის დრო
const END_MS = +process.env.END_MS || 6000; // სვლის შემდეგ შედეგის ჩვენების დრო
const MAXP = 12;
const CW = 800,
  CH = 600,
  NCOL = 16;
const ROUNDS = [2, 3, 4, 5];
const TIMES = [40, 60, 80, 100, 120];
const MIME = {
  '.html': 'text/html;charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

const clean = (x, n = 20) => String(x || '').replace(/[<>&"'`]/g, '').replace(/\s+/g, ' ').trim().slice(0, n);
const txt = (x) => String(x || '').replace(/\s+/g, ' ').trim().slice(0, 80);
const norm = (s) => String(s).toLowerCase().replace(/[\s\-_.,!?;:]+/g, '');
const rnd = (n) => Math.floor(Math.random() * n);
const clampInt = (v, max, min = 0) => Math.max(min, Math.min(max, Math.round(+v) || 0));

const P = {}, // token -> { tok, res, rid, un, off }
  R = {}; // id -> ოთახი
let seq = 0;

const send = (tok, m) => {
  const p = P[tok];
  if (p && p.res) p.res.write('data:' + JSON.stringify(m) + '\n\n');
};
const online = (t) => !!(P[t] && P[t].res);
const nameOf = (r, t) => (r.players.find((p) => p.tok === t) || {}).name || '';

function lev1(a, b) {
  // true, თუ სტრიქონები ერთი ასოთი განსხვავდება (ჩანაცვლება / ჩამატება / ამოღება)
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1);
  return a.length < b.length ? a.slice(i) === b.slice(i + 1) : a.slice(i + 1) === b.slice(i);
}

// ---------------------------------------------------------------- ოთახების სია
function bc() {
  const l = Object.values(R)
    .filter((r) => !r.priv)
    .map((r) => ({ id: r.id, name: r.name, host: nameOf(r, r.host), n: r.players.length, max: MAXP, lock: r.pw ? 1 : 0, live: r.phase === 'lobby' ? 0 : 1, rounds: r.rounds, time: r.time }));
  for (const k in P) if (!P[k].rid) send(k, { t: 'rooms', l });
}

// ---------------------------------------------------------------- მდგომარეობა
function maskOf(r) {
  if (!r.word) return '';
  return Array.from(r.word)
    .map((c, i) => (c === ' ' ? ' ' : r.hint.includes(i) ? c : '_'))
    .join('');
}
function view(r, tok) {
  const isD = r.drawer === tok,
    ph = r.phase;
  const reveal = ph === 'turnend' || ph === 'gameover' || (ph === 'drawing' && isD);
  return {
    t: 'st',
    id: r.id,
    name: r.name,
    me: r.players.findIndex((p) => p.tok === tok),
    host: r.host === tok,
    phase: ph,
    round: r.round,
    rounds: r.rounds,
    time: r.time,
    ms: Math.max(0, r.deadline - Date.now()),
    dname: r.dname,
    players: r.players.map((p) => ({
      n: p.name,
      s: p.score,
      g: p.guessed ? 1 : 0,
      d: p.tok === r.drawer && (ph === 'choosing' || ph === 'drawing') ? 1 : 0,
      on: online(p.tok) ? 1 : 0,
      h: p.tok === r.host ? 1 : 0,
      gain: p.gain,
    })),
    mask: ph === 'drawing' ? maskOf(r) : '',
    word: reveal ? r.word : null, // სიტყვა გამომცნობებს არასოდეს ეგზავნებათ, სანამ სვლა არ დასრულდება
    choices: ph === 'choosing' && isD ? r.choices : null,
    why: r.why || null,
  };
}
const push = (r) => r.players.forEach((p) => send(p.tok, view(r, p.tok)));
const canSee = (r, p, aud) => aud !== 'g' || p.guessed || p.tok === r.drawer;
function say(r, msg, aud) {
  r.log.push({ ...msg, aud });
  if (r.log.length > 50) r.log.shift();
  r.players.forEach((p) => canSee(r, p, aud) && send(p.tok, { t: 'chat', ...msg }));
}
function enter(r, tok) {
  const me = r.players.find((p) => p.tok === tok);
  send(tok, view(r, tok));
  send(tok, { t: 'cv', h: r.hist });
  r.log.forEach((m) => me && canSee(r, me, m.aud) && send(tok, { t: 'chat', k: m.k, n: m.n, m: m.m, g: m.g, old: 1 }));
}

// ---------------------------------------------------------------- თამაშის მსვლელობა
function pick3(r) {
  const out = [];
  let guard = 0;
  while (out.length < 3 && guard++ < 300) {
    const w = WORDS[rnd(WORDS.length)];
    if (!out.includes(w) && !r.used.has(w)) out.push(w);
  }
  if (out.length < 3) {
    r.used.clear();
    return pick3(r);
  }
  return out;
}
function nextTurn(r) {
  if (r.players.length < 2) return endGame(r);
  let t = null;
  for (;;) {
    if (!r.queue.length) {
      if (r.round >= r.rounds) return endGame(r);
      r.round++;
      r.queue = r.players.map((p) => p.tok);
    }
    t = r.queue.shift();
    if (r.players.some((p) => p.tok === t)) break;
  }
  r.drawer = t;
  r.dname = nameOf(r, t);
  r.phase = 'choosing';
  r.why = null;
  r.word = '';
  r.hint = [];
  r.hintAt = [];
  r.hist = [];
  r.offAt = 0;
  r.choices = pick3(r);
  r.deadline = Date.now() + CHOOSE_MS;
  r.players.forEach((p) => {
    p.guessed = false;
    p.gain = 0;
  });
  r.players.forEach((p) => send(p.tok, { t: 'cv', h: [] }));
  push(r);
  bc();
}
function choose(r, tok, i) {
  if (r.phase !== 'choosing' || r.drawer !== tok) return;
  r.word = r.choices[clampInt(i, 2)];
  r.used.add(r.word);
  r.choices = [];
  r.phase = 'drawing';
  const now = Date.now();
  r.deadline = now + r.time * 1000;
  const letters = Array.from(r.word).filter((c) => c !== ' ').length,
    nh = Math.min(2, Math.floor(letters / 3));
  r.hintAt = [0.4, 0.7].slice(0, nh).map((x) => now + x * r.time * 1000);
  say(r, { k: 'sys', m: r.dname + ' ხატავს' });
  push(r);
}
function revealHint(r) {
  const c = [];
  Array.from(r.word).forEach((ch, i) => ch !== ' ' && !r.hint.includes(i) && c.push(i));
  if (c.length > 1) r.hint.push(c[rnd(c.length)]);
  push(r);
}
function endTurn(r, why) {
  if (r.phase !== 'drawing') return;
  const g = r.players.filter((p) => p.tok !== r.drawer),
    d = r.players.find((p) => p.tok === r.drawer);
  if (d && g.length) {
    d.gain = Math.round(g.reduce((a, p) => a + p.gain, 0) / g.length);
    d.score += d.gain;
  }
  r.phase = 'turnend';
  r.why = why;
  r.deadline = Date.now() + END_MS;
  say(r, { k: 'sys', m: 'სიტყვა იყო: ' + r.word });
  push(r);
}
function checkAll(r) {
  if (r.phase !== 'drawing') return;
  const g = r.players.filter((p) => p.tok !== r.drawer && online(p.tok));
  if (g.every((p) => p.guessed)) endTurn(r, 'all');
}
function endGame(r) {
  r.phase = 'gameover';
  r.deadline = 0;
  r.drawer = null;
  r.why = null;
  push(r);
  bc();
}
function startGame(r) {
  r.round = 0;
  r.queue = [];
  r.used.clear();
  r.log = [];
  r.players.forEach((p) => {
    p.score = 0;
    p.gain = 0;
    p.guessed = false;
  });
  r.players.forEach((p) => send(p.tok, { t: 'clearlog' }));
  nextTurn(r);
}
setInterval(() => {
  const now = Date.now();
  for (const r of Object.values(R)) {
    if (r.phase === 'choosing' || r.phase === 'drawing') {
      if (!online(r.drawer)) r.offAt = r.offAt || now;
      else r.offAt = 0;
    }
    if (r.phase === 'choosing') {
      if (now >= r.deadline) choose(r, r.drawer, rnd(3));
      else if (r.offAt && now - r.offAt > 4000) nextTurn(r);
    } else if (r.phase === 'drawing') {
      if (now >= r.deadline) endTurn(r, 'time');
      else if (r.offAt && now - r.offAt > 10000) endTurn(r, 'left');
      else while (r.hintAt.length && now >= r.hintAt[0]) (r.hintAt.shift(), revealHint(r));
    } else if (r.phase === 'turnend' && now >= r.deadline) nextTurn(r);
  }
}, 500);

// ---------------------------------------------------------------- ხატვა
function draw(r, tok, ops) {
  if (r.phase !== 'drawing' || r.drawer !== tok || !Array.isArray(ops)) return;
  const ok = [];
  for (const o of ops.slice(0, 40)) {
    if (!o || typeof o !== 'object') continue;
    if (o.k === 'u') {
      r.hist.pop();
      ok.push({ k: 'u' });
    } else if (o.k === 'x') {
      r.hist = [];
      ok.push({ k: 'x' });
    } else if (r.hist.length >= 2500) continue;
    else if (o.k === 'l') {
      if (!Array.isArray(o.p) || o.p.length < 2 || o.p.length > 600 || o.p.length % 2) continue;
      const p = o.p.map((v, i) => clampInt(v, i % 2 ? CH : CW)),
        c = clampInt(o.c, NCOL - 1),
        w = clampInt(o.w, 60, 1),
        last = r.hist[r.hist.length - 1];
      if (o.n || !last || last.k !== 'l') r.hist.push({ k: 'l', c, w, p: p.slice() });
      else if (last.p.length < 40000) for (let i = 2; i < p.length; i++) last.p.push(p[i]);
      ok.push({ k: 'l', c, w, n: o.n ? 1 : 0, p });
    } else if (o.k === 'f') {
      const f = { k: 'f', x: clampInt(o.x, CW - 1), y: clampInt(o.y, CH - 1), c: clampInt(o.c, NCOL - 1) };
      r.hist.push(f);
      ok.push(f);
    }
  }
  if (ok.length) r.players.forEach((p) => p.tok !== tok && send(p.tok, { t: 'd', ops: ok }));
}

// ---------------------------------------------------------------- ჩატი და გამოცნობა
function chat(r, tok, text) {
  const p = r.players.find((x) => x.tok === tok),
    m = txt(text);
  if (!p || !m) return;
  if (r.phase === 'drawing' && tok !== r.drawer && !p.guessed) {
    if (norm(m) === norm(r.word)) {
      const left = Math.max(0, r.deadline - Date.now()),
        gp = 50 + Math.round((450 * left) / (r.time * 1000));
      p.guessed = true;
      p.gain = gp;
      p.score += gp;
      say(r, { k: 'ok', m: p.name + ' გამოიცნო!' });
      push(r);
      return checkAll(r);
    }
    say(r, { k: 'msg', n: p.name, m });
    const a = norm(m),
      b = norm(r.word);
    if (a.length >= 3 && lev1(a, b)) send(tok, { t: 'chat', k: 'close', m: 'თითქმის!' });
    return;
  }
  if (r.phase === 'drawing' && (tok === r.drawer || p.guessed)) return say(r, { k: 'msg', n: p.name, m, g: 1 }, 'g'); // სიტყვის გამჟღავნება არ უნდა მოხდეს
  say(r, { k: 'msg', n: p.name, m });
}

// ---------------------------------------------------------------- ოთახები და მოთამაშეები
function removePlayer(r, tok) {
  const i = r.players.findIndex((p) => p.tok === tok);
  if (i < 0) return;
  const nm = r.players[i].name;
  r.players.splice(i, 1);
  r.queue = r.queue.filter((t) => t !== tok);
  if (P[tok] && P[tok].rid === r.id) P[tok].rid = 0;
  if (!r.players.length) {
    r.dead = true;
    delete R[r.id];
    return bc();
  }
  if (r.host === tok) r.host = r.players[0].tok;
  say(r, { k: 'sys', m: nm + ' გავიდა' });
  if (r.phase !== 'lobby' && r.phase !== 'gameover') {
    if (r.players.length < 2) {
      endGame(r);
      return;
    }
    if (r.drawer === tok) {
      if (r.phase === 'drawing') endTurn(r, 'left');
      else if (r.phase === 'choosing') nextTurn(r);
    } else checkAll(r);
  }
  push(r);
  bc();
}
function uniqueName(r, n) {
  let x = n,
    k = 2;
  while (r.players.some((p) => p.name === x)) x = n + ' (' + k++ + ')';
  return x;
}
function addPlayer(r, tok, un) {
  r.players.push({ tok, name: uniqueName(r, un), score: 0, guessed: false, gain: 0 });
  P[tok].rid = r.id;
  say(r, { k: 'sys', m: nameOf(r, tok) + ' შემოვიდა' });
  enter(r, tok);
  push(r);
  bc();
}
function handle(tok, m) {
  const p = P[tok];
  if (!p) return;
  if (m.un) p.un = clean(m.un) || p.un;
  const un = p.un || 'მოთამაშე';
  let r = R[p.rid];
  if (m.t === 'create') {
    if (r) removePlayer(r, tok);
    const room = (R[++seq] = {
      id: seq,
      name: clean(m.name, 24) || un + '-ის ოთახი',
      pw: String(m.pw || '').slice(0, 12),
      priv: m.priv ? 1 : 0,
      rounds: ROUNDS.includes(+m.rounds) ? +m.rounds : 3,
      time: TIMES.includes(+m.time) ? +m.time : 80,
      host: tok,
      players: [],
      phase: 'lobby',
      round: 0,
      queue: [],
      drawer: null,
      dname: '',
      word: '',
      choices: [],
      hint: [],
      hintAt: [],
      hist: [],
      used: new Set(),
      log: [],
      deadline: 0,
      offAt: 0,
      why: null,
      dead: false,
    });
    return addPlayer(room, tok, un);
  }
  if (m.t === 'join') {
    const jt = R[m.tid];
    if (!jt) return send(tok, { t: 'err', m: 'ოთახი აღარ არსებობს' });
    if (jt.players.some((x) => x.tok === tok)) return;
    if (jt.players.length >= MAXP) return send(tok, { t: 'err', m: 'ოთახი სავსეა' });
    if (jt.pw && String(m.pw || '') !== jt.pw) return send(tok, { t: 'err', m: 'პაროლი არასწორია' });
    if (r) removePlayer(r, tok);
    return addPlayer(jt, tok, un);
  }
  if (m.t === 'leave') return r && removePlayer(r, tok);
  if (!r) return;
  switch (m.t) {
    case 'start':
      if (r.host === tok && r.phase === 'lobby' && r.players.length >= 2) startGame(r);
      return;
    case 'again':
      if (r.host === tok && r.phase === 'gameover') {
        r.phase = 'lobby';
        r.round = 0;
        r.hist = [];
        r.word = '';
        r.players.forEach((x) => {
          x.score = 0;
          x.gain = 0;
          x.guessed = false;
        });
        r.players.forEach((x) => send(x.tok, { t: 'cv', h: [] }));
        push(r);
        bc();
      }
      return;
    case 'choose':
      return choose(r, tok, m.i);
    case 'draw':
      return draw(r, tok, m.ops);
    case 'chat':
      return chat(r, tok, m.m);
  }
}

// კავშირი გაწყდა: მოთამაშე ინახება GRACE მილიწამს, რომ დაბრუნდეს
function dropped(tok) {
  const p = P[tok];
  if (!p) return;
  const r = R[p.rid];
  if (!r) return void delete P[tok];
  push(r);
  p.off = setTimeout(() => {
    if (R[r.id] === r) removePlayer(r, tok);
    delete P[tok];
  }, GRACE);
}

// ---------------------------------------------------------------- HTTP
function serveFile(q, r, f, ct) {
  fs.stat(f, (e, st) => {
    if (e || !st.isFile()) {
      r.writeHead(404);
      return r.end();
    }
    r.writeHead(200, { 'Content-Type': ct, 'Content-Length': st.size, 'Cache-Control': ct.startsWith('text/html') ? 'no-cache' : 'public, max-age=3600' });
    if (q.method === 'HEAD') return r.end();
    fs.createReadStream(f)
      .on('error', () => r.destroy())
      .pipe(r);
  });
}

const server = http.createServer((q, r) => {
  const u = new URL(q.url, 'http://x');
  r.setHeader('Access-Control-Allow-Origin', '*');
  if (q.method === 'OPTIONS') {
    r.writeHead(204, { 'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Allow-Headers': 'Content-Type' });
    return r.end();
  }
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
    send(tok, { t: 'hi' });
    const room = R[p.rid];
    if (room) {
      enter(room, tok);
      push(room);
    }
    bc();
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
      if (b.length > 60000) q.destroy();
    }).on('end', () => {
      try {
        const m = JSON.parse(b);
        if (typeof m.id === 'string') handle(m.id, m);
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
    serveFile(q, r, f, ct);
  }
});

if (require.main === module) {
  server.listen(PORT, '0.0.0.0', () => {
    console.log('ხატვა — სერვერი გაშვებულია');
    console.log('  ამ კომპიუტერზე:  http://localhost:' + PORT);
    for (const list of Object.values(os.networkInterfaces()))
      for (const a of list || []) if (a.family === 'IPv4' && !a.internal) console.log('  ლოკალურ ქსელში:  http://' + a.address + ':' + PORT);
  });
}
process.on('uncaughtException', (e) => console.error(e));
module.exports = { server };
