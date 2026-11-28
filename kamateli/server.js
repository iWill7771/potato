// კამათლის თამაში (KCD სტილი) — გაშვება: node server.js
// არანაირი დამატებითი პაკეტი არ სჭირდება (npm install არ არის საჭირო)
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');

const PORT = process.env.PORT || 3000;
const MAX_PLAYERS = 4;
const TARGETS = [1000, 2000, 3000, 4000];
const BOT_NAMES = ['ჰანუში', 'რატაი', 'კაპონი', 'ბერნარდი', 'ჯონი', 'ზიგმუნდი'];

const clients = new Map(); // id -> {id,name,roomId,res,lastSeen}
const rooms = new Map();   // id -> room
let roomCounter = 0;

// ---------- ქულების დათვლა ----------
function multiScore(c) {
  let total = 0;
  for (let f = 1; f <= 6; f++) {
    const n = c[f];
    if (!n) continue;
    if (n >= 3) total += (f === 1 ? 1000 : f * 100) * Math.pow(2, n - 3);
    else if (f === 1) total += 100 * n;
    else if (f === 5) total += 50 * n;
    else return -1; // ქულის არმომტანი კამათელი
  }
  return total;
}
function scoreSel(vals) {
  const c = [0, 0, 0, 0, 0, 0, 0];
  vals.forEach(v => c[v]++);
  let best = multiScore(c);
  const tryStraight = (a, b, pts) => {
    for (let f = a; f <= b; f++) if (!c[f]) return;
    const d = c.slice();
    for (let f = a; f <= b; f++) d[f]--;
    const r = multiScore(d);
    if (r >= 0) best = Math.max(best, pts + r);
  };
  tryStraight(1, 6, 1500);
  tryStraight(1, 5, 500);
  tryStraight(2, 6, 750);
  return best;
}
function hasScoring(vals) {
  if (vals.some(v => v === 1 || v === 5)) return true;
  for (let f = 1; f <= 6; f++) if (vals.filter(v => v === f).length >= 3) return true;
  return false;
}

// ---------- დახმარება ----------
const cur = room => room.players[room.turn];
const clientOf = p => clients.get(p.id);
const isAuto = p => p.bot || !(clientOf(p) && clientOf(p).res);
function log(room, t) { room.log.push(t); if (room.log.length > 8) room.log.shift(); }
function schedule(room, ms, fn) {
  clearTimeout(room.timer);
  room.timer = setTimeout(() => { room.timer = null; if (rooms.has(room.id)) fn(); }, ms);
}

// ---------- თამაშის ლოგიკა ----------
function newTurnState(room) {
  room.dice = [null, null, null, null, null, null];
  room.locked = [false, false, false, false, false, false];
  room.rolled = [];
  room.turnScore = 0;
  room.phase = 'roll';
  room.hot = false;
}
function start(room) {
  const n = room.players.length;
  room.players.forEach(p => (p.score = 0));
  room.first = room.first === undefined ? Math.floor(Math.random() * n) : (room.first + 1) % n;
  room.turn = room.first;
  room.state = 'playing';
  room.winner = null;
  room.log = [];
  room.seq = 0;
  newTurnState(room);
  log(room, `თამაში დაიწყო! მიზანი: ${room.target} ქულა`);
}
function nextTurn(room) {
  room.turn = (room.turn + 1) % room.players.length;
  newTurnState(room);
}
function doRoll(room) {
  if (room.phase !== 'roll' && room.phase !== 'decide') return 'ახლა გაგორება არ შეიძლება';
  if (room.locked.every(x => x)) room.locked = room.locked.map(() => false);
  room.rolled = [];
  for (let i = 0; i < 6; i++) {
    if (!room.locked[i]) { room.dice[i] = 1 + Math.floor(Math.random() * 6); room.rolled.push(i); }
  }
  room.seq++;
  room.hot = false;
  const p = cur(room);
  if (!hasScoring(room.rolled.map(i => room.dice[i]))) {
    room.phase = 'bust';
    log(room, `${p.name} — არაფერი მოვიდა! ${room.turnScore} ქულა დაიკარგა`);
    schedule(room, 2200, () => { nextTurn(room); after(room); });
  } else room.phase = 'pick';
}
function doKeep(room, idxs) {
  if (room.phase !== 'pick') return 'ახლა არჩევა არ შეიძლება';
  if (!Array.isArray(idxs) || !idxs.length) return 'აირჩიე კამათლები';
  const set = [...new Set(idxs)];
  for (const i of set) if (!Number.isInteger(i) || i < 0 || i > 5 || room.locked[i]) return 'არასწორი არჩევანი';
  const s = scoreSel(set.map(i => room.dice[i]));
  if (s <= 0) return 'ყველა არჩეული კამათელი ქულიანი უნდა იყოს';
  set.forEach(i => (room.locked[i] = true));
  room.turnScore += s;
  room.rolled = [];
  room.phase = 'decide';
  if (room.locked.every(x => x)) { room.hot = true; log(room, `${cur(room).name}: ყველა 6 ქულიანია — შეუძლია ისევ 6-ით გააგრძელოს!`); }
}
function doBank(room) {
  if (room.phase !== 'decide') return 'ახლა ჩაწერა არ შეიძლება';
  const p = cur(room);
  p.score += room.turnScore;
  log(room, `${p.name} ჩაიწერა +${room.turnScore} (სულ ${p.score})`);
  if (p.score >= room.target) {
    room.state = 'over';
    room.winner = p.id;
    log(room, `🏆 ${p.name} გაიმარჯვა!`);
    clearTimeout(room.timer);
  } else nextTurn(room);
}

