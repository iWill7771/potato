// ყაჩაღობანა 2 — LAN თამაში. გაშვება: node server.js
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

// ---------- პარამეტრები (თამამად შეცვალე) ----------
const PORT = Number(process.env.PORT) || 3010;
const GOAL = 30000;            // სუფთა ფული მოსაგებად
const ROUND = 20 * 60;         // რაუნდის ხანგრძლივობა წამებში (ბოლოს „ფედერალური რეიდი“)
const BOT_COPS = 2;            // ბოტი პოლიციელები, 0 = გამორთული
const BOT_DELAY = 6;           // რამდენ წამში რეაგირებს ბოტი განგაშზე
const FEE = 0.3;               // გამთეთრებლის საკომისიო
const PLOT_PRICE = 2000;
const COP_CAP = 4, STASH_CAP = 6000, ACCT_FEE = 500, MOTEL_X = 2500, MOTEL_Y = 660;   // ლენის მოტელი = უსაფრთხო ზონა

const W = 3600, H = 2400, R = 14, CITY = 2470, CELL = 40;
const LAW = CITY + 260;            // კანონის ზონა: Looty Bay + კარიბჭის მოედანი. უდაბნოში (x > LAW) პოლიცია უძლურია
const GATES = [700, 1300, 1900], GATE_HALF = 90;   // ქალაქში შესვლა მხოლოდ კარიბჭეებიდან

const GUNS = {
  pistol:  { name: 'პისტოლეტი', dmg: 22, rate: 0.28, mag: 12, spread: 0.03, pellets: 1, ttl: 0.55, reload: 1.1, price: 300 },
  smg:     { name: 'ავტომატი',  dmg: 14, rate: 0.09, mag: 30, spread: 0.11, pellets: 1, ttl: 0.5,  reload: 1.6, price: 1500 },
  shotgun: { name: 'თოფი',      dmg: 13, rate: 0.8,  mag: 6,  spread: 0.22, pellets: 7, ttl: 0.3,  reload: 2.0, price: 1800 },
  rifle:   { name: 'კარაბინი',  dmg: 45, rate: 0.45, mag: 8,  spread: 0.01, pellets: 1, ttl: 0.9,  reload: 2.0, price: 3500 },
};
const ORDER = ['pistol', 'smg', 'shotgun', 'rifle'];
const CARS = {
  old:    { max: 340, acc: 260, hp: 160 },
  truck:  { max: 300, acc: 200, hp: 380 },
  sport:  { max: 500, acc: 420, hp: 180 },
  police: { max: 420, acc: 340, hp: 260 },
};
const LOOT = {
  bin:   { min: 60,   max: 180,  time: 1.2, cd: 20,  alarm: 0,    skill: false },
  house: { min: 350,  max: 700,  time: 4,   cd: 45,  alarm: 0.3,  skill: true },
  store: { min: 800,  max: 1300, time: 6,   cd: 60,  alarm: 0.65, skill: true },
  bank:  { min: 2000, max: 3000, time: 10,  cd: 100, alarm: 1,    skill: true },
  atm:   { min: 1500, max: 2500, time: 5,   cd: 999, alarm: 1,    skill: true },
  crate: { min: 3000, max: 5000, time: 6,   cd: 999, alarm: 0,    skill: true },
};

// ---------- რუკა ----------
const walls = [], baseSpots = [];
function door(x, y, type) { baseSpots.push({ x, y, type }); }
function building(x, y, w, h, type, loot) {
  walls.push({ x, y, w, h, type });
  if (loot) { const i = baseSpots.length; door(x + w / 2, y + h + 20, loot); baseSpots.push({ x: x + w / 2 - 60, y: y + h + 20, type: 'panel', link: i }); }
}
const BX = [170, 770, 1370, 1970], BW = [460, 460, 460, 360], BY = [170, 770, 1370, 1970], BH = [460, 460, 460, 270];
function houses(c, r) {
  const w = Math.floor(BW[c] / 2) - 40, h = r === 3 ? 170 : 260;
  building(BX[c] + 20, BY[r] + 30, w, h, 'house', 'house');
  building(BX[c] + BW[c] - w - 20, BY[r] + 30, w, h, 'house', 'house');
}
function store(c, r) { building(BX[c] + 40, BY[r] + 30, BW[c] - 80, r === 3 ? 170 : 280, 'store', 'store'); }
houses(0, 0); store(1, 0); houses(2, 0); houses(3, 0);
store(0, 1); store(3, 1); houses(0, 2); houses(3, 2);
houses(2, 3); store(3, 3); store(1, 3);
building(790, 790, 420, 320, 'bank');
building(790, 1390, 420, 300, 'station');
building(1400, 1400, 400, 260, 'gunshop');
building(190, 1990, 420, 160, 'garage');
building(3230, 120, 260, 130, 'motel');
{ let y0 = 0;   // ქალაქის გალავანი კარიბჭეებით
  for (const gy of GATES) { walls.push({ x: CITY - 6, y: y0, w: 12, h: gy - GATE_HALF - y0, type: 'fence' }); y0 = gy + GATE_HALF; }
  walls.push({ x: CITY - 6, y: y0, w: 12, h: H - y0, type: 'fence' }); }
door(900, 1140, 'bank'); baseSpots.push({ x: 960, y: 1140, type: 'panel', link: baseSpots.length - 1 });
for (const [x, y] of [[1460, 860], [1740, 1140], [640, 520], [1240, 640], [1840, 1860], [640, 1640], [2300, 700], [200, 1260]]) door(x, y, 'bin');

const vaultSpot = { x: 1100, y: 1140 };
const gunshop = { x: 1600, y: 1695 };
const garage = { x: 400, y: 2190 };
const launderer = { x: 3360, y: 300 };
const fence = { x: 2660, y: 1300 };   // ლენის ბუდკა — კარიბჭის გასწვრივ, უდაბნოს მხარეს
const station = { x: 1000, y: 1745 };
const teller = { x: 1000, y: 1175 };   // ცენტრალური ბანკის კასა
const PLOT_POS = [[2720, 760], [3340, 760], [2720, 1620], [3340, 1620], [2720, 2140], [3340, 2140]];
const ATM_POS = [[1500, 1000], [660, 300], [2240, 1260], [1260, 2260], [1860, 400]];
const PARK = [
  ['old', 2560, 300], ['old', 2560, 420], ['old', 2560, 540], ['truck', 2560, 660],
  ['old', 650, 400], ['old', 1950, 1000], ['truck', 1350, 2100], ['old', 300, 650], ['sport', 1850, 1960],
  ['police', 850, 1790], ['police', 940, 1790], ['police', 1150, 1790], ['police', 2380, 1150],
];

// ---------- მდგომარეობა ----------
const players = new Map();
let cars = [], bullets = [], bags = [], spots = [], plots = [], fx = [], setts = [];
let calls = [], lennyFee = FEE, lennyIn = 90;   // calls — განგაშის წერტილები პოლიციისთვის
let drill = null, event = null, eventIn = 45, vaultCd = 0, winner = null, timeLeft = ROUND, nextId = 1;

const rand = (a, b) => Math.floor(a + Math.random() * (b - a + 1));
const pick = a => a[Math.floor(Math.random() * a.length)];
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const blocked = (x, y, r) =>
  x < r || y < r || x > W - r || y > H - r ||
  walls.some(w => Math.hypot(x - clamp(x, w.x, w.x + w.w), y - clamp(y, w.y, w.y + w.h)) < r);
const alive = p => !p.dead && !p.jail;
const inLaw = o => o.x < LAW;
const inMotel = o => o.x > MOTEL_X && o.y < MOTEL_Y;
const JT = new Map();   // ციხის ვადა (jail time) — გადადის რაუნდიდან რაუნდში
const humanCops = () => [...players.values()].filter(o => o.role === 'cop' && !o.bot).length;
const zoneOf = o => (o.x < CITY ? 'city' : o.x < LAW ? 'gate' : 'desert');
const copNear = (pt, r) => [...players.values()].some(o => o.role === 'cop' && alive(o) && dist(o, pt) < r);
const sameCrew = (a, b) => a.role === b.role && (a.role === 'cop' || (a.crew && a.crew === b.crew));

function send(sock, obj) {
  if (!sock.destroyed && sock.writable) sock.write(frame(1, Buffer.from(JSON.stringify(obj))));
}
function tell(p, text, c) { if (p && p.sock) send(p.sock, { t: 'msg', text, c }); }
function tellAll(text, c) { for (const p of players.values()) tell(p, text, c); }
function tellCops(text) { for (const p of players.values()) if (p.role === 'cop') tell(p, text, '#8bbcff'); }
function sfx(k, x, y, text, id) { fx.push({ k, x: Math.round(x), y: Math.round(y), text, id }); }

