// გაშვება: node server.js   (PORT გარემოს ცვლადით შეიძლება პორტის შეცვლა)
// სერვერი არის ავტორიტეტი: ის ურევს კარტს, ამოწმებს ყველა სვლას და თამაშობს ბოტის მაგივრად.
const http = require('http'),
  fs = require('fs'),
  os = require('os'),
  path = require('path');
const B = require('./bura.js');

const PORT = +process.env.PORT || 3000;
const GRACE = +process.env.GRACE_MS || 30000; // რამდენ ხანს ელოდება დაკარგული კავშირის დაბრუნებას
const BOT_MS = +process.env.BOT_MS || 800; // ბოტის "ფიქრის" დრო
const SHOW_MS = +process.env.SHOW_MS || 1600; // რამდენ ხანს ჩანს სვლა მაგიდაზე (ბოტის გადაწყვეტილებამდე)
const VAR_MS = +process.env.VAR_MS || 20000; // ქსელურ თამაშში: რამდენ ხანს ფიქრობს მომგები „ვარ“-ზე (მერე ავტომატურად გრძელდება)
const TARGETS = [3, 5, 7, 9, 11];
const MIME = {
  '.html': 'text/html;charset=utf-8',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

const clean = (x) => String(x || '').replace(/[<>&"'`]/g, '').trim().slice(0, 20);
const P = {}, // token -> { tok, res, rid, off }
  R = {}; // id -> ოთახი
let rid = 0;
const BOT = 'BOT';

const send = (tok, m) => {
  const p = P[tok];
  if (p && p.res) p.res.write('data:' + JSON.stringify(m) + '\n\n');
};
const isHuman = (t) => t && t !== BOT;
const bc = () => {
  const l = Object.values(R)
    .filter((r) => r.seats.includes(null) && !r.priv && !r.M)
    .map((r) => ({ id: r.id, name: r.name, host: r.names[0], target: r.target, strict: r.strict ? 1 : 0, lock: r.pw ? 1 : 0, davi: r.davi ? 1 : 0, n: r.n, H: r.H }));
  for (const k in P) send(k, { t: 'tables', l });
};
function removeRoom(r) {
  r.dead = true;
  delete R[r.id];
  r.seats.forEach((t) => isHuman(t) && P[t] && P[t].rid === r.id && (P[t].rid = 0));
  bc();
}
function leaveRoom(tok) {
  const r = R[P[tok].rid];
  if (!r) return (P[tok].rid = 0);
  if (r.n === 4) return evict4(r, tok);
  const s = r.seats.indexOf(tok),
    o = r.seats[1 - s];
  if (isHuman(o)) {
    const live = r.M && r.M.phase !== 'matchover';
    send(o, live ? { t: 'dc', why: 'left' } : { t: 'left' });
  }
  removeRoom(r);
}

// ---------------------------------------------------------------- მატჩი
// მოთამაშეს გადაეცემა მხოლოდ ის, რაც მას ეკუთვნის (მოწინააღმდეგის კარტები არასოდეს იგზავნება)
function view(r, seat, ev, sync) {
  const M = r.M,
    rd = M.rd,
    o = 1 - seat;
  let legal = [],
    must = false;
  if (M.phase === 'play' && !rd.dv) {
    if (rd.phase === 'lead' && rd.leader === seat) legal = B.legalLeads(rd.hands[seat]);
    else if (rd.phase === 'resp' && rd.trick.leader !== seat) {
      legal = B.legalResps(rd.hands[seat], rd.trick.lead, rd.T, r.strict);
      must = r.strict && B.mustBeat(rd.hands[seat], rd.trick.lead, rd.T);
    }
  }
  const t = rd.trick,
    lost = !!(t && t.resp && t.win === t.leader && rd.H === 3), // ვერ გაჭრა: ატანილი კარტები დახურულადაა
    hide = lost && seat === t.leader, // ამტანის კარტებს მოწინააღმდეგე არ ხედავს
    play = M.phase === 'play';
  return {
    t: 'st',
    seat,
    sync: !!sync,
    ev: ev || [],
    mid: M.id,
    round: M.round,
    scores: M.scores,
    dealer: M.dealer,
    phase: M.phase, // play | roundover | matchover
    ph: rd.phase, // lead | resp | resolve | over
    turn: rd.phase === 'lead' ? rd.leader : rd.phase === 'resp' ? 1 - t.leader : -1,
    hand: rd.hands[seat].slice(),
    oppN: rd.hands[o].length,
    stockN: rd.stock.length,
    trump: rd.trump,
    T: rd.T,
    trumpIn: rd.trumpIn(),
    oppTrump: rd.trumpBy === o && rd.hands[o].includes(rd.trump),
    trick: t && { leader: t.leader, lead: t.lead, resp: hide ? null : t.resp, hn: hide ? t.resp.length : 0, down: lost ? 1 : 0, win: t.win, cut: t.cut },
    tricks: rd.tricks,
    canVar: play && rd.phase === 'resolve' && t.win === seat, // „ვარ“/გაგრძელება: მხოლოდ სვლის წაღებისას, დარიგებამდე
    canMol: play && !rd.dv && rd.canMol(seat),
    H: rd.H,
    davi: !!r.davi,
    stake: rd.stake,
    dv: rd.dv ? { by: rd.dv.by, lvl: rd.dv.lvl } : null, // მოლოდინში მყოფი დავი: მეორემ უნდა უპასუხოს
    canDv: play && rd.canRaise(seat),
    canRe: play && !!rd.dv && rd.dv.by !== seat && rd.dv.lvl < B.MAXS,
    bura: rd.phase === 'over' && rd.end === 'bura' ? rd.hands.map((h) => (B.isBura(h, rd.T, rd.H) ? h.slice() : null)) : null, // ბურა მაგიდაზე იდება
    end: rd.end,
    win: rd.winner,
    pile: rd.pile,
    dead: rd.dead,
    legal,
    must,
    ready: M.ready,
    rr: M.rr,
    mw: M.mw,
    why: M.why || null,
    sfBy: M.sfBy == null ? -1 : M.sfBy,
  };
}
function push(r, ev, sync) {
  r.seats.forEach((tok, s) => isHuman(tok) && send(tok, (r.n === 4 ? view4 : view)(r, s, ev, sync)));
}
let mseq = 0;
function startMatch(r, quiet) {
  r.M = { id: ++mseq, scores: [0, 0], round: 0, dealer: 0, last: null, stage: 0, phase: 'play', rd: null, rr: null, ready: [false, false], mw: null, why: null, sfBy: null, hold: 0 };
  newRound(r, quiet);
}
function newRound(r, quiet) {
  const M = r.M;
  M.round++;
  M.dealer = r.n === 4 ? (M.round === 1 ? B.rndInt(4) : (M.dealer + 1) % 4) : M.round === 1 ? B.rndInt(2) : M.last != null ? M.last : M.dealer; // მომგები არიგებს
  M.rd = r.n === 4 ? B.Round4.deal(M.dealer, r.strict, r.H) : B.Round.deal(M.dealer, r.strict, undefined, r.H);
  M.rd.davi = !!r.davi;
  M.phase = 'play';
  M.rr = null;
  M.ready = r.seats.map(() => false);
  M.hold = Date.now() + 1500; // დარიგების ანიმაციის დრო
  quiet || push(r, [{ k: 'deal' }]);
  after(r);
}
// მდგომარეობის შემდეგ: ბოტის სვლა, სვლის დასრულება ან რაუნდის დასრულება
function after(r) {
  if (r.n === 4) return after4(r);
  const M = r.M,
    rd = M.rd,
    st = ++M.stage;
  const go = (ms, f) =>
    setTimeout(() => {
      if (!r.dead && r.M === M && M.stage === st) f();
    }, Math.max(ms, M.hold - Date.now()));
  if (M.phase !== 'play') return;
  if (rd.dv) {
    // დავზე პასუხს ელოდებიან: ბოტი პასუხობს, ადამიანი თვითონ ირჩევს (სხვა სვლა დაბლოკილია)
    const a = 1 - rd.dv.by;
    if (r.seats[a] === BOT) go(BOT_MS + B.rndInt(600), () => botAnswer(r, a));
    return;
  }
  if (rd.phase === 'lead' || rd.phase === 'resp') {
    const s = rd.phase === 'lead' ? rd.leader : 1 - rd.trick.leader;
    if (r.seats[s] === BOT) go(BOT_MS + B.rndInt(500), () => botTurn(r, s));
    else if (rd.phase === 'lead') {
      // ბოტს მალიუტკა აქვს და ადამიანის რიგია: ბოტმა შეიძლება ჩამოსვლა წაართვას
      const b = 1 - s,
        h = rd.hands[b];
      if (r.seats[b] === BOT && B.isMolodka(h, rd.T, rd.H) && B.sumPts(h) >= (rd.H === 5 ? 20 : 10) && Math.random() < [0.4, 0.7, 1][r.bot | 0])
        go(600 + B.rndInt(900), () => molodka(r, b));
    }
  } else if (rd.phase === 'resolve') {
    const w = rd.trick.win;
    if (r.seats[w] === BOT) {
      if (rd.pts[w] + rd.trick.p >= B.WIN && (r.bot > 0 || Math.random() < 0.7)) go(SHOW_MS * 0.5, () => claim(r, w));
      else go(SHOW_MS, () => collect(r));
    } else if (!r.priv) go(VAR_MS, () => collect(r)); // ადამიანი თვითონ ირჩევს: „ვარ“ ან „გაგრძელება“ (ბოტთან თამაშში დროის ლიმიტი არ არის)
  } else if (rd.phase === 'over') go(rd.end === 'bura' ? 2200 : 1200, () => finishRound(r));
}
const dctx = (r, s) => {
  const rd = r.M.rd;
  return { S: rd.stake, L: rd.dv ? rd.dv.lvl : rd.stake + 1, me: r.M.scores[s], opp: r.M.scores[1 - s], target: r.target };
};
// ბოტის სვლა: ჯერ ფიქრობს „დავზე“, თუ არა — ჩვეულებრივ თამაშობს
function botTurn(r, s) {
  const rd = r.M.rd;
  if (r.davi && rd.canRaise(s) && B.botRaise(B.viewOf(rd, s), r.bot, dctx(r, s))) return raise(r, s);
  botMove(r, s);
}
function botAnswer(r, s) {
  const rd = r.M.rd;
  if (!rd.dv || rd.dv.by === s) return;
  answer(r, s, B.botAnswer(B.viewOf(rd, s), r.bot, dctx(r, s)));
}
// დავი: სვლის წინ მოთამაშე ზრდის რაუნდის ფასს
function raise(r, s) {
  const M = r.M,
    rd = M.rd;
  if (M.phase !== 'play' || !r.davi || !rd.canRaise(s)) return;
  rd.raise(s);
  push(r, [{ k: 'dv', s, lvl: rd.dv.lvl }]);
  after(r);
}
// პასუხი დავზე: acc — ვიღებ, re — მომდევნო დონე, fold — უარი
function answer(r, s, a) {
  const M = r.M,
    rd = M.rd;
  if (M.phase !== 'play' || !rd.dv || rd.dv.by === s) return;
  const lvl = rd.dv.lvl;
  if (!rd.answer(s, a)) return;
  push(r, [a === 'acc' ? { k: 'dva', s, lvl } : a === 're' ? { k: 'dv', s, lvl: rd.dv.lvl, re: 1 } : { k: 'dvf', s }]);
  after(r);
}
function botMove(r, s) {
  const rd = r.M.rd;
  const cards = B.botPlay(B.viewOf(rd, s), r.bot, { ms: 450, dets: 220 });
  play(r, s, cards);
}
function play(r, s, cards) {
  const M = r.M,
    rd = M.rd;
  if (M.phase !== 'play' || rd.dv || !Array.isArray(cards) || cards.length > 3) return;
  let legal;
  if (rd.phase === 'lead' && rd.leader === s) legal = B.legalLeads(rd.hands[s]);
  else if (rd.phase === 'resp' && rd.trick.leader !== s) legal = B.legalResps(rd.hands[s], rd.trick.lead, rd.T, r.strict);
  else return;
  if (!cards.every(Number.isInteger)) return;
  const cs = cards.slice().sort((a, b) => a - b),
    key = cs.join(',');
  if (!legal.some((x) => x.join(',') === key)) return; // legal-ის ელემენტები უკვე დალაგებულია (ხელი ზრდადია)
  const lead = rd.phase === 'lead';
  if (lead) rd.lead(cs);
  else rd.respond(cs);
  push(r, lead ? [{ k: 'lead', s }] : [{ k: 'resp', s }].concat(rd.trick.cut ? [{ k: 'cut' }] : []));
  after(r);
}
function claim(r, s) {
  const M = r.M,
    rd = M.rd;
  if (M.phase !== 'play') return;
  // „ვარ“: მხოლოდ სვლის წაღებისთანავე, ტალონიდან აღებამდე
  if (rd.big || !(rd.phase === 'resolve' && rd.trick.win === s)) return;
  rd.claim(s);
  push(r, [{ k: 'var', s }]);
  after(r);
}
// „გაგრძელება“: მომგები უარს ამბობს „ვარ“-ზე -> კარტები იღება, თამაში გრძელდება
function cont(r, s) {
  const M = r.M,
    rd = M.rd;
  if (M.phase !== 'play' || rd.phase !== 'resolve' || rd.trick.win !== s) return;
  collect(r);
}
function molodka(r, s) {
  const M = r.M,
    rd = M.rd;
  if (M.phase !== 'play' || rd.dv || !rd.canMol(s)) return;
  rd.intercept(s);
  push(r, [{ k: 'mol', s }]);
  after(r);
}
function collect(r) {
  const M = r.M,
    rd = M.rd,
    w = rd.trick.win;
  rd.collect();
  const ev = [{ k: 'take', s: w }];
  if (rd.drew) ev.push({ k: 'draw' });
  if (rd.phase === 'over' && rd.end === 'bura') ev.push({ k: 'bura', s: rd.winner });
  push(r, ev);
  after(r);
}
function finishRound(r) {
  const M = r.M,
    rd = M.rd,
    w = rd.winner;
  // „ვარ“-ზე (სწორზე თუ არასწორზე) ვარის მთქმელის წაყვანილი კარტები ჩანს
  const cl = rd.end === 'var' ? w : rd.end === 'wrong' ? 1 - w : -1;
  M.rr = { w, why: rd.end, val: rd.stake, pts: rd.pts.slice(), reveal: rd.end === 'bura' ? rd.hands[r.n === 4 ? rd.buraBy : w].slice() : null, show: cl >= 0 ? { s: cl, cards: rd.taken[cl].slice().sort((a, b) => a - b) } : null };
  if (w != null) {
    M.scores[w] += rd.stake; // დავით გაზრდილი ფასი
    M.last = w;
  }
  if (w != null && M.scores[w] >= r.target) {
    M.phase = 'matchover';
    M.mw = w;
  } else M.phase = 'roundover';
  M.ready = r.seats.map((t) => t === BOT);
  M.stage++;
  push(r, [{ k: w == null ? 'tie' : 'rw', s: w }]);
}

// ---------------------------------------------------------------- წყვილებში (2×2)
function roomUpd(r) {
  r.seats.forEach((t, i) => isHuman(t) && send(t, { t: 'room', names: r.names, seat: i, n: r.n }));
}
// ცარიელ ადგილებს ბოტები იკავებენ და თამაში იწყება
function begin(r) {
  r.seats.forEach((t, i) => {
    if (!t) {
      r.seats[i] = BOT;
      r.names[i] = r.n === 4 ? 'ბოტი ' + i : '';
    }
  });
  startMatch(r, true);
  r.seats.forEach((t, i) => isHuman(t) && enter(r, t, i, true));
}
// მოთამაშე გავიდა: დაწყებულ თამაშში მის ადგილს ბოტი იკავებს
function evict4(r, tok) {
  const s = r.seats.indexOf(tok);
  if (P[tok]) P[tok].rid = 0;
  if (s < 0) return;
  if (!r.M) {
    if (s === 0) {
      r.seats.forEach((t) => isHuman(t) && t !== tok && send(t, { t: 'left' }));
      return removeRoom(r);
    }
    r.seats[s] = null;
    r.names[s] = '';
    roomUpd(r);
    return bc();
  }
  r.seats[s] = BOT;
  r.names[s] = 'ბოტი';
  if (!r.seats.some(isHuman)) return removeRoom(r);
  push(r, []);
  after(r);
}
function view4(r, seat, ev, sync) {
  const M = r.M,
    rd = M.rd,
    t = rd.trick,
    play = M.phase === 'play',
    turn = rd.turn(),
    my = seat % 2;
  let legal = [],
    must = false;
  if (play && turn === seat) {
    legal = rd.phase === 'lead' ? B.legalLeads(rd.hands[seat]) : rd.resps(seat);
    must = rd.phase === 'resp' && rd.must(seat);
  }
  const hl = rd.holder();
  return {
    t: 'st', n: 4, seat, sync: !!sync, ev: ev || [], mid: M.id, round: M.round, scores: M.scores, dealer: M.dealer,
    phase: M.phase, ph: rd.phase, turn, names: r.names, H: rd.H,
    hand: rd.hands[seat].slice(), cnt: rd.hands.map((h) => h.length), stockN: rd.stock.length,
    trump: rd.trump, T: rd.T, trumpIn: rd.trumpIn(), tk: hl,
    // დახურული კარტები (3 კარტიანში) მოწინააღმდეგე გუნდს არ ეგზავნება
    trick: t && { leader: t.leader, win: t.win, cut: t.cut, plays: t.plays.map((p) => ({ s: p.s, n: p.cards.length, hid: p.hid ? 1 : 0, cards: p.hid && p.s % 2 !== my ? null : p.cards })) },
    tricks: rd.tricks, canVar: play && !rd.big && rd.phase === 'resolve' && t.win === seat, canMol: false, davi: false, stake: 1, dv: null, canDv: false, canRe: false,
    bura: rd.phase === 'over' && rd.end === 'bura' ? rd.hands.map((h, p) => (p === rd.buraBy ? h.slice() : null)) : null,
    end: rd.end, win: rd.winner, pile: rd.pile, dead: rd.dead, legal, must, ready: M.ready, rr: M.rr, mw: M.mw, why: null, sfBy: -1,
  };
}
function after4(r) {
  const M = r.M,
    rd = M.rd,
    st = ++M.stage;
  const go = (ms, f) =>
    setTimeout(() => {
      if (!r.dead && r.M === M && M.stage === st) f();
    }, Math.max(ms, M.hold - Date.now()));
  if (M.phase !== 'play') return;
  if (rd.phase === 'lead' || rd.phase === 'resp') {
    const s = rd.turn();
    if (r.seats[s] === BOT) go(BOT_MS + B.rndInt(500), () => play4(r, s, B.botPlay4(rd, s, r.bot)));
  } else if (rd.phase === 'resolve') {
    const w = rd.trick.win;
    if (rd.big) go(SHOW_MS, () => collect(r)); // 5 კარტიანში „ვარ“ არ არის: ქულები ბოლოს ითვლება
    else if (r.seats[w] === BOT) {
      if (rd.pts[w % 2] + rd.trick.p >= rd.WIN && (r.bot > 0 || Math.random() < 0.7)) go(SHOW_MS * 0.5, () => claim(r, w));
      else go(SHOW_MS, () => collect(r));
    } else if (r.seats.filter(isHuman).length > 1) go(VAR_MS, () => collect(r));
  } else if (rd.phase === 'over') go(rd.end === 'bura' ? 2200 : 1200, () => finishRound(r));
}
function play4(r, s, cards) {
  const M = r.M,
    rd = M.rd;
  if (M.phase !== 'play' || !Array.isArray(cards) || cards.length > 5 || rd.turn() !== s || !cards.every(Number.isInteger)) return;
  const lead = rd.phase === 'lead',
    legal = lead ? B.legalLeads(rd.hands[s]) : rd.resps(s),
    cs = cards.slice().sort((a, b) => a - b),
    key = cs.join(',');
  if (!legal.some((x) => x.join(',') === key)) return;
  if (lead) rd.lead(cs);
  else rd.respond(cs);
  push(r, [{ k: lead ? 'lead' : 'resp', s }].concat(rd.phase === 'resolve' && rd.trick.cut ? [{ k: 'cut' }] : []));
  after(r);
}

// ---------------------------------------------------------------- მოთხოვნები
function roomOpts(m) {
  const target = TARGETS.includes(+m.target) ? +m.target : 5;
  return { target, strict: !!m.strict, davi: !(m.davi === 0 || m.davi === false), n: +m.n === 4 ? 4 : 2, H: +m.n === 4 ? 5 : 3 };
}
function enter(r, tok, seat, fresh) {
  send(tok, { t: 'go', seat, tid: r.id, names: r.names, bot: r.n === 4 ? null : r.bot, n: r.n, H: r.H, target: r.target, strict: r.strict, davi: r.davi });
  send(tok, (r.n === 4 ? view4 : view)(r, seat, fresh ? [{ k: 'deal' }] : [], !fresh));
}
function handle(tok, m) {
  const p = P[tok];
  if (!p) return;
  const r = R[p.rid];
  if (m.t === 'create' || m.t === 'bot') {
    if (r) leaveRoom(tok);
    const o = roomOpts(m),
      un = clean(m.un) || 'მოთამაშე';
    const isBot = m.t === 'bot';
    const room = (R[++rid] = {
      id: rid,
      name: clean(m.name) || un,
      pw: isBot ? '' : String(m.pw || '').slice(0, 12),
      priv: isBot ? 1 : 0,
      target: o.target,
      strict: o.strict,
      davi: o.n === 4 ? false : o.davi,
      n: o.n,
      H: o.H,
      seats: o.n === 4 ? [tok, isBot ? BOT : null, isBot ? BOT : null, isBot ? BOT : null] : [tok, isBot ? BOT : null],
      names: o.n === 4 ? [un, isBot ? 'ბოტი 1' : '', isBot ? 'ბოტი 2' : '', isBot ? 'ბოტი 3' : ''] : [un, ''],
      bot: isBot || o.n === 4 ? Math.max(0, Math.min(2, +m.lv | 0)) : null,
      M: null,
      dead: false,
    });
    p.rid = room.id;
    if (isBot) {
      startMatch(room, true);
      enter(room, tok, 0, true);
    } else {
      send(tok, { t: 'made', tid: room.id, n: room.n });
      room.n === 4 && roomUpd(room);
    }
    return bc();
  }
  if (m.t === 'join') {
    const jt = R[m.tid];
    const si = jt && !jt.M ? (jt.n === 4 ? [2, 1, 3] : [1]).find((i) => !jt.seats[i]) : undefined;
    if (si === undefined) return send(tok, { t: 'nojoin' });
    if (jt.seats.includes(tok)) return;
    if (jt.pw && String(m.pw || '') !== jt.pw) return send(tok, { t: 'badpw' });
    if (r) leaveRoom(tok);
    jt.seats[si] = tok;
    jt.names[si] = clean(m.un) || 'მოთამაშე';
    p.rid = jt.id;
    if (jt.seats.includes(null)) roomUpd(jt);
    else begin(jt);
    return bc();
  }
  if (m.t === 'go4') {
    if (r && r.n === 4 && !r.M && r.seats[0] === tok) {
      begin(r);
      bc();
    }
    return;
  }
  if (m.t === 'leave') return r && leaveRoom(tok);
  if (!r || !r.M) return;
  if (r.n === 4 && !['play', 'var', 'cont', 'next', 'rq'].includes(m.t)) return;
  const s = r.seats.indexOf(tok),
    M = r.M,
    o = r.seats[1 - s];
  switch (m.t) {
    case 'play':
      return r.n === 4 ? play4(r, s, m.cards) : play(r, s, m.cards);
    case 'var':
      return claim(r, s);
    case 'cont':
      return cont(r, s);
    case 'mol':
      return molodka(r, s);
    case 'dv':
      return raise(r, s);
    case 'da':
      return answer(r, s, m.a === 'acc' || m.a === 're' || m.a === 'fold' ? m.a : '');
    case 'next': // ორივე მზადაა -> შემდეგი რაუნდი
      if (M.phase !== 'roundover') return;
      M.ready[s] = true;
      if (M.ready.every(Boolean)) newRound(r);
      else push(r, []);
      return;
    case 'sf': // დანებება
      if (M.phase === 'matchover') return;
      M.phase = 'matchover';
      M.mw = 1 - s;
      M.why = 'sf';
      M.sfBy = s;
      M.stage++;
      return push(r, [{ k: 'rw', s: 1 - s }]);
    case 'rq': // ხელახლა თამაშის შეთავაზება
      if (M.phase !== 'matchover') return;
      if (o === BOT || r.n === 4) return startMatch(r);
      return send(o, { t: 'rq' });
    case 'rn':
      return isHuman(o) && send(o, { t: 'rn' });
    case 'ra':
      if (M.phase !== 'matchover' || !isHuman(o)) return;
      send(o, { t: 'ra' });
      return startMatch(r);
  }
}

// კავშირი გაწყდა: თამაში ინახება GRACE მილიწამს, რომ მოთამაშე დაბრუნდეს
function dropped(tok) {
  const p = P[tok];
  if (!p) return;
  const r = R[p.rid];
  if (!r) return void delete P[tok];
  const live = () => !!(r.M && r.M.phase !== 'matchover');
  p.off = setTimeout(
    () => {
      if (R[r.id] === r && r.n === 4) evict4(r, tok);
      else if (R[r.id] === r) {
        const o = r.seats[1 - r.seats.indexOf(tok)];
        if (isHuman(o)) send(o, live() ? { t: 'dc' } : { t: 'left' });
        removeRoom(r);
      }
      delete P[tok];
    },
    live() ? GRACE : 15000,
  );
}

function serveFile(q, r, f, ct) {
  fs.stat(f, (e, st) => {
    if (e || !st.isFile()) {
      r.writeHead(404);
      return r.end();
    }
    const h = {
      'Content-Type': ct,
      'Accept-Ranges': 'bytes',
      'Cache-Control': ct.startsWith('text/html') ? 'no-cache' : 'public, max-age=3600',
    };
    let s = 0,
      en = st.size - 1,
      code = 200;
    // Range მხარდაჭერა — ფონური მუსიკის ციკლისთვის
    const rg = /^bytes=(\d*)-(\d*)$/.exec(q.headers.range || '');
    if (rg && (rg[1] || rg[2])) {
      s = rg[1] ? +rg[1] : Math.max(0, st.size - +rg[2]);
      en = rg[1] && rg[2] ? Math.min(+rg[2], st.size - 1) : st.size - 1;
      if (s > en || s >= st.size) {
        r.writeHead(416, { 'Content-Range': 'bytes */' + st.size });
        return r.end();
      }
      h['Content-Range'] = `bytes ${s}-${en}/${st.size}`;
      code = 206;
    }
    h['Content-Length'] = en - s + 1;
    r.writeHead(code, h);
    if (q.method === 'HEAD') return r.end();
    fs.createReadStream(f, { start: s, end: en })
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
    r.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    let p = P[tok];
    if (p) {
      clearTimeout(p.off);
      p.res && p.res.end();
    } else p = P[tok] = { tok, rid: 0 };
    p.res = r;
    const room = R[p.rid],
      ing = !!(room && room.M);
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
      if (b.length > 2000) q.destroy();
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
    console.log('ბურა — სერვერი გაშვებულია');
    console.log('  ამ კომპიუტერზე:  http://localhost:' + PORT);
    for (const list of Object.values(os.networkInterfaces()))
      for (const a of list || [])
        if (a.family === 'IPv4' && !a.internal) console.log('  ლოკალურ ქსელში:  http://' + a.address + ':' + PORT);
  });
}
process.on('uncaughtException', (e) => console.error(e));
module.exports = { server };