// ---------- ბოტი ----------
function botPick(room, level) {
  const u = [];
  for (let i = 0; i < 6; i++) if (!room.locked[i]) u.push(i);
  const bonus = { 6: 350, 5: 60, 4: 30, 3: 0, 2: -40, 1: -80 };
  let best = null, bestV = -Infinity;
  for (let m = 1; m < (1 << u.length); m++) {
    const idx = u.filter((_, k) => m & (1 << k));
    const s = scoreSel(idx.map(i => room.dice[i]));
    if (s <= 0) continue;
    const rem = u.length - idx.length;
    const v = level === 'easy' ? s : s + bonus[rem === 0 ? 6 : rem];
    if (v > bestV) { bestV = v; best = idx; }
  }
  return best;
}
function botShouldBank(room, level) {
  const p = cur(room);
  const rem = room.locked.every(x => x) ? 6 : room.locked.filter(x => !x).length;
  if (p.score + room.turnScore >= room.target) return true;
  const T = { 6: 99999, 5: 1000, 4: 600, 3: 400, 2: 300, 1: 300 };
  let th = T[rem];
  if (level === 'easy') th *= 0.5;
  if (level === 'hard') {
    const maxOpp = Math.max(...room.players.filter(x => x !== p).map(x => x.score));
    if (maxOpp > p.score + 500) th *= 1.5;
    if (maxOpp >= room.target - 600) th *= 1.5;
  }
  return room.turnScore >= th;
}
function botStep(room) {
  if (room.state !== 'playing') return;
  const p = cur(room);
  if (!isAuto(p)) return;
  const level = p.bot ? p.level : 'medium';
  if (room.phase === 'roll') doRoll(room);
  else if (room.phase === 'pick') doKeep(room, botPick(room, level));
  else if (room.phase === 'decide') { if (botShouldBank(room, level)) doBank(room); else doRoll(room); }
  after(room);
}
function after(room) {
  pushAll();
  if (!rooms.has(room.id) || room.state !== 'playing' || room.phase === 'bust') return;
  if (isAuto(cur(room)) && !room.timer) schedule(room, 1200, () => botStep(room));
}