function makeCar(type, x, y, a = -Math.PI / 2, temp = false) {
  const c = { id: nextId++, type, x, y, a, s: 0, hp: CARS[type].hp, driver: null, home: { x, y, a }, idle: 0, bump: 0, gone: 0, siren: false, temp };
  cars.push(c);
  return c;
}

function loadout(p) {
  p.guns = p.role === 'cop' ? ['pistol', 'smg'] : ['pistol'];
  p.ammo = {};
  for (const g of p.guns) p.ammo[g] = GUNS[g].mag;
  Object.assign(p, { weapon: 'pistol', armor: p.role === 'cop' ? 100 : 0, med: 1, decoder: 0, drill: 0, pack: false, reload: 0 });
}
function spawnPoint(role, p) {
  if (role === 'cop') return { x: station.x + rand(-100, 100), y: station.y + rand(-15, 15) };
  const q = p && plots.find(q => q.owner === p.id);          // ბაზის მფლობელი ბაზაზე ცოცხლდება
  if (q) return { x: q.x + rand(-40, 40), y: q.y + 85 };
  return { x: 2650 + rand(-30, 60), y: rand(250, 600) };
}
function revive(p) {
  Object.assign(p, spawnPoint(p.role, p), { hp: 100, dead: 0, jail: 0, wanted: 0, stars: 0, heat: 0, violent: false, mask: false, notor: 0, cargo: 0, stun: 0, safe: 3, act: null, prog: 0, check: null, path: [], car: null, driving: false });
  p.zone = zoneOf(p);
}
function makePlayer(name, role, sock, crew = '') {
  const p = {
    id: nextId++, name, role, sock, bot: !sock, crew, money: 0, cash: 0, bag: 0, a: 0, input: {},
    shootCd: 0, taserCd: 0, hurt: 99, repath: 0, salary: 10, offer: null, bribeCd: 0, rammed: 0,
    roleCd: 0, insp: 0, zt: 0, lmsg: 0, crew0: crew, zone: '', stash: 0, acct: false, title: 0, stitle: 0, unl: {}, staffT: 0,
  };
  loadout(p);
  revive(p);
  players.set(p.id, p);
  return p;
}

function reset() {
  winner = null; timeLeft = ROUND; bullets = []; bags = []; fx = []; cars = []; drill = null; event = null; eventIn = 45; vaultCd = 0; calls = []; lennyFee = FEE; lennyIn = 90;
  spots = baseSpots.map(s => ({ ...s, cd: 0 }));
  plots = PLOT_POS.map(([x, y], i) => ({ x, y, owner: 0, name: '', sec: 1, desk: 0, alerted: 0, st: i >> 1 }));
  setts = [0, 1, 2].map(() => ({ owner: 0, name: '' }));
  for (const [t, x, y] of PARK) makeCar(t, x, y);
  for (const p of players.values()) {
    Object.assign(p, { money: 0, cash: 0, bag: 0, offer: null, roleCd: 0, insp: 0, stash: 0, acct: false, title: 0, stitle: 0, unl: {} });
    loadout(p);
    revive(p);
  }
}

// ---------- დანაშაული, ზიანი, სიკვდილი ----------
function crime(p, stars) {
  if (p.role !== 'robber') return;
  p.stars = Math.max(p.stars, Math.min(3, stars));
  p.wanted = Math.max(p.wanted, 30 + p.stars * 15);
}
function alarm(p, text) {
  crime(p, 1);
  sfx('alarm', p.x, p.y);
  calls.push({ x: Math.round(p.x), y: Math.round(p.y), t: 25 });
  tell(p, 'სიგნალიზაცია ჩაირთო!', '#ff6b6b');
  tellCops(text || `განგაში: ${p.name} ძარცვავს!`);
}
function canHurt(a, b) {
  if (!b || !alive(b) || b.safe > 0 || a === b) return false;
  if (inMotel(b) || (a && inMotel(a))) return false;   // მოტელი უსაფრთხო ზონაა
  if (!a) return true;
  if (a.role === 'cop') return b.role === 'robber' && b.mask && inLaw(b);   // პოლიცია მხოლოდ ნიღბიანს ესვრის
  if (a.role === 'robber' && !a.mask) return false;   // სამოქალაქოს იარაღი არ შეუძლია   // უდაბნოში პოლიციას უფლება არ აქვს
  if (b.role === 'robber' && dist(b, fence) < 130) return false;              // ლენთან ყაჩაღები ერთმანეთს ვერ ესვრიან
  return !(a.crew && sameCrew(a, b));
}
function drop(x, y, v, kind, ttl = 60) {
  if (v > 0) bags.push({ x: x + rand(-14, 14), y: y + rand(-14, 14), v, kind, ttl });
}
function leaveCar(p) {
  const c = cars.find(c => c.id === p.car);
  p.car = null;
  if (!c) return;
  c.driver = null; c.siren = false; c.idle = 0;
  for (const off of [Math.PI / 2, -Math.PI / 2, Math.PI, 0]) {
    const x = c.x + Math.cos(c.a + off) * 36, y = c.y + Math.sin(c.a + off) * 36;
    if (!blocked(x, y, R)) { p.x = x; p.y = y; return; }
  }
}
function die(p, killer) {
  leaveCar(p);
  sfx('die', p.x, p.y);
  if (p.role === 'robber' && (p.mask || p.x >= CITY)) {   // სამოქალაქოს სიკვდილი არაფერს აკარგვინებს
    drop(p.x, p.y, p.bag, 'loot');
    drop(p.x, p.y, p.cash, 'cash');
    if (p.cargo) { drop(p.x, p.y, p.cargo, 'loot'); p.cargo = 0; }
    if (killer && killer.role === 'cop' && p.mask) {
      const reward = 300 + p.stars * 300;
      killer.money += reward;
      tell(killer, `დამნაშავე განეიტრალდა: +$${reward}`, '#7fe08a');
    }
    p.bag = 0; p.cash = 0;
    loadout(p);
  }
  if (killer && killer.role === 'robber' && killer !== p) { crime(killer, killer.stars + 1); killer.violent = true; }
  tellAll(killer ? `${killer.name} ✕ ${p.name}` : `${p.name} დაიღუპა`, '#ccc');
  Object.assign(p, { dead: p.role === 'cop' ? 8 : 5, hp: 0, wanted: 0, stars: 0, mask: false, notor: 0, violent: false, act: null, prog: 0, check: null, driving: false });
}
function damage(target, amount, attacker) {
  if (!canHurt(attacker, target)) return false;
  if (attacker && attacker.role === 'robber') { attacker.violent = true; if (target.x < CITY || target.role === 'cop') crime(attacker, 2); }
  if (target.armor > 0) {
    const soak = Math.min(target.armor, amount * 0.6);
    target.armor -= soak; amount -= soak;
  }
  target.hp -= amount;
  target.hurt = 0;
  sfx('hit', target.x, target.y);
  if (target.hp <= 0) die(target, attacker);
  return true;
}
function damageCar(c, amount, attacker) {
  if (c.gone) return;
  c.hp -= amount;
  if (c.hp > 0) return;
  sfx('boom', c.x, c.y);
  const d = players.get(c.driver);
  if (d) { leaveCar(d); damage(d, 70, attacker); }
  for (const p of players.values()) if (p !== d && alive(p) && dist(p, c) < 90) damage(p, 40, attacker);
  c.gone = 25; c.driver = null; c.s = 0;
}

function arrest(cop, p, surrendered) {
  const taken = p.bag + p.cash, reward = 600 + p.stars * 400 + Math.floor(taken / 2);
  cop.money += reward;
  tell(cop, `დაკავება: +$${reward}`, '#7fe08a');
  tell(p, surrendered ? 'ჩაბარდი. ფული წაგართვეს, აღჭურვილობა შეგრჩა.' : 'დაგაკავეს! G — გირაო $1000', '#8bbcff');
  tellAll(`${cop.name}-მ დააკავა ${p.name}`, '#8bbcff');
  leaveCar(p);
  Object.assign(p, { bag: 0, cash: 0, wanted: 0, stars: 0, mask: false, notor: 0, cargo: 0, violent: false, jail: 25, hp: 100, stun: 0, act: null, prog: 0, check: null, x: station.x, y: station.y });
  sfx('cuff', cop.x, cop.y);
}