// ---------- ოთახები ----------
function removePlayer(room, id) {
  const i = room.players.findIndex(p => p.id === id);
  if (i < 0) return;
  room.players.splice(i, 1);
  const c = clients.get(id);
  if (c) c.roomId = null;
  if (!room.players.some(p => !p.bot)) { clearTimeout(room.timer); rooms.delete(room.id); return; }
  if (room.hostId === id) room.hostId = room.players.find(p => !p.bot).id;
  if (room.state === 'playing') {
    if (room.players.length < 2) {
      room.state = 'over';
      room.winner = room.players[0].id;
      clearTimeout(room.timer);
      log(room, `🏆 ${room.players[0].name} გაიმარჯვა!`);
    } else if (i < room.turn) room.turn--;
    else if (i === room.turn) { clearTimeout(room.timer); room.turn %= room.players.length; newTurnState(room); }
  }
}
function addBot(room, level) {
  const used = room.players.map(p => p.name);
  const name = BOT_NAMES.find(n => !used.includes(n)) || 'ბოტი' + room.players.length;
  room.players.push({ id: 'bot' + Math.random().toString(36).slice(2, 8), name, bot: true, level, score: 0 });
}
function handle(c, m) {
  const room = c.roomId && rooms.get(c.roomId);
  const level = ['easy', 'medium', 'hard'].includes(m.level) ? m.level : 'medium';
  const target = TARGETS.includes(m.target) ? m.target : 2000;
  switch (m.type) {
    case 'setName': {
      const name = String(m.name || '').trim().slice(0, 16);
      if (!name) return;
      c.name = name;
      if (room) { const p = room.players.find(x => x.id === c.id); if (p) p.name = name; }
      return;
    }
    case 'create': {
      if (room) return 'უკვე მაგიდაზე ხარ';
      const r = {
        id: 'T' + (++roomCounter), name: c.name + '-ის მაგიდა', hostId: c.id, solo: !!m.solo, target,
        state: 'lobby', players: [{ id: c.id, name: c.name, bot: false, score: 0 }], log: [], timer: null,
        turn: 0, phase: 'roll', dice: [], locked: [], rolled: [], turnScore: 0, seq: 0, hot: false, winner: null, chat: [], chatSeq: 0,
      };
      rooms.set(r.id, r);
      c.roomId = r.id;
      if (r.solo) { addBot(r, level); start(r); }
      return;
    }
    case 'join': {
      if (room) return 'უკვე მაგიდაზე ხარ';
      const r = rooms.get(m.roomId);
      if (!r || r.state !== 'lobby' || r.solo) return 'მაგიდა ვერ მოიძებნა';
      if (r.players.length >= MAX_PLAYERS) return 'მაგიდა სავსეა';
      r.players.push({ id: c.id, name: c.name, bot: false, score: 0 });
      c.roomId = r.id;
      return;
    }
    case 'leave': if (room) removePlayer(room, c.id); return;
  }
  if (!room) return 'მაგიდაზე არ ხარ';
  const host = room.hostId === c.id;
  switch (m.type) {
    case 'addBot':
      if (!host || room.state !== 'lobby') return;
      if (room.players.length >= MAX_PLAYERS) return 'მაგიდა სავსეა';
      return addBot(room, level);
    case 'removeBot':
      if (!host || room.state !== 'lobby') return;
      room.players = room.players.filter(p => !(p.bot && p.id === m.botId));
      return;
    case 'chat': {
      const t = [...String(m.text || '').trim()].slice(0, 200).join('');
      if (!t || Date.now() - (c.lastChat || 0) < 400) return;
      c.lastChat = Date.now();
      room.chat.push({ id: ++room.chatSeq, pid: c.id, name: c.name, text: t });
      if (room.chat.length > 40) room.chat.shift();
      return;
    }
    case 'setTarget': if (host && room.state === 'lobby') room.target = target; return;
    case 'start':
      if (!host || room.state !== 'lobby') return;
      if (room.players.length < 2) return 'მინიმუმ 2 მოთამაშე სჭირდება';
      return start(room);
    case 'rematch':
      if (room.state !== 'over' || room.players.length < 2) return;
      return start(room);
  }
  // თამაშის მოქმედებები
  if (room.state !== 'playing') return;
  if (cur(room).id !== c.id) return 'ახლა შენი სვლა არ არის';
  if (m.type === 'roll') return doRoll(room);
  if (m.type === 'keep') return doKeep(room, m.idx);
  if (m.type === 'bank') return doBank(room);
}