// ---------- სროლა ----------
function shoot(p) {
  const g = GUNS[p.weapon];
  if (p.shootCd > 0 || p.reload > 0 || p.car && p.weapon === 'rifle') return;
  if ((p.role === 'robber' && (!p.mask || p.cargo)) || inMotel(p)) return;   // ნიღაბი გჭირდება; ტვირთით/მოტელში ვერ ისვრი
  if (p.ammo[p.weapon] <= 0) { startReload(p); return; }
  p.ammo[p.weapon]--;
  p.shootCd = p.bot ? 0.85 : g.rate;
  const spread = g.spread + (p.bot ? 0.08 : 0);
  for (let i = 0; i < g.pellets; i++) {
    const a = p.a + (Math.random() - 0.5) * 2 * spread;
    bullets.push({ x: p.x, y: p.y, vx: Math.cos(a) * 950, vy: Math.sin(a) * 950, owner: p.id, car: p.car, dmg: p.bot ? 14 : g.dmg, ttl: g.ttl });
  }
  sfx(p.weapon === 'shotgun' || p.weapon === 'rifle' ? 'bigshot' : 'shot', p.x, p.y, null, p.id);
  if (p.role === 'robber' && p.x < CITY) { crime(p, 1); p.violent = true; }
}
function startReload(p) {
  const g = GUNS[p.weapon];
  if (p.reload > 0 || p.ammo[p.weapon] >= g.mag) return;
  p.reload = g.reload;
  sfx('reload', p.x, p.y, null, p.id);
}
function taser(p) {
  if (p.role !== 'cop' || p.taserCd > 0 || p.car || !alive(p)) return;
  p.taserCd = p.bot ? 7 : 5;
  const ex = p.x + Math.cos(p.a) * 170, ey = p.y + Math.sin(p.a) * 170;
  sfx('zap', p.x, p.y);
  fx.push({ k: 'beam', x: Math.round(p.x), y: Math.round(p.y), x2: Math.round(ex), y2: Math.round(ey) });
  for (const o of players.values()) {
    if (o.car || !canHurt(p, o)) continue;
    const d = dist(p, o);
    if (d > 180) continue;
    let diff = Math.atan2(o.y - p.y, o.x - p.x) - p.a;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    if (Math.abs(diff) < 0.25 && clearLine(p, o)) { o.stun = 2.2; o.act = null; o.prog = 0; o.check = null; tell(o, 'ელექტროშოკერი!', '#8bbcff'); return; }
  }
}

// ---------- მოძრაობა და მანქანები ----------
function move(p, dx, dy, speed, dt) {
  const len = Math.hypot(dx, dy);
  if (!len) return;
  const nx = p.x + (dx / len) * speed * dt, ny = p.y + (dy / len) * speed * dt;
  if (!blocked(nx, p.y, R)) p.x = nx;
  if (!blocked(p.x, ny, R)) p.y = ny;
}
function putMask(p) {
  if (p.role !== 'robber' || p.mask || p.car) return;
  if (p.x >= CITY) return tell(p, 'ნიღაბი მხოლოდ Looty Bay-ში გამოიყენება', '#ffb08a');
  p.mask = true; p.notor = 0; sfx('buy', p.x, p.y, null, p.id);
  tell(p, 'ნიღაბი ჩაიცვი — ახლა კრიმინალი ხარ. სტატუსი ქალაქიდან გასვლამდე გრჩება!', '#ff6b6b');
}
function toggleCar(p) {
  if (p.car) return leaveCar(p);
  const c = cars.filter(c => !c.gone && !c.driver && dist(p, c) < 55).sort((a, b) => dist(p, a) - dist(p, b))[0];
  if (!c) return;
  if (c.type === 'police' && p.role === 'robber') { crime(p, 2); tellCops(`${p.name} იტაცებს საპოლიციო მანქანას!`); }
  c.driver = p.id; p.car = c.id; p.x = c.x; p.y = c.y; p.act = null; p.prog = 0; p.check = null;
}
function driveCars(dt) {
  for (const c of cars) {
    if (c.gone) {
      c.gone -= dt;
      if (c.gone <= 0 && !c.temp) Object.assign(c, c.home, { gone: 0, hp: CARS[c.type].hp, s: 0 });
      continue;
    }
    const T = CARS[c.type], d = players.get(c.driver);
    if (c.driver && !d) c.driver = null;
    const k = d && !d.stun ? d.input : {};
    c.bump -= dt;
    if (k.u) c.s += T.acc * dt;
    else if (k.d) c.s -= T.acc * 1.5 * dt;
    else c.s -= c.s * Math.min(1, (d ? 0.9 : 2.5) * dt);
    if (k.brake) c.s -= c.s * Math.min(1, 2 * dt);
    c.s = clamp(c.s, -140, T.max);
    c.a += ((k.r ? 1 : 0) - (k.l ? 1 : 0)) * (k.brake ? 4.2 : 2.7) * dt * clamp(c.s / 150, -1, 1);
    const nx = c.x + Math.cos(c.a) * c.s * dt, ny = c.y + Math.sin(c.a) * c.s * dt;
    let hit = false;
    if (!blocked(nx, c.y, 19)) c.x = nx; else hit = true;
    if (!blocked(c.x, ny, 19)) c.y = ny; else hit = true;
    if (hit) {
      if (Math.abs(c.s) > 200 && c.bump <= 0) { damageCar(c, Math.abs(c.s) * 0.07, null); sfx('crash', c.x, c.y); c.bump = 0.5; }
      c.s *= 1 - Math.min(1, 5 * dt);
    }
    for (const o of cars) {
      if (o === c || o.gone) continue;
      const gap = dist(c, o);
      if (gap >= 40 || !gap) continue;
      const push = (40 - gap) / 2, ux = (c.x - o.x) / gap, uy = (c.y - o.y) / gap;
      if (!blocked(c.x + ux * push, c.y + uy * push, 19)) { c.x += ux * push; c.y += uy * push; }
      if (!blocked(o.x - ux * push, o.y - uy * push, 19)) { o.x -= ux * push; o.y -= uy * push; }
      if (Math.abs(c.s) > 180 && c.bump <= 0) { damageCar(o, Math.abs(c.s) * 0.08, d); damageCar(c, Math.abs(c.s) * 0.05, null); sfx('crash', c.x, c.y); c.bump = 0.5; c.s *= 0.5; }
    }
    if (d) {
      d.x = c.x; d.y = c.y; c.idle = 0;
      if (Math.abs(c.s) > 150)
        for (const o of players.values())
          if (o !== d && !o.car && o.rammed <= 0 && dist(c, o) < 30 && damage(o, Math.abs(c.s) * 0.14, d)) o.rammed = 1;
    } else {
      c.idle += dt;
      if (c.idle > 60 && dist(c, c.home) > 300) {
        if (c.temp) c.gone = 1;
        else Object.assign(c, c.home, { s: 0, hp: CARS[c.type].hp, idle: 0 });
      }
    }
  }
  cars = cars.filter(c => !(c.temp && c.gone));
}

function zoneChange(p, z) {
  if (p.zt > 0) return;
  p.zt = 3;
  if (p.role === 'cop') { if (z === 'desert') tell(p, 'უდაბნოში უფლებამოსილება არ გაქვს', '#8bbcff'); return; }
  if (z === 'city') tell(p, 'Looty Bay — აქ ძარცვა და სროლა დანაშაულია', '#ffb08a');
  else if (z === 'gate') tell(p, p.wanted ? 'კარიბჭე! პოლიცია აქამდე გიდევნის — გაიქეცი უდაბნოსკენ' : (p.bag + p.cash > 0 ? 'კარიბჭე — პოლიცია ჩანთას ჩხრეკს!' : 'კარიბჭე'), '#ffd24a');
  else tell(p, p.wanted ? 'უდაბნოში ხარ — ძებნა სწრაფად იკლებს' : 'უდაბნო — აქ კანონი არ მოქმედებს', '#7fe08a');
}

// ---------- ბოტის გზის ძებნა ----------
const GW = W / CELL, GH = H / CELL;
const solid = [];
for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++)
  solid.push(blocked(i * CELL + CELL / 2, j * CELL + CELL / 2, R + 2));

function findPath(from, to) {
  const cell = o => Math.floor(o.y / CELL) * GW + Math.floor(o.x / CELL);
  const s = cell(from), g = cell(to);
  const prev = new Int32Array(GW * GH).fill(-1);
  const q = [s];
  prev[s] = s;
  for (let h = 0; h < q.length && prev[g] === -1; h++) {
    const c = q[h], i = c % GW;
    for (const n of [i > 0 ? c - 1 : -1, i < GW - 1 ? c + 1 : -1, c - GW, c + GW]) {
      if (n < 0 || n >= GW * GH || prev[n] !== -1 || (solid[n] && n !== g)) continue;
      prev[n] = c;
      q.push(n);
    }
  }
  if (prev[g] === -1) return [];
  const out = [];
  for (let c = g; c !== s; c = prev[c]) out.push({ x: (c % GW) * CELL + CELL / 2, y: Math.floor(c / GW) * CELL + CELL / 2 });
  return out.reverse();
}
function clearLine(a, b) {
  const n = Math.ceil(dist(a, b) / 18);
  for (let i = 1; i < n; i++) if (blocked(a.x + (b.x - a.x) * i / n, a.y + (b.y - a.y) * i / n, 2)) return false;
  return true;
}
const PATROL = [[100, 100], [700, 700], [1300, 700], [1900, 1300], [700, 1900], [1300, 100], [2400, 700], [1900, 2330], [2380, 1300], [2380, 700], [2380, 1900]];

function botThink(p, dt) {
  if (p.car) leaveCar(p);
  let target = null;
  for (const o of players.values())
    if (o.role === 'robber' && o.wanted > 0 && o.heat > BOT_DELAY && alive(o) && inLaw(o) && (!target || dist(p, o) < dist(p, target))) target = o;
  if (!target && (!p.patrol || dist(p, p.patrol) < 40)) { const [x, y] = pick(PATROL); p.patrol = { x, y }; }
  const goal = target || p.patrol;
  p.repath -= dt;
  if (p.repath <= 0) { p.path = findPath(p, goal); p.repath = 0.5; }
  p.input = {};
  const d = dist(p, goal);
  p.driving = !!target && d > (p.driving ? 220 : 420);   // შორს — „მანქანით“
  if (target) {
    const seen = clearLine(p, target);
    p.a = Math.atan2(target.y - p.y, target.x - p.x);
    if (seen && !p.driving) {
      if (!target.car && d < 150 && !target.stun) taser(p);
      if (d < 380 && (target.violent || (target.car && target.stars >= 2))) { if (p.ammo.pistol <= 0) startReload(p); else shoot(p); }
    }
    if (d < (target.car ? 60 : 42) && seen) { p.input.use = true; return; }
  }
  while (p.path.length && dist(p, p.path[0]) < 14) p.path.shift();
  const next = target && d < 60 ? target : p.path[0];
  if (next) {
    if (!target) p.a = Math.atan2(next.y - p.y, next.x - p.x);
    move(p, next.x - p.x, next.y - p.y, p.driving ? 320 : target ? 185 : 95, dt);
  }
}
function balanceBots() {
  const all = [...players.values()];
  const humans = all.filter(p => !p.bot);
  const bots = all.filter(p => p.bot);
  let need = humans.length ? Math.max(0, BOT_COPS - humans.filter(p => p.role === 'cop').length) : 0;
  if (BOT_COPS && humans.some(p => p.stars === 3)) need++;       // სპეცრაზმი
  for (let i = bots.length; i < need; i++) makePlayer('ბოტი პოლიციელი', 'cop', null);
  for (const b of bots.slice(need)) players.delete(b.id);
}

// ---------- მოქმედება (E გეჭიროს) ----------
function space(p) { return (p.pack ? 12000 : 4000) - p.bag; }

function findAction(p) {
  if (p.role === 'cop') {
    for (const o of players.values()) {
      if (o.role !== 'robber' || !o.mask || !alive(o) || !inLaw(o)) continue;
      const c = o.car && cars.find(c => c.id === o.car);
      if (c ? Math.abs(c.s) < 50 && dist(p, o) < 65 : dist(p, o) < 46)
        return { key: 'a' + o.id, time: o.stun ? 0.9 : 1.8, label: 'დაკავება', done: () => arrest(p, o, false) };
    }
    if (drill && dist(p, vaultSpot) < 70)
      return { key: 'disarm', time: 4, label: 'ბურღის გაუქმება', done: () => {
        if (!drill) return;
        drill = null; vaultCd = 60; p.money += 1500;
        tell(p, 'ბურღი გააუქმე: +$1500', '#7fe08a');
        tellAll(`${p.name}-მ ბანკის საცავზე ძარცვა ჩაშალა!`, '#8bbcff');
      } };
    // კარიბჭის ჩხრეკა: ქალაქის კიდეზე ჩანთიანი ყაჩაღი (ძებნილი არ არის) — ნაქურდალის ნახევარი ჩამოერთმევა
    for (const o of players.values()) {
      if (o.role !== 'robber' || o.wanted || !alive(o) || o.car || o.insp > 0 || o.bag + o.cash <= 0) continue;
      if (Math.abs(o.x - CITY) > 200 || dist(p, o) > 46) continue;
      return { key: 'i' + o.id, time: 2.5, label: 'ჩხრეკა', start: () => tell(o, `${p.name} გჩხრეკს! გაიქეცი ან შეიტანე ქრთამი (G)`, '#ff6b6b'), done: () => {
        if (o.bag + o.cash <= 0 || dist(p, o) > 60) return;
        const seized = Math.floor((o.bag + o.cash) / 2);
        const fromBag = Math.min(o.bag, seized); o.bag -= fromBag; o.cash -= seized - fromBag;
        o.insp = 25; p.money += Math.floor(seized / 2);
        tell(p, `ჩხრეკა: ჩამოართვი $${seized}, შენ +$${Math.floor(seized / 2)}`, '#7fe08a');
        tell(o, `პოლიციამ წაგართვა $${seized}`, '#ff6b6b');
      } };
    }
    return null;
  }
  if (p.drill && !drill && vaultCd <= 0 && dist(p, vaultSpot) < 45)
    return { key: 'drill', time: 2, label: 'ბურღის დაყენება', done: () => {
      p.drill--; drill = { t: 25, by: p.id };
      crime(p, 3);
      sfx('alarm', vaultSpot.x, vaultSpot.y);
      calls.push({ x: vaultSpot.x, y: vaultSpot.y, t: 40 });
      tellAll(`ბანკის საცავს ბურღავენ! (${p.name}) ოქრო 25 წამში`, '#ffd24a');
    } };
  const s = spots.find(s => s.cd <= 0 && !(s.type === 'panel' && s.off > 0) && dist(p, s) < 45);   // გამორთული პანელი აღარ ითვლება
  if (s && s.type === 'panel') return { key: s, time: 2.5, label: 'სიგნალიზაციის პანელის გამორთვა', done: () => {
    if (s.off > 0) return;
    const t = spots[s.link]; if (t) t.off = 90;
    s.off = 90;   // თვითონ პანელიც „გამორთულად“ მოინიშნოს — აღდგენამდე ვეღარ გამოიყენება
    tell(p, 'სიგნალიზაცია 90 წამით გამოირთო', '#7fe08a');
  } };
  if (s && !p.mask && ['house', 'store', 'bank', 'atm'].includes(s.type)) return { key: 'nomask', time: 0, label: 'ძარცვისთვის ნიღაბი გჭირდება (X)' };
  if (s) {
    const L = LOOT[s.type];
    if (space(p) <= 0) return { key: 'full', time: 0, label: 'ჩანთა სავსეა — ჩააბარე' };
    const staffed = s.type === 'store' || s.type === 'bank';
    return { key: s, time: L.time, skill: L.skill, staff: staffed, label: staffed ? 'ძარცვა (მარჯვენა ღილაკი — პერსონალზე დამიზნება)' : 'ძარცვა',
      start: () => { if (L.alarm && !(s.off > 0) && !(s.alarmT > 0) && Math.random() < L.alarm) { s.alarmT = rand(10, 15); s.by = p.id; } },
      done: () => {
        if (s.type === 'crate') {   // ტვირთი ხელში მიგაქვს: ნელა დადიხარ, ვერ ისვრი
          p.cargo = rand(L.min, L.max); s.cd = L.cd;
          tell(p, 'ტვირთი ხელში გიჭირავს! გაყიდე ფენსთან (60%) ან გახსენი საკუთარ ბაზაზე (100% + აფთიაქი და დეკოდერი)', '#ffd24a');
          if (s === event) { tellAll(`${p.name}-მ აიღო ტვირთი`, '#ffd24a'); event = null; }
          return;
        }
        const rr = Math.random(), mult = rr < 0.03 ? 5 : rr < 0.15 ? 2.5 : rr < 0.4 ? 1.5 : 1;   // ნაცრისფერი / მწვანე / იისფერი / ოქროსფერი
        const v = Math.min(space(p), Math.floor(rand(L.min, L.max) * mult));
        p.bag += v; s.cd = L.cd;
        if (s.type !== 'bin') p.notor = Math.min(5, p.notor + 1);
        if (mult > 1) tell(p, mult >= 5 ? 'ოქროსფერი ნადავლი!' : mult >= 2.5 ? 'იშვიათი (იისფერი) ნადავლი' : 'კარგი (მწვანე) ნადავლი', '#ffd24a');
        sfx('cash', p.x, p.y, `+$${v}`);
        if (s === event) { tellAll(`${p.name}-მ აიღო ${s.type === 'atm' ? 'ბანკომატის ფული' : 'ტვირთი'}`, '#ffd24a'); event = null; }
      } };
  }
  const plot = plots.find(q => dist(p, q) < 80);
  if (!plot) return null;
  const st = setts[plot.st], owner = players.get(plot.owner), has = plots.some(q => q.owner === p.id);
  if (!st.owner) {
    if (!p.stitle || has) return { key: 'nost', time: 0, label: 'უპატრონო დასახლება — Settlement Title გჭირდება (ლენის მოტელი)' };
    return { key: st, time: 2, label: 'დასახლების გამოცხადება (Settlement Title)', done: () => {
      if (!p.stitle || st.owner) return;
      p.stitle--; st.owner = p.id; st.name = p.name;
      Object.assign(plot, { owner: p.id, name: p.name, sec: 1, desk: 0 });
      tell(p, 'დასახლება შენია! უფასო ნაკვეთი მიიღე; სხვები ქირას გიხდიან და გათეთრებიდან ბეგარას აგირიცხავენ', '#7fe08a');
    } };
  }
  if (!owner) {
    if (has) return null;
    if (!p.title) return { key: 'notitle', time: 0, label: 'ქირავდება — Land Plot Title გჭირდება (ლენის მოტელი: გახსნა, მერე ყიდვა)' };
    return { key: plot, time: 1.5, label: 'ნაკვეთის დაქირავება', done: () => {
      if (!p.title || plot.owner) return;
      p.title--; Object.assign(plot, { owner: p.id, name: p.name, sec: 1, desk: 0 });
      tell(p, 'ბაზა შენია (ტრეილერი)! აქ მოტანილი ფული უფასოდ თეთრდება (ბანკის ანგარიში გჭირდება). U — დაცვა', '#7fe08a');
    } };
  }
  if (owner === p || sameCrew(owner, p)) return null;
  if (!p.decoder) return { key: 'nodec', time: 0, label: 'გასატეხად დეკოდერი გჭირდება' };
  return { key: plot, time: 4, skill: true, label: `ბაზის გატეხვა (დაცვა ${plot.sec})`,
    start: () => { tell(owner, `შენს ბაზას ტეხავს ${p.name}!`, '#ff6b6b'); crime(p, 1); },
    done: () => {
      p.decoder--; plot.sec--;
      if (plot.sec > 0) return tell(p, `კიდევ ${plot.sec} დეკოდერი სჭირდება`);
      const v = Math.floor(plot.desk);
      p.cash += v; plot.desk = 0; plot.sec = 1;
      sfx('cash', p.x, p.y, `+$${v}`);
      tell(owner, `ბაზა გაგიძარცვეს: -$${v}`, '#ff6b6b');
    } };
}
function interact(p, dt) {
  const a = p.input.use && !p.car && !p.stun ? findAction(p) : null;
  if (!a || !a.time) { p.act = null; p.prog = 0; p.check = null; return; }
  if (p.act !== a.key) {
    p.act = a.key; p.prog = 0; p.check = null;
    if (a.start) a.start();
  }
  p.need = a.time;
  p.prog += dt;
  if (a.staff) {   // პერსონალი მიზანში უნდა გეჭიროს, თორემ განგაშს ატეხავენ
    if (p.input.aim) p.staffT = 0;
    else if ((p.staffT = (p.staffT || 0) + dt) > 2.5) { p.staffT = 0; alarm(p, `${p.name}-ს პერსონალი განგაშს ატეხს!`); }
  }
  if (a.skill) {
    if (!p.check) p.check = { z: 0.35 + Math.random() * 0.45, w: 0.17, t: 0, used: 0 };
    p.check.t += dt;
    if (p.check.used && (p.check.used -= dt) <= 0) p.check = null;
  }
  if (p.prog >= p.need) { p.act = null; p.prog = 0; p.check = null; a.done(); }
}
function skillCheck(p) {
  const c = p.check;
  if (!c || c.used) return;
  const pos = (c.t / 1.3) % 1;
  c.used = 0.9;
  if (pos >= c.z - 0.03 && pos <= c.z + c.w + 0.03) { p.prog += p.need * 0.3; sfx('good', p.x, p.y, 'ზუსტად!', p.id); }
  else { sfx('bad', p.x, p.y, 'აცდა!', p.id); alarm(p, `ხმაური: ${p.name} საკეტს ტეხავს!`); }
}