// ---------- გაგზავნა ----------
function roomView(r) {
  return {
    id: r.id, name: r.name, state: r.state, target: r.target, hostId: r.hostId, solo: r.solo,
    players: r.players.map(p => ({ id: p.id, name: p.name, bot: p.bot, level: p.level, score: p.score, connected: !isAuto(p) || p.bot })),
    turn: r.turn, phase: r.phase, dice: r.dice, locked: r.locked, rolled: r.rolled, turnScore: r.turnScore,
    seq: r.seq, hot: r.hot, winner: r.winner, log: r.log, chat: r.chat,
  };
}
function view(c) {
  const room = c.roomId && rooms.get(c.roomId);
  const v = { me: { id: c.id, name: c.name }, rooms: [], room: null };
  if (room) v.room = roomView(room);
  else for (const r of rooms.values()) {
    if (!r.solo && r.state === 'lobby' && r.players.length < MAX_PLAYERS)
      v.rooms.push({ id: r.id, name: r.name, count: r.players.length, target: r.target });
  }
  return v;
}
function send(c) {
  if (!c.res) return;
  try { c.res.write('data: ' + JSON.stringify(view(c)) + '\n\n'); } catch (e) {}
}
function pushAll() { for (const c of clients.values()) send(c); }

// ---------- HTTP ----------
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (req.method === 'GET' && url.pathname === '/') {
    fs.readFile(path.join(__dirname, 'index.html'), (err, data) => {
      if (err) { res.writeHead(500); return res.end('index.html ვერ მოიძებნა'); }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(data);
    });
    return;
  }
  if (req.method === 'GET' && url.pathname === '/events') {
    const id = url.searchParams.get('id');
    if (!id || id.length > 40) { res.writeHead(400); return res.end(); }
    let c = clients.get(id);
    if (!c) {
      c = { id, name: 'მოთამაშე' + (100 + Math.floor(Math.random() * 900)), roomId: null, res: null, lastSeen: Date.now() };
      clients.set(id, c);
      const nm = String(url.searchParams.get('name') || '').trim().slice(0, 16);
      if (nm) c.name = nm;
    }
    if (c.res) { try { c.res.end(); } catch (e) {} }
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.write('retry: 1500\n\n');
    c.res = res;
    c.lastSeen = Date.now();
    pushAll();
    req.on('close', () => {
      if (c.res !== res) return;
      c.res = null;
      c.lastSeen = Date.now();
      const room = c.roomId && rooms.get(c.roomId);
      if (room) after(room); else pushAll();
    });
    return;
  }
  if (req.method === 'POST' && url.pathname === '/api') {
    let body = '';
    req.on('data', d => { body += d; if (body.length > 10000) req.destroy(); });
    req.on('end', () => {
      let m;
      try { m = JSON.parse(body); } catch (e) { res.writeHead(400); return res.end(); }
      const c = clients.get(m.id);
      if (!c) { res.writeHead(400); return res.end(); }
      c.lastSeen = Date.now();
      const err = handle(c, m);
      if (err && c.res) { try { c.res.write('event: err\ndata: ' + err + '\n\n'); } catch (e) {} }
      const room = c.roomId && rooms.get(c.roomId);
      if (room) after(room); else pushAll();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end('{}');
    });
    return;
  }
  res.writeHead(404);
  res.end();
});

setInterval(() => {
  const now = Date.now();
  let changed = false;
  for (const c of [...clients.values()]) {
    if (c.res) { try { c.res.write(': ping\n\n'); } catch (e) {} continue; }
    const room = c.roomId && rooms.get(c.roomId);
    const lim = room ? (room.state === 'lobby' ? 20000 : 180000) : 60000;
    if (now - c.lastSeen > lim) {
      if (room) { removePlayer(room, c.id); if (rooms.has(room.id)) after(room); }
      clients.delete(c.id);
      changed = true;
    }
  }
  if (changed) pushAll();
}, 10000);

server.listen(PORT, '0.0.0.0', () => {
  console.log('\n🎲 კამათლის თამაში გაშვებულია!\n');
  console.log('  ამ კომპიუტერზე:   http://localhost:' + PORT);
  for (const list of Object.values(os.networkInterfaces()))
    for (const i of list || []) if (i.family === 'IPv4' && !i.internal) console.log('  ტელეფონიდან/LAN:  http://' + i.address + ':' + PORT);
  console.log('');
});