// ---------- ყიდვა ----------
function pay(p, price) {
  if (p.cash + p.money < price) return false;
  const fromCash = Math.min(p.cash, price);
  p.cash -= fromCash; p.money -= price - fromCash;
  return true;
}
function shopAt(p) {
  if (p.car) return null;
  if (dist(p, gunshop) < 75) return 'gun';
  if (p.role !== 'robber') return null;
  if (dist(p, garage) < 75) return 'garage';
  if (dist(p, launderer) < 90) return 'motel';
  if (dist(p, teller) < 70) return 'bank';
  return null;
}
function shopItems(p, where) {
  const it = (id, name, price, off) => ({ id, name, price, off: !!off });
  if (where === 'gun') {
    const list = ['pistol', 'smg', 'shotgun', 'rifle'].filter(g => !p.guns.includes(g)).map(g => it(g, GUNS[g].name, GUNS[g].price));
    list.push(it('armor', 'ჯავშანი', 500, p.armor >= 100), it('med', `აფთიაქი (${p.med}/3)`, 150, p.med >= 3));
    if (p.role === 'robber') list.push(it('pack', 'დიდი ზურგჩანთა', 1200, p.pack));
    return list;
  }
  if (where === 'garage') return [it('sport', 'სპორტული მანქანა', 3500), it('truck', 'ჯიპი (გამძლე)', 2000)];
  if (where === 'lenny') {
    const rate = lennyFee + 0.1, nerv = copNear(fence, 220);
    return [it('launder', `ლენი: გათეთრება $${p.cash} → $${Math.floor(p.cash * (1 - rate))} (${Math.round(rate * 100)}%)`, 0, !p.cash || nerv),
      it('decoder', `დეკოდერი (${p.decoder})`, 800, p.decoder >= 5 || nerv), it('med', `აფთიაქი (${p.med}/3)`, 200, p.med >= 3 || nerv)];
  }
  if (where === 'bank') return [it('acct', 'ანგარიშის გახსნა (გასათეთრებლად და ქრთამისთვის)', ACCT_FEE, p.acct)];
  const doc = (id, name, un, pr, have) => p.unl[id] ? it(id, `${name}: ყიდვა (გაქვს ${have})`, pr, have >= 1) : it('unlock:' + id, `${name}: გახსნა`, un);
  return [
    it('launder', `ლენი: გათეთრება $${p.cash} → $${Math.floor(p.cash * (1 - lennyFee))} (საკომისიო ${Math.round(lennyFee * 100)}%)` + (p.acct ? '' : ' · ანგარიში გჭირდება'), 0, !p.cash || !p.acct),
    it('stash', `სეიფი: ჩადება (${p.stash}/${STASH_CAP})`, 0, !p.cash || p.stash >= STASH_CAP),
    it('unstash', `სეიფიდან აღება $${p.stash}`, 0, !p.stash),
    doc('title', 'Land Plot Title', 500, 1500, p.title),
    doc('stitle', 'Settlement Title', 1000, 2500, p.stitle),
    it('drill', `საცავის ბურღი (${p.drill})`, 3000, p.drill >= 1),
    it('decoder', `დეკოდერი — საეჭვო კარი (${p.decoder})`, 600, p.decoder >= 5),
  ];
}
function buy(p, id) {
  const where = shopAt(p);
  const item = where && shopItems(p, where).find(i => i.id === id);
  if (!item || item.off) return;
  if (where === 'lenny' && copNear(fence, 220)) return tell(p, 'ლენი ნერვიულობს — პოლიციელი ახლოსაა', '#ff6b6b');
  if (!pay(p, item.price)) return tell(p, `საკმარისი ფული არ გაქვს ($${item.price})`);
  if (GUNS[id]) { p.guns.push(id); p.guns.sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b)); p.ammo[id] = GUNS[id].mag; p.weapon = id; p.reload = 0; }
  else if (id === 'armor') p.armor = 100;
  else if (id === 'med') p.med++;
  else if (id === 'pack') p.pack = true;
  else if (id === 'drill') { p.drill++; tell(p, 'ბურღი ბანკის საცავთან დააყენე (ყვითელი რომბი)', '#ffd24a'); }
  else if (id === 'decoder') p.decoder++;
  else if (id.startsWith('unlock:')) { p.unl[id.slice(7)] = true; tell(p, 'გაიხსნა — ახლა შეგიძლია იყიდო', '#7fe08a'); }
  else if (id === 'title') p.title++;
  else if (id === 'stitle') p.stitle++;
  else if (id === 'acct') { p.acct = true; tell(p, 'ანგარიში გაიხსნა — ახლა შეგიძლია გაათეთრო და ქრთამი გადაიხადო', '#7fe08a'); }
  else if (id === 'stash') { const v = Math.min(p.cash, STASH_CAP - p.stash); p.stash += v; p.cash -= v; }
  else if (id === 'unstash') { p.cash += p.stash; p.stash = 0; }
  else if (id === 'launder') { const v = Math.floor(p.cash * (1 - (where === 'lenny' ? lennyFee + 0.1 : lennyFee))); p.money += v; p.cash = 0; sfx('cash', p.x, p.y, `+$${v}`); }
  else makeCar(id, garage.x + rand(-60, 60), 2300, 0, true);
  sfx('buy', p.x, p.y, null, p.id);
}

// ---------- როლის შეცვლა (ყველას შეუძლია ითამაშოს ორივე მხარეს) ----------
function swapRole(p) {
  if (p.roleCd > 0) return tell(p, `როლის შეცვლა ${Math.ceil(p.roleCd)}წ-ში`, '#8bbcff');
  if (p.role === 'robber' && humanCops() >= COP_CAP) return tell(p, 'პოლიციის ლიმიტი: მაქსიმუმ ' + COP_CAP + ' ოფიცერი', '#8bbcff');
  const ok = p.dead || (alive(p) && !p.car && dist(p, station) < 150);
  if (!ok) return tell(p, 'როლის შესაცვლელად მიდი პოლიციის განყოფილებასთან (ან სიკვდილის შემდეგ დააჭირე T)', '#8bbcff');
  leaveCar(p);
  if (p.role === 'robber') {
    drop(p.x, p.y, p.bag, 'loot'); drop(p.x, p.y, p.cash, 'cash');
    for (const q of plots) if (q.owner === p.id) { p.money += Math.floor(q.desk); Object.assign(q, { owner: 0, name: '', sec: 1, desk: 0 }); }
    for (const s of setts) if (s.owner === p.id) Object.assign(s, { owner: 0, name: '' });
    p.crew0 = p.crew || p.crew0;
    p.role = 'cop'; p.crew = '';
  } else { p.role = 'robber'; p.crew = p.crew0 || ''; }
  Object.assign(p, { bag: 0, cash: 0, roleCd: 60, offer: null, taserCd: 0 });
  loadout(p); revive(p);
  tellAll(`${p.name} ახლა ${p.role === 'cop' ? 'პოლიციელია' : 'ყაჩაღია'}`, '#8bbcff');
}

// ---------- ქრთამი ----------
function bribe(p) {
  if (p.role !== 'robber' || p.bribeCd > 0) return;
  if (p.jail) { if (pay(p, 1000)) { revive(p); tell(p, 'გირაოთი გამოხვედი'); } else tell(p, 'გირაოსთვის $1000 გჭირდება'); return; }
  if (!p.wanted || p.dead) return;
  if (!p.acct) return tell(p, 'ქრთამისთვის ბანკის ანგარიში გჭირდება', '#ff6b6b');
  const cop = [...players.values()].filter(o => o.role === 'cop' && alive(o) && dist(p, o) < 220).sort((a, b) => dist(p, a) - dist(p, b))[0];
  if (!cop) return tell(p, 'ახლოს პოლიციელი არ არის');
  const price = Math.max(1, p.stars) * 600;
  if (p.cash + p.money < price) return tell(p, `ქრთამისთვის $${price} გჭირდება`);
  p.bribeCd = 8;
  if (cop.bot) {
    if (Math.random() < 0.6) acceptBribe(cop, p, price);
    else { tell(p, 'პოლიციელმა ქრთამზე უარი თქვა!', '#ff6b6b'); crime(p, p.stars + 1); }
  } else {
    cop.offer = { from: p.id, price, t: 8 };
    tell(cop, `${p.name} გთავაზობს ქრთამს $${price} — Y თანხმობა`, '#ffd24a');
    tell(p, 'შეთავაზება გაიგზავნა');
  }
}
function acceptBribe(cop, p, price) {
  if (!p || !alive(p) || !p.wanted || !pay(p, price)) return;
  cop.money += price;
  p.wanted = 0; p.stars = 0; p.violent = false;
  tell(p, `ქრთამი მიღებულია: -$${price}`, '#7fe08a');
  tell(cop, `ქრთამი: +$${price}`, '#7fe08a');
}

// ---------- მთავარი ციკლი ----------
function startEvent() {
  const atm = Math.random() < 0.5;
  const [x, y] = atm ? pick(ATM_POS) : [rand(2600, 3500), pick([rand(950, 1050), rand(1850, 1950)])];
  event = { x, y, type: atm ? 'atm' : 'crate', cd: 0, left: 60 };
  spots.push(event);
  tellAll(atm ? 'ინფორმაცია: ბანკომატი სავსეა! (60 წამი)' : 'უდაბნოში ძვირფასი ტვირთი ჩამოაგდეს! (60 წამი)', '#ffd24a');
  sfx('event', x, y);
}

function step(dt) {
  balanceBots();
  if (winner || !players.size) return;
  timeLeft -= dt;
  vaultCd -= dt;
  spots.forEach(s => { s.cd = Math.max(0, s.cd - dt); if (s.off > 0) s.off -= dt; if (s.alarmT > 0 && (s.alarmT -= dt) <= 0) { const o = players.get(s.by); if (o) alarm(o); } });
  bags = bags.filter(b => (b.ttl -= dt) > 0);
  calls = calls.filter(c => (c.t -= dt) > 0);
  if ((lennyIn -= dt) <= 0) {   // ლენის ფასები იცვლება
    lennyIn = 120; lennyFee = +(0.2 + Math.random() * 0.2).toFixed(2);
    tellAll(`ლენის საკომისიო: ${Math.round(lennyFee * 100)}%`, '#ffd24a');
  }

  if (event) { event.left -= dt; if (event.left <= 0) event = null; }
  spots = spots.filter(s => (s.type !== 'atm' && s.type !== 'crate') || s === event);
  if (!event && (eventIn -= dt) <= 0) { startEvent(); eventIn = rand(70, 110); }

  if (drill) {   // ბანდის წევრები ბურღს აჩქარებენ
    const by = players.get(drill.by);
    if (!by) drill = null;
    else { let rate = 1; for (const o of players.values()) if (o !== by && o.role === 'robber' && alive(o) && sameCrew(by, o) && dist(o, vaultSpot) < 130) rate += 0.5; drill.t -= dt * rate; }
  }
  if (drill && drill.t <= 0) {
    drill = null; vaultCd = 180;
    for (let i = 0; i < 8; i++) drop(vaultSpot.x + rand(-60, 60), vaultSpot.y + rand(10, 50), 1500, 'gold', 45);
    sfx('boom', vaultSpot.x, vaultSpot.y);
    tellAll('საცავი გაიხსნა! ოქრო გზაზე ყრია!', '#ffd24a');
  }

  const all = [...players.values()];
  for (const p of all) {
    p.shootCd -= dt; p.taserCd -= dt; p.bribeCd -= dt; p.rammed -= dt; p.hurt += dt;
    p.roleCd = Math.max(0, p.roleCd - dt); p.insp = Math.max(0, p.insp - dt); p.zt = Math.max(0, p.zt - dt); p.lmsg = Math.max(0, p.lmsg - dt);
    p.safe = Math.max(0, p.safe - dt);
    p.stun = Math.max(0, p.stun - dt);
    if (p.offer && (p.offer.t -= dt) <= 0) p.offer = null;
    if (p.reload > 0 && (p.reload -= dt) <= 0) { p.reload = 0; p.ammo[p.weapon] = GUNS[p.weapon].mag; }
    if (p.role === 'cop' && !p.bot && (p.salary -= dt) <= 0) { p.salary = 10; p.money += 80; }
    if (p.dead) { if ((p.dead -= dt) <= 0) revive(p); continue; }
    if (p.jail) { if ((p.jail -= dt) <= 0) revive(p); continue; }

    if (p.wanted) {
      const watched = all.some(o => o.role === 'cop' && alive(o) && dist(o, p) < 300 && clearLine(o, p));
      if (p.x >= LAW) p.wanted = Math.max(0, p.wanted - dt * 4);   // უდაბნოში ძებნა სწრაფად ქრება
      else if (!watched) p.wanted = Math.max(0, p.wanted - dt);
      p.heat += dt;
      if (!p.wanted) { p.stars = 0; p.violent = false; tell(p, 'პოლიციას კვალი აერია', '#7fe08a'); }
    } else p.heat = 0;
    if (p.hurt > 7) p.hp = Math.min(100, p.hp + 5 * dt);
    if (p.hp < 100 && plots.some(q => q.owner === p.id && dist(q, p) < 90)) p.hp = Math.min(100, p.hp + 8 * dt);   // ბაზაზე ისვენებ
    if (p.mask && p.x >= CITY) { p.mask = false; p.wanted = 0; p.stars = 0; p.violent = false; tell(p, 'Looty Bay დატოვე — კრიმინალის სტატუსი მოიხსნა', '#7fe08a'); }
    const z = zoneOf(p);
    if (z !== p.zone) { zoneChange(p, z); p.zone = z; }

    if (p.bot) { if (!p.stun) botThink(p, dt); }
    else if (!p.stun) {
      const k = p.input;
      if (!p.car) move(p, !!k.r - !!k.l, !!k.d - !!k.u, p.cargo ? 115 : 170, dt);
      if (k.fire) shoot(p);
    }
    interact(p, dt);
  }
  driveCars(dt);

  for (const p of players.values()) {
    if (p.role !== 'robber' || !alive(p)) continue;
    bags = bags.filter(b => {
      if (dist(p, b) > 30) return true;
      const v = b.kind === 'cash' ? b.v : Math.min(b.v, space(p));
      if (v <= 0) return true;
      if (b.kind === 'cash') p.cash += v; else p.bag += v;
      if (b.kind === 'gold' && p.x < CITY) crime(p, 2);
      sfx('cash', p.x, p.y, `+$${v}`);
      b.v -= v;
      return b.v > 0;
    });
    if ((p.bag > 0 || p.cargo > 0) && dist(p, fence) < 70) {
      if (copNear(fence, 220)) { if (p.lmsg <= 0) { tell(p, 'ლენი ნერვიულობს — პოლიციელი ახლოსაა, ვერ ჩაგიბარებს', '#ff6b6b'); p.lmsg = 4; } }
      else {
        const bonus = [1, 1, 1.1, 1.2, 1.35, 1.5][p.notor] || 1, v = Math.floor((p.bag + p.cargo * 0.6) * bonus);
        drop(fence.x + 46, fence.y + 40, v, 'cash', 25);   // ფული დახლზე რჩება — თვითონ უნდა აიღო
        sfx('cash', p.x, p.y, `გაიყიდა $${v}`);
        tell(p, `ფენსმა $${v} გადაგიხადა (ცნობადობა ×${bonus}). ფული დახლზეა — აიღე და გაიქეცი!`, '#ffd24a');
        p.bag = 0; p.cargo = 0; p.notor = 0;
      }
    }
    const plot = plots.find(q => dist(p, q) < 80);
    const owner = plot && players.get(plot.owner);
    if (p.cash > 0 && owner && (owner === p || sameCrew(owner, p))) {
      plot.desk += p.cash;
      sfx('cash', p.x, p.y, `სეიფში $${p.cash}`);
      p.cash = 0;
    }
    if (p.cargo > 0 && owner && (owner === p || sameCrew(owner, p))) {   // ხელსაწყოების მაგიდა: ტვირთი იხსნება
      plot.desk += p.cargo; sfx('cash', p.x, p.y, `ტვირთი გაიხსნა +$${p.cargo}`);
      p.med = Math.min(3, p.med + 1); p.decoder++; p.cargo = 0;
    }
  }
  for (const q of plots) {
    if (!q.owner) continue;
    const owner = players.get(q.owner);
    if (!owner) { Object.assign(q, { owner: 0, name: '', sec: 1, desk: 0 }); continue; }
    if (!owner.acct) continue;   // ანგარიშის გარეშე გათეთრება არ მუშაობს
    const v = Math.min(q.desk, 70 * dt), so = players.get(setts[q.st].owner), tax = so && so !== owner ? v * 0.12 : 0;
    q.desk -= v; owner.money += v - tax; if (so) so.money += tax;
  }

  for (const s of setts) if (s.owner && !players.has(s.owner)) s.owner = 0;
  bullets = bullets.filter(b => {
    b.ttl -= dt;
    const owner = players.get(b.owner);
    for (let i = 0; i < 5; i++) {   // პატარა ნაბიჯები, რომ ტყვია არ „გადახტეს“
      b.x += b.vx * dt / 5; b.y += b.vy * dt / 5;
      if (blocked(b.x, b.y, 2)) { sfx('spark', b.x, b.y); return false; }
      for (const c of cars) {
        if (c.gone || c.id === b.car || dist(b, c) > 21) continue;
        const d = players.get(c.driver);
        if (!d && c.type === 'police' && owner && owner.role === 'cop') continue;
        if (d && owner && !canHurt(owner, d)) continue;
        damageCar(c, b.dmg, owner);
        sfx('spark', b.x, b.y);
        if (d && !c.gone) damage(d, b.dmg * 0.3, owner);
        return false;
      }
      for (const o of players.values())
        if (!o.car && dist(b, o) <= R + 3 && owner && damage(o, b.dmg, owner)) return false;
    }
    return b.ttl > 0;
  });

  for (const p of players.values()) p.money = Math.max(0, p.money);
  const humans = [...players.values()].filter(p => !p.bot);
  let champ = humans.find(p => p.money >= GOAL);
  if (!champ && timeLeft <= 0) champ = humans.sort((a, b) => b.money - a.money)[0];
  if (champ) {
    winner = champ.name;
    tellAll(timeLeft <= 0 ? `ფედერალური რეიდი! ყველაზე მდიდარი: ${champ.name}` : `${champ.name}-მ მოიგო!`, '#ffd24a');
    for (const h of humans) {   // ფედერალური რეიდი: ქონება ციხის ვადად იქცევა და რჩება
      const yrs = Math.min(40, Math.floor((h.money + h.stash + h.cash + h.bag) / 500));
      JT.set(h.name, (JT.get(h.name) || 0) + yrs);
      tell(h, `ფედერალური რეიდი: ქონება გაგიმართლეს — +${yrs} წელი ციხე (სულ ${JT.get(h.name)})`, '#8bbcff');
    }
    setTimeout(reset, 10000);
  }
}

// ---------- მდგომარეობის გაგზავნა ----------
function snapshot() {
  const r = Math.round;
  return {
    t: 's', winner, time: Math.max(0, Math.ceil(timeLeft)),
    players: [...players.values()].map(p => ({
      id: p.id, name: p.name, crew: p.crew, role: p.role, bot: p.bot, x: r(p.x), y: r(p.y), a: +p.a.toFixed(2), hp: r(p.hp), armor: r(p.armor),
      money: r(p.money), stars: p.stars, wanted: Math.ceil(p.wanted), dead: Math.ceil(p.dead), jail: Math.ceil(p.jail),
      prog: p.prog ? +Math.min(1, p.prog / p.need).toFixed(2) : 0, car: p.car, weapon: p.weapon, stun: p.stun > 0, safe: p.safe > 0, driving: p.driving, mask: p.mask, notor: p.notor,
    })),
    cars: cars.filter(c => !c.gone).map(c => ({ id: c.id, type: c.type, x: r(c.x), y: r(c.y), a: +c.a.toFixed(2), s: r(c.s), hp: +(c.hp / CARS[c.type].hp).toFixed(2), siren: c.siren, driver: c.driver })),
    bullets: bullets.map(b => ({ x: r(b.x), y: r(b.y), vx: r(b.vx), vy: r(b.vy) })),
    bags: bags.map(b => ({ x: r(b.x), y: r(b.y), kind: b.kind })),
    spots: spots.map(s => ({ x: s.x, y: s.y, type: s.type, cd: Math.ceil(s.cd), off: s.off > 0 ? Math.ceil(s.off) : 0 })),
    plots: plots.map(q => ({ x: q.x, y: q.y, owner: q.owner, name: q.name, sec: q.sec, desk: r(q.desk), st: q.st })),
    setts: setts.map(s => ({ owner: s.owner, name: s.name })),
    event: event && { x: event.x, y: event.y, left: Math.ceil(event.left) },
    drill: drill && Math.ceil(drill.t), vault: vaultCd <= 0, lenny: { fee: lennyFee, nervous: copNear(fence, 220) },
    fx,
  };
}
function personal(p) {
  const where = alive(p) ? shopAt(p) : null;
  const a = alive(p) && !p.car ? findAction(p) : null;
  return {
    cash: Math.floor(p.cash), bag: p.bag, cap: p.pack ? 12000 : 4000, guns: p.guns, ammo: p.ammo[p.weapon], reload: p.reload > 0,
    stash: p.stash, acct: p.acct, title: p.title, stitle: p.stitle, cargo: Math.floor(p.cargo || 0), notor: p.notor || 0, jt: JT.get(p.name) || 0, motel: inMotel(p),
    med: p.med, decoder: p.decoder, drill: p.drill, taser: Math.max(0, Math.ceil(p.taserCd)),
    check: p.check && { z: p.check.z, w: p.check.w, pos: (p.check.t / 1.3) % 1, used: !!p.check.used },
    shop: where && { where, items: shopItems(p, where) },
    action: a && a.label, offer: p.offer && p.offer.price,
    calls: p.role === 'cop' ? calls.map(c => ({ x: c.x, y: c.y })) : [], roleCd: Math.ceil(p.roleCd), atStation: alive(p) && !p.car && dist(p, station) < 150,
  };
}

// ---------- ქსელი (WebSocket დამატებითი პაკეტების გარეშე) ----------
function frame(opcode, data) {
  const n = data.length;
  let head;
  if (n < 126) head = Buffer.from([0x80 | opcode, n]);
  else if (n < 65536) { head = Buffer.from([0x80 | opcode, 126, 0, 0]); head.writeUInt16BE(n, 2); }
  else { head = Buffer.alloc(10); head[0] = 0x80 | opcode; head[1] = 127; head.writeBigUInt64BE(BigInt(n), 2); }
  return Buffer.concat([head, data]);
}

function onMessage(sock, msg) {
  try { handle(sock, msg); } catch (e) { console.error('onMessage შეცდომა:', e); }
}
function handle(sock, msg) {
  let m;
  try { m = JSON.parse(msg); } catch { return; }
  if (!m || typeof m !== 'object') return;
  const p = players.get(sock.pid);
  if (m.t === 'join' && !p) {
    const name = String(m.name || '').trim().slice(0, 14) || 'მოთამაშე';
    let role = m.role === 'cop' ? 'cop' : 'robber';
    if (role === 'cop' && humanCops() >= COP_CAP) role = 'robber';
    const crewName = String(m.crew || '').trim().slice(0, 10);
    const np = makePlayer(name, role, sock, role === 'robber' ? crewName : '');
    np.crew0 = crewName;
    sock.pid = np.id;
    send(sock, { t: 'init', id: np.id, W, H, CITY, LAW, gates: GATES, walls, fence, gunshop, garage, launderer, teller, vault: vaultSpot, GOAL });
    tellAll(`${name} შემოუერთდა`);
    return;
  }
  if (!p) return;
  if (m.t === 'in') {
    p.input = m.k && typeof m.k === 'object' ? m.k : {};
    if (Number.isFinite(m.a)) p.a = m.a;
    return;
  }
  if (m.t === 'chat') {
    const text = String(m.text || '').trim().slice(0, 80);
    if (text) tellAll(`${p.name}: ${text}`, '#ffffff');
    return;
  }
  if (m.t === 'g') return bribe(p);
  if (m.t === 'role') return swapRole(p);
  if (!alive(p) || p.stun) return;
  if (m.t === 'mask') putMask(p);
  if (m.t === 'f') toggleCar(p);
  if (m.t === 'sk') skillCheck(p);
  if (m.t === 'r') startReload(p);
  if (m.t === 'taser') taser(p);
  if (m.t === 'weapon' && p.guns.includes(m.w) && p.weapon !== m.w) { p.weapon = m.w; p.reload = 0; p.shootCd = 0.25; }
  if (m.t === 'buy') buy(p, String(m.item));
  if (m.t === 'med' && p.med > 0 && p.hp < 100) { p.med--; p.hp = Math.min(100, p.hp + 60); sfx('buy', p.x, p.y, null, p.id); }
  if (m.t === 'q') {
    if (p.role === 'cop') { const c = cars.find(c => c.id === p.car); if (c && c.type === 'police') c.siren = !c.siren; return; }
    if (!p.mask) return;
    const cop = [...players.values()].find(o => o.role === 'cop' && alive(o) && dist(p, o) < 200);
    if (cop) arrest(cop, p, true); else tell(p, 'ახლოს პოლიციელი არ არის');
  }
  if (m.t === 'y' && p.offer) { acceptBribe(p, players.get(p.offer.from), p.offer.price); p.offer = null; }
  if (m.t === 'u') {
    const q = plots.find(q => q.owner === p.id && dist(p, q) < 80);
    if (!q || q.sec >= 4) return;
    const price = q.sec * 1000;
    if (!pay(p, price)) return tell(p, `გაძლიერებას $${price} სჭირდება`);
    q.sec++;
    tell(p, `ბაზის დაცვა: ${q.sec}`, '#7fe08a');
  }
}

const server = http.createServer((req, res) => {
  if (req.url.split('?')[0] !== '/') { res.writeHead(404); return res.end(); }
  fs.readFile(path.join(__dirname, 'index.html'), (err, data) => {
    if (err) { res.writeHead(500); return res.end('index.html not found'); }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(data);
  });
});

server.on('upgrade', (req, sock) => {
  const key = req.headers['sec-websocket-key'];
  if (!key) return sock.destroy();
  const accept = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  sock.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
  sock.setNoDelay(true);
  let buf = Buffer.alloc(0);
  sock.on('data', chunk => {
    buf = Buffer.concat([buf, chunk]);
    while (buf.length >= 6) {
      const opcode = buf[0] & 0x0f;
      let len = buf[1] & 0x7f, off = 2;
      if (len === 127 || !(buf[1] & 0x80)) return sock.destroy();   // 64-bit სიგრძე ან დაუმასკავი ჩარჩო
      if (len === 126) { len = buf.readUInt16BE(2); off = 4; }
      if (len > 4096) return sock.destroy();
      if (buf.length < off + 4 + len) return;
      const mask = buf.subarray(off, off + 4);
      const data = Buffer.from(buf.subarray(off + 4, off + 4 + len));
      for (let i = 0; i < data.length; i++) data[i] ^= mask[i % 4];
      buf = buf.subarray(off + 4 + len);
      if (opcode === 8) return sock.end(frame(8, Buffer.alloc(0)));
      if (opcode === 9) sock.write(frame(10, data));
      if (opcode === 1) onMessage(sock, data.toString());
    }
  });
  const leave = why => {
    const p = players.get(sock.pid);
    if (p) { leaveCar(p); players.delete(p.id); tellAll(`${p.name} გავიდა`); console.log(`${p.name} გაითიშა (${why})`); }
    sock.destroy();
  };
  sock.on('close', () => leave('close'));
  sock.on('end', () => leave('end'));
  sock.on('error', e => leave('error ' + (e && e.code)));
});

reset();

let last = Date.now();
setInterval(() => {
  const now = Date.now();
  try {
    step(Math.min(0.1, (now - last) / 1000));
    const s = snapshot();
    for (const p of players.values()) if (p.sock) send(p.sock, { ...s, me: personal(p) });
  } catch (e) { console.error('ციკლის შეცდომა:', e); }
  last = now;
  fx = [];
}, 33);

setInterval(() => { for (const p of players.values()) if (p.sock && p.sock.writable) p.sock.write(frame(9, Buffer.alloc(0))); }, 15000);   // ping — კავშირი არ გაითიშოს

server.listen(PORT, '0.0.0.0', () => {
  console.log(`\nამ კომპიუტერზე:  http://localhost:${PORT}`);
  for (const list of Object.values(os.networkInterfaces()))
    for (const n of list) if (n.family === 'IPv4' && !n.internal) console.log(`LAN-ში:          http://${n.address}:${PORT}`);
});

process.on('uncaughtException', e => console.error('uncaught:', e));
