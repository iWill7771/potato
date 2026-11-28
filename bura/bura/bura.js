'use strict';
// ბურა (3 კარტიანი) — წესები და ბოტები. დამოუკიდებელი მოდული, სერვერი იყენებს.
//
// კარტის id = მასტი*9 + ძალა,  ძალა: 0..8 = 6 7 8 9 J Q K 10 A
// 3 კარტიან ბურაში 6-9 არ არის: ბანქო = J Q K 10 A (ძალა 4..8), სულ 20 კარტი
// მასტები: 0 ♠  1 ♥  2 ♦  3 ♣
const { randomInt } = require('crypto');

const PT = [0, 0, 0, 0, 2, 3, 4, 10, 11]; // ქულები: 6 7 8 9 J Q K 10 A
const WIN = 31; // "ვარ"-ის თქმა შეიძლება 31 ქულიდან
const MAXS = 6; // დავის ზღვარი: დავი 2 · სე 3 · ჩარი 4 · ფანჯი 5 · შაში 6
const DN = ['', '', 'დავი', 'სე', 'ჩარი', 'ფანჯი', 'შაში'];
const inDeck = (c) => c % 9 >= 4;
const inD = (c, big) => big || c % 9 >= 4; // big = 36 კარტიანი (5 კარტიანი ბურა)
const suit = (id) => (id / 9) | 0;
const str = (id) => id % 9;
const sumPts = (a) => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += PT[a[i] % 9];
  return s;
};
const mathRnd = (n) => Math.floor(Math.random() * n);
function shuffle(a, rnd) {
  rnd = rnd || randomInt;
  for (let i = a.length - 1; i > 0; i--) {
    const j = rnd(i + 1);
    const t = a[i];
    a[i] = a[j];
    a[j] = t;
  }
  return a;
}

// ---------------------------------------------------------------- წესები
// b კარტი ჭრის a-ს: იგივე მასტის უფრო მაღალი, ან კოზირი არაკოზირზე
const beat1 = (a, b, T) =>
  (suit(b) === suit(a) && str(b) > str(a)) || (suit(b) === T && suit(a) !== T);
function beats(lead, resp, T) {
  const n = lead.length;
  if (n === 1) return beat1(lead[0], resp[0], T);
  const u = [];
  const go = (i) => {
    if (i === n) return true;
    for (let j = 0; j < n; j++)
      if (!u[j] && beat1(lead[i], resp[j], T)) {
        u[j] = true;
        if (go(i + 1)) return true;
        u[j] = false;
      }
    return false;
  };
  return go(0);
}
function subsets(h, n) {
  const o = [], cur = [];
  (function rec(i) {
    if (cur.length === n) return void o.push(cur.slice());
    for (let j = i; j <= h.length - (n - cur.length); j++) {
      cur.push(h[j]);
      rec(j + 1);
      cur.pop();
    }
  })(0);
  return o;
}
// ჩამოსვლა: 1 კარტი, ან 2–3 კარტი ერთი მასტის
function legalLeads(hand) {
  const o = [];
  for (let n = 1; n <= hand.length; n++)
    for (const s of subsets(hand, n)) if (s.every((c) => suit(c) === suit(s[0]))) o.push(s);
  return o;
}
// პასუხი: იმდენივე კარტი. strict რეჟიმში გადაჭრა სავალდებულოა, თუ შესაძლებელია
function legalResps(hand, lead, T, strict) {
  const all = subsets(hand, lead.length);
  if (!strict) return all;
  const b = all.filter((s) => beats(lead, s, T));
  return b.length ? b : all;
}
const mustBeat = (hand, lead, T) => subsets(hand, lead.length).some((s) => beats(lead, s, T));
const isBura = (hand, T, H = 3) => hand.length === H && hand.every((c) => suit(c) === T);
// მალიუტკა: ხელში 3 კარტი ერთი არაკოზირი მასტის
const isMolodka = (hand, T, H = 3) => hand.length === H && suit(hand[0]) !== T && hand.every((c) => suit(c) === suit(hand[0]));

class Round {
  constructor() {
    this.hands = [[], []];
    this.stock = []; // [0] = ზედა, ბოლო = ღია კოზირი
    this.trump = -1;
    this.T = -1;
    this.pts = [0, 0];
    this.pile = [0, 0]; // წაღებული კარტების რაოდენობა
    this.used = new Uint8Array(36); // უკვე წაღებული (საჯარო) კარტები
    this.leader = 0;
    this.phase = 'lead'; // lead | resp | resolve | over
    this.trick = null;
    this.dead = false; // ტალონი აღარ გამოიყენება
    this.winner = null;
    this.end = null; // pts | bura | none
    this.trumpBy = -1; // ვინ აიღო ღია კოზირი
    this.strict = false;
    this.drew = false;
    this.tricks = 0; // რამდენი სვლა გათამაშდა
    this.taken = [[], []]; // თითოეულის წაყვანილი კარტები (მხოლოდ ნამდვილ თამაშში; ბოტის გათვლებში არ ინახება)
    this.sec = new Uint8Array(36); // დახურულად ატანილი კარტები: ამტანის ადგილი + 1 (მოწინააღმდეგე მათ ვერ ხედავს)
    this.autoClaim = false; // true მხოლოდ ბოტის გათვლებში (იქ "ვარ" ავტომატურია)
    this.davi = false; // დავი ჩართულია ამ ოთახში
    this.stake = 1; // რაუნდის მიმდინარე ფასი (ორივემ მიიღო)
    this.dv = null; // მოლოდინში მყოფი შეთავაზება: { by, lvl } — მეორე მოთამაშემ უნდა უპასუხოს
    this.lastR = -1; // ვინ გაზარდა ბოლოს (საკუთარ ფსონს ვერ გაზრდის)
    this.H = 3; // კარტი ხელში (3 ან 5)
    this.big = false; // 36 კარტიანი დასტა
    this.WIN = WIN; // „ვარ“-ის ზღვარი: 31 ან 61
  }
  static deal(dealer, strict, rnd, H) {
    H = H === 5 ? 5 : 3;
    for (;;) {
      const r = new Round();
      r.strict = !!strict;
      r.H = H;
      r.big = H === 5;
      r.WIN = H === 5 ? 61 : 31;
      const d = shuffle(Array.from({ length: 36 }, (_, i) => i).filter((c) => inD(c, r.big)), rnd);
      for (let k = 0; k < H; k++) {
        r.hands[1 - dealer].push(d.pop());
        r.hands[dealer].push(d.pop());
      }
      r.hands.forEach((h) => h.sort((a, b) => a - b));
      r.trump = d.pop();
      r.T = suit(r.trump);
      r.stock = d;
      r.stock.push(r.trump); // ღია კოზირი ტალონის ბოლოშია
      r.leader = 1 - dealer;
      r.startTrick(); // დარიგებისთანავე ბურა = რაუნდი მოგებულია (როგორც სხვა პლატფორმებზე)
      return r;
    }
  }
  trumpIn() {
    return this.stock.length > 0 && this.stock[this.stock.length - 1] === this.trump;
  }
  clone() {
    const r = new Round();
    r.hands = [this.hands[0].slice(), this.hands[1].slice()];
    r.stock = this.stock.slice();
    r.trump = this.trump;
    r.T = this.T;
    r.pts = this.pts.slice();
    r.pile = this.pile.slice();
    r.used = this.used.slice();
    r.leader = this.leader;
    r.phase = this.phase;
    r.trick = this.trick && Object.assign({}, this.trick, { lead: this.trick.lead.slice(), resp: this.trick.resp && this.trick.resp.slice() });
    r.dead = this.dead;
    r.trumpBy = this.trumpBy;
    r.strict = this.strict;
    r.tricks = this.tricks;
    r.autoClaim = this.autoClaim;
    r.sec = this.sec.slice();
    r.H = this.H;
    r.big = this.big;
    r.WIN = this.WIN;
    return r;
  }
  finish(w, why) {
    this.phase = 'over';
    this.winner = w;
    this.end = why;
  }
  // ბურა: ხელში 3 კოზირი — რაუნდი მაშინვე მოგებულია
  startTrick() {
    this.phase = 'lead';
    this.trick = null;
    const b0 = isBura(this.hands[0], this.T, this.H),
      b1 = isBura(this.hands[1], this.T, this.H);
    if (b0 || b1) {
      let w = b0 ? 0 : 1;
      if (b0 && b1) {
        const L = this.leader;
        w = beats(this.hands[L], this.hands[1 - L], this.T) ? 1 - L : L;
      }
      this.finish(w, 'bura');
    }
  }
  // მალიუტკის დადება შეუძლია იმას, ვისი რიგიც არაა (ჩამოსვლამდე ან მოწინააღმდეგის ჩამოსვლის შემდეგ)
  canMol(s) {
    const l = this.phase === 'lead' ? this.leader : this.phase === 'resp' ? this.trick.leader : s;
    return l !== s && isMolodka(this.hands[s], this.T, this.H);
  }
  intercept(s) {
    if (this.phase === 'resp') {
      // მოწინააღმდეგის უკვე ჩამოსული კარტები უბრუნდება ხელში
      const h = this.hands[this.trick.leader];
      for (const c of this.trick.lead) h.push(c);
      h.sort((a, b) => a - b);
      this.trick = null;
    }
    this.leader = s;
    this.phase = 'lead';
    this.lead(this.hands[s].slice());
  }
  // დავი: სვლის წინ მოთამაშეს შეუძლია გაზარდოს რაუნდის ფასი (2→6). საკუთარ ფსონს ვერ გაზრდის.
  canRaise(s) {
    if (!this.davi || this.dv || this.stake >= MAXS || (this.phase !== 'lead' && this.phase !== 'resp')) return false;
    const turn = this.phase === 'lead' ? this.leader : 1 - this.trick.leader;
    return turn === s && this.lastR !== s;
  }
  raise(s) {
    this.dv = { by: s, lvl: this.stake + 1 };
    this.lastR = s;
  }
  // პასუხი: 'acc' — ვიღებ, 're' — მომდევნო დონე, 'fold' — უარი (შემომთავაზებელი იგებს წინა ფასს)
  answer(s, a) {
    const d = this.dv;
    if (!d || d.by === s) return false;
    if (a === 'acc') {
      this.stake = d.lvl;
      this.dv = null;
      return true;
    }
    if (a === 'fold') {
      this.dv = null;
      this.finish(d.by, 'fold');
      return true;
    }
    if (a === 're' && d.lvl < MAXS) {
      this.stake = d.lvl; // გაზრდით წინა დონეს იღებ
      this.dv = { by: s, lvl: d.lvl + 1 };
      this.lastR = s;
      return true;
    }
    return false;
  }
  // სვლის დაფიქსირება: ქულები და წაღებული კარტები (ტალონიდან აღება აქ არ ხდება)
  bank() {
    const t = this.trick,
      w = t.win;
    this.pts[w] += t.p;
    this.pile[w] += t.lead.length * 2;
    if (!this.autoClaim) this.taken[w].push(...t.lead, ...t.resp);
    for (const c of t.lead) this.used[c] = 1;
    for (const c of t.resp) {
      this.used[c] = 1;
      if (this.H === 3 && w === t.leader) this.sec[c] = 2 - w; // ვერ გაჭრა -> კარტები დახურულად ატანა, მათ მხოლოდ ამტანი იცნობს
    }
    this.leader = w;
    this.trick = null;
    this.tricks++;
  }
  lead(cards) {
    const L = this.leader,
      h = this.hands[L];
    for (const c of cards) h.splice(h.indexOf(c), 1);
    this.trick = { leader: L, lead: cards.slice().sort((a, b) => a - b), resp: null, win: -1, p: 0, cut: false };
    this.phase = 'resp';
  }
  respond(cards) {
    const t = this.trick,
      R = 1 - t.leader,
      h = this.hands[R];
    for (const c of cards) h.splice(h.indexOf(c), 1);
    t.resp = cards.slice().sort((a, b) => a - b);
    t.win = beats(t.lead, t.resp, this.T) ? R : t.leader;
    t.p = sumPts(t.lead) + sumPts(t.resp);
    t.cut = t.win === R && suit(t.lead[0]) !== this.T && t.resp.some((c) => suit(c) === this.T);
    this.phase = 'resolve';
  }
  // "ვარ": სვლის მომგები ამბობს, რომ 31+ აქვს. მართალია -> იგებს, არადა -> აგებს
  claim(seat) {
    if (this.phase === 'resolve' && this.trick.win === seat) this.bank(); // „ვარ“ სვლის წაღებისთანავე შეიძლება, დარიგებამდე
    if (this.pts[seat] >= this.WIN) this.finish(seat, 'var');
    else this.finish(1 - seat, 'wrong');
  }
  // სვლის დასრულება: ქულები, ამოღება ტალონიდან, შემდეგი სვლა
  collect() {
    const w = this.trick.win;
    this.bank();
    this.drew = false;
    if (this.autoClaim && this.pts[w] >= this.WIN) return this.finish(w, 'var');
    const n = this.H - this.hands[0].length;
    if (n > 0 && !this.dead) {
      if (this.stock.length >= 2 * n) {
        for (let k = 0; k < n; k++)
          for (const s of [w, 1 - w]) {
            const c = this.stock.shift();
            this.hands[s].push(c);
            if (c === this.trump) this.trumpBy = s;
          }
        this.hands.forEach((h) => h.sort((a, b) => a - b));
        this.drew = true;
      } else this.dead = true; // ტალონში არ ჰყოფნით — აღარავინ იღებს
    }
    if (!this.hands[0].length) {
      // კარტი გათავდა და "ვარ" არავის უთქვამს: ვისაც მეტი აქვს (და 31+), ის იგებს
      const a = this.pts[0], b = this.pts[1];
      if (Math.max(a, b) >= this.WIN && a !== b) return this.finish(a > b ? 0 : 1, 'end');
      return this.finish(null, 'none');
    }
    this.startTrick();
  }
}

// ---------------------------------------------------------------- ბოტები
// ბოტი ხედავს მხოლოდ საჯარო ინფორმაციას + თავის ხელს. viewOf() მოწინააღმდეგის ხელს არ აძლევს.
function viewOf(r, p) {
  const used = r.used.slice();
  for (let c = 0; c < 36; c++) if (r.sec[c] === 2 - p) used[c] = 0; // მოწინააღმდეგის დახურულად ატანილი კარტები ბოტისთვისაც უცნობია
  return {
    s: p,
    hand: r.hands[p],
    oppN: r.hands[1 - p].length,
    stockN: r.stock.length,
    trump: r.trump,
    T: r.T,
    trumpIn: r.trumpIn(),
    trumpBy: r.trumpBy,
    tricks: r.tricks,
    used,
    trick: r.trick,
    pts: r.pts,
    strict: r.strict,
    dead: r.dead,
    leader: r.leader,
    H: r.H,
    big: r.big,
    WIN: r.WIN,
  };
}

// ვარაუდობს, რა შეიძლება ჰქონდეს მოწინააღმდეგეს (შემთხვევითი, მაგრამ ცნობილ ფაქტებთან თანხვედრაში)
function determinize(V) {
  const k = new Uint8Array(36);
  for (const c of V.hand) k[c] = 1;
  for (let c = 0; c < 36; c++) if (V.used[c] || !inD(c, V.big)) k[c] = 1;
  if (V.trick) {
    for (const c of V.trick.lead) k[c] = 1;
    if (V.trick.resp) for (const c of V.trick.resp) k[c] = 1;
  }
  const oh = [];
  if (V.trumpBy === 1 - V.s && !k[V.trump]) oh.push(V.trump);
  k[V.trump] = 1;
  const pool = [];
  for (let c = 0; c < 36; c++) if (!k[c]) pool.push(c);
  shuffle(pool, mathRnd);
  while (oh.length < V.oppN) oh.push(pool.pop());
  pool.length = Math.min(pool.length, Math.max(0, V.stockN - (V.trumpIn ? 1 : 0))); // უცნობი ატანილი კარტები ტალონში არ არის
  const r = new Round();
  r.hands[V.s] = V.hand.slice();
  r.hands[1 - V.s] = oh;
  r.stock = pool;
  if (V.trumpIn) r.stock.push(V.trump);
  r.trump = V.trump;
  r.T = V.T;
  r.pts = V.pts.slice();
  r.used = V.used.slice();
  r.leader = V.leader;
  r.dead = V.dead;
  r.strict = V.strict;
  r.trumpBy = V.trumpBy;
  r.tricks = V.tricks;
  r.autoClaim = true;
  r.H = V.H;
  r.big = V.big;
  r.WIN = V.WIN;
  if (V.trick) {
    r.trick = Object.assign({}, V.trick, { lead: V.trick.lead.slice(), resp: V.trick.resp && V.trick.resp.slice() });
    r.phase = 'resp';
  } else r.phase = 'lead';
  return r;
}

const COMB = (() => {
  const C = [];
  for (let n = 0; n <= 40; n++) {
    C[n] = [];
    for (let k = 0; k <= n; k++) C[n][k] = k === 0 || k === n ? 1 : C[n - 1][k - 1] + C[n - 1][k];
  }
  return C;
})();
const comb = (n, k) => (k < 0 || k > n || n < 0 ? 0 : COMB[n][k]);
// P(X >= k): u ბარათიდან b "ჭრის", მოწინააღმდეგეს h ბარათი აქვს
function pAtLeast(u, b, h, k) {
  if (k <= 0) return 1;
  if (b < k || h < k) return 0;
  const tot = comb(u, h);
  if (!tot) return 0;
  let p = 0;
  for (let x = 0; x < k; x++) p += (comb(b, x) * comb(u - b, h - x)) / tot;
  return Math.max(0, 1 - p);
}
function unseenCtx(V) {
  const k = new Uint8Array(36);
  for (const c of V.hand) k[c] = 1;
  for (let c = 0; c < 36; c++) if (V.used[c] || !inD(c, V.big)) k[c] = 1;
  const t = V.trick;
  if (t) {
    for (const c of t.lead) k[c] = 1;
    if (t.resp) for (const c of t.resp) k[c] = 1;
  }
  let oppT = -1;
  if (V.trumpBy === 1 - V.s && !k[V.trump]) oppT = V.trump;
  k[V.trump] = 1;
  const U = [];
  for (let c = 0; c < 36; c++) if (!k[c]) U.push(c);
  return { U, u: U.length, h: V.oppN - (oppT >= 0 ? 1 : 0), oppT };
}
// რამდენად სავარაუდოა, რომ მოწინააღმდეგე ჩამოსულ კარტებს გადაჭრის
function pBeat(V, X, cards) {
  const n = cards.length;
  let weak = cards[0];
  for (const c of cards) if (str(c) < str(weak)) weak = c;
  let b = 0;
  for (const c of X.U) if (beat1(weak, c, V.T)) b++;
  const sure = X.oppT >= 0 && beat1(weak, X.oppT, V.T) ? 1 : 0;
  const need = n - sure;
  let p = need <= 0 ? 1 : pAtLeast(X.u, b, X.h, need);
  if (n === 2) p *= 0.8;
  else if (n === 3) p *= 0.65;
  return p;
}
const cardCost = (c, T) => (suit(c) === T ? 7 + str(c) * 0.9 : str(c) * 0.5); // კარტის "მომავალი ღირებულება"
const futureF = (V) => Math.min(1, Math.max(0.25, (V.stockN + 2 * V.hand.length) / (V.big ? 30 : 18)));

function quickLead(V, nz) {
  const X = unseenCtx(V),
    f = futureF(V);
  let best = null,
    bv = -1e9;
  for (const c of legalLeads(V.hand)) {
    const n = c.length,
      L = sumPts(c),
      p = pBeat(V, X, c);
    let cost = 0;
    for (const x of c) cost += cardCost(x, V.T);
    const v = (1 - p) * (L + 1.2 * n + 3) - p * (L + 1.5 * n) - f * cost + (nz ? (Math.random() - 0.5) * nz : 0);
    if (v > bv) {
      bv = v;
      best = c;
    }
  }
  return best;
}
function quickResp(V, nz) {
  const lead = V.trick.lead,
    L = sumPts(lead),
    f = futureF(V);
  let best = null,
    bv = -1e9;
  for (const s of legalResps(V.hand, lead, V.T, V.strict)) {
    const win = beats(lead, s, V.T),
      S = sumPts(s);
    let cost = 0;
    for (const x of s) cost += cardCost(x, V.T);
    const v = (win ? L + S + 3 : -(L + S)) - f * cost + (nz ? (Math.random() - 0.5) * nz : 0);
    if (v > bv) {
      bv = v;
      best = s;
    }
  }
  return best;
}
function runOut(r) {
  let g = 0;
  while (r.phase !== 'over' && g++ < 60) {
    if (r.phase === 'lead') r.lead(quickLead(viewOf(r, r.leader), 0.3));
    else if (r.phase === 'resp') r.respond(quickResp(viewOf(r, 1 - r.trick.leader), 0.3));
    else r.collect();
  }
}
function playout(r, s) {
  runOut(r);
  const d = (r.pts[s] - r.pts[1 - s]) / 1000;
  if (r.winner === null) return 0.5 + d;
  return (r.winner === s ? 1 : 0) + d;
}
// რთული: ბევრი შემთხვევითი "გაგრძელება" (Monte Carlo) და საუკეთესო სვლის არჩევა
function mcPick(V, cands, opt) {
  const ms = (opt && opt.ms) || 450,
    maxDet = (opt && opt.dets) || 260,
    lead = !V.trick,
    sc = new Float64Array(cands.length),
    t0 = Date.now();
  for (let d = 0; d < maxDet; d++) {
    const base = determinize(V);
    for (let i = 0; i < cands.length; i++) {
      const r = base.clone();
      if (lead) r.lead(cands[i]);
      else r.respond(cands[i]);
      sc[i] += playout(r, V.s);
    }
    if ((d & 1) === 1 && Date.now() - t0 > ms) break;
  }
  let bi = 0;
  for (let i = 1; i < cands.length; i++) if (sc[i] > sc[bi]) bi = i;
  return cands[bi];
}
function randPick(V, cands) {
  if (!V.trick) {
    const singles = cands.filter((c) => c.length === 1);
    return Math.random() < 0.8 ? singles[mathRnd(singles.length)] : cands[mathRnd(cands.length)];
  }
  return cands[mathRnd(cands.length)];
}
// level: 0 მარტივი, 1 საშუალო, 2 რთული
// თამაშში იღბალი დიდ როლს თამაშობს, ამიტომ დაბალ დონეებს შევცდომებს ვუმატებთ:
// მარტივი ~25% დროს ფიქრობს, საშუალო ~70%, რთული ყოველთვის (+ Monte Carlo გათვლა)
const SMART = [0.25, 0.7];
function botPlay(V, level, opt) {
  const lead = !V.trick;
  const cands = lead ? legalLeads(V.hand) : legalResps(V.hand, V.trick.lead, V.T, V.strict);
  if (cands.length === 1) return cands[0];
  if (level >= 2) return mcPick(V, cands, opt);
  if (Math.random() < SMART[level]) return lead ? quickLead(V, 3) : quickResp(V, 3);
  return randPick(V, cands);
}

// ---------------------------------------------------------------- დავი (ბოტის გადაწყვეტილებები)
// რაუნდის მოგების ალბათობა V.s-ისთვის ახლანდელი მდგომარეობიდან (Monte Carlo; ფრე = 0.5)
function winProb(V, n, ms) {
  const t0 = Date.now();
  let sum = 0,
    k = 0;
  for (let i = 0; i < n; i++) {
    const r = determinize(V);
    runOut(r);
    sum += r.winner === null ? 0.5 : r.winner === V.s ? 1 : 0;
    k++;
    if ((i & 7) === 7 && Date.now() - t0 > ms) break;
  }
  return k ? sum / k : 0.5;
}
// დონეები: n/ms — გათვლის სიზუსტე, noise — შეცდომა შეფასებაში, thr — რა ალბათობაზე ბედავს გაზრდას,
// step — თითო მომდევნო დონეზე რამდენით უფრო ფრთხილია, prob — რამდენად ხშირად ფიქრობს საერთოდ გაზრდაზე
const DV = [
  { n: 14, ms: 40, noise: 0.14, thr: 0.84, step: 0.05, prob: 0.3 }, // მარტივი: იშვიათად და მხოლოდ ძალიან კარგ ხელზე
  { n: 50, ms: 120, noise: 0.06, thr: 0.76, step: 0.045, prob: 0.6 }, // საშუალო
  { n: 150, ms: 300, noise: 0, thr: 0.7, step: 0.04, prob: 0.85 }, // რთული: ზუსტი გათვლა
];
const jitter = (a) => (a ? (Math.random() + Math.random() + Math.random() - 1.5) * 2 * a : 0);
// c: { S: ახლანდელი ფასი, me/opp: მატჩის ქულები, target }
const gain = (c, L) => Math.min(L, c.target - c.me); // მოგებისას რეალურად რამდენი ქულა სჭირდება
const loss = (c, L) => Math.min(L, c.target - c.opp);
// ღირს თუ არა L-ზე გაზრდა: თუ ორივე ზღვარზე ისედაც ერთი და იგივეა, გაზრდას აზრი არ აქვს
const pointless = (c, L) => gain(c, L) === gain(c, L - 1) && loss(c, L) === loss(c, L - 1);
function botRaise(V, level, c) {
  const P = DV[level],
    L = c.S + 1;
  if (L > MAXS || pointless(c, L) || Math.random() > P.prob) return false;
  const p = winProb(V, P.n, P.ms) + jitter(P.noise);
  return p >= P.thr + P.step * (L - 2);
}
// პასუხი მოწინააღმდეგის შეთავაზებაზე (c.L = შემოთავაზებული ფასი): 'acc' | 're' | 'fold'
function botAnswer(V, level, c) {
  const P = DV[level],
    L = c.L;
  const p = Math.max(0, Math.min(1, winProb(V, P.n, P.ms) + jitter(P.noise)));
  if (L < MAXS && !pointless(c, L + 1) && Math.random() < P.prob && p >= P.thr + P.step * (L - 1) + 0.02) return 're';
  const acc = p * gain(c, L) - (1 - p) * loss(c, L),
    fold = -loss(c, c.S);
  return acc >= fold ? 'acc' : 'fold';
}

// ---------------------------------------------------------------- წყვილებში (2×2)
// სავარძლები 0..3 საათის ისრის მიმართულებით; გუნდი = სავარძელი % 2 (პარტნიორი პირდაპირ ზის)
class Round4 {
  constructor(H) {
    this.n = 4;
    this.H = H;
    this.big = H === 5;
    this.WIN = this.big ? 61 : 31;
    this.hands = [[], [], [], []];
    this.stock = [];
    this.trump = -1;
    this.T = -1;
    this.pts = [0, 0]; // გუნდების ქულები
    this.pile = [0, 0];
    this.used = new Uint8Array(36);
    this.sec = new Uint8Array(36); // დახურულად დადებული კარტები: დამდები გუნდი + 1
    this.leader = 0;
    this.phase = 'lead'; // lead | resp | resolve | over
    this.trick = null; // { leader, plays:[{s,cards,hid}], best, bc, win, p, cut }
    this.dead = false;
    this.winner = null; // გუნდი
    this.end = null;
    this.strict = false;
    this.drew = false;
    this.tricks = 0;
    this.taken = [[], []];
    this.trumpBy = -1;
    this.buraBy = -1;
    this.stake = 1;
  }
  static deal(dealer, strict, H) {
    const r = new Round4(H === 5 ? 5 : 3);
    r.strict = !!strict;
    const d = shuffle(Array.from({ length: 36 }, (_, i) => i).filter((c) => inD(c, r.big)));
    for (let k = 0; k < r.H; k++) for (let j = 1; j <= 4; j++) r.hands[(dealer + j) % 4].push(d.pop());
    r.hands.forEach((h) => h.sort((a, b) => a - b));
    r.trump = d.pop();
    r.T = suit(r.trump);
    r.stock = d;
    r.stock.push(r.trump);
    r.leader = (dealer + 1) % 4;
    r.startTrick();
    return r;
  }
  trumpIn() {
    return this.stock.length > 0 && this.stock[this.stock.length - 1] === this.trump;
  }
  holder() {
    return this.trumpBy >= 0 && this.hands[this.trumpBy].includes(this.trump) ? this.trumpBy : -1;
  }
  turn() {
    return this.phase === 'lead' ? this.leader : this.phase === 'resp' ? (this.trick.leader + this.trick.plays.length) % 4 : -1;
  }
  finish(team, why) {
    this.phase = 'over';
    this.winner = team;
    this.end = why;
  }
  startTrick() {
    this.phase = 'lead';
    this.trick = null;
    for (let j = 0; j < 4; j++) {
      const p = (this.leader + j) % 4;
      if (isBura(this.hands[p], this.T, this.H)) {
        this.buraBy = p;
        return this.finish(p % 2, 'bura');
      }
    }
  }
  lead(cards) {
    const L = this.leader,
      h = this.hands[L];
    for (const c of cards) h.splice(h.indexOf(c), 1);
    const cs = cards.slice().sort((a, b) => a - b);
    this.trick = { leader: L, plays: [{ s: L, cards: cs, hid: false }], best: L, bc: cs, win: -1, p: 0, cut: false };
    this.phase = 'resp';
  }
  // სავალდებულო ჩაჭრა არ მოქმედებს, თუ პარტნიორი ახლა იგებს
  resps(s) {
    const t = this.trick,
      all = subsets(this.hands[s], t.bc.length);
    if (!this.strict || t.best % 2 === s % 2) return all;
    const b = all.filter((x) => beats(t.bc, x, this.T));
    return b.length ? b : all;
  }
  must(s) {
    const t = this.trick;
    return this.strict && t.best % 2 !== s % 2 && subsets(this.hands[s], t.bc.length).some((x) => beats(t.bc, x, this.T));
  }
  respond(cards) {
    const t = this.trick,
      s = this.turn(),
      h = this.hands[s];
    for (const c of cards) h.splice(h.indexOf(c), 1);
    const cs = cards.slice().sort((a, b) => a - b),
      beat = beats(t.bc, cs, this.T);
    t.plays.push({ s, cards: cs, hid: !beat && this.H === 3 }); // 3 კარტიანში ვერგადაჭრილი კარტები დახურულია
    if (beat) {
      t.best = s;
      t.bc = cs;
    }
    if (t.plays.length === 4) {
      t.win = t.best;
      t.p = t.plays.reduce((a, x) => a + sumPts(x.cards), 0);
      t.cut = t.win !== t.leader && suit(t.plays[0].cards[0]) !== this.T && t.bc.some((c) => suit(c) === this.T);
      this.phase = 'resolve';
    }
  }
  bank() {
    const t = this.trick,
      w = t.win,
      tm = w % 2;
    this.pts[tm] += t.p;
    for (const p of t.plays) {
      this.pile[tm] += p.cards.length;
      this.taken[tm].push(...p.cards);
      for (const c of p.cards) {
        this.used[c] = 1;
        if (p.hid) this.sec[c] = 1 + (p.s % 2);
      }
    }
    this.leader = w;
    this.trick = null;
    this.tricks++;
  }
  claim(seat) {
    if (this.phase === 'resolve' && this.trick.win === seat) this.bank();
    const tm = seat % 2;
    if (this.pts[tm] >= this.WIN) this.finish(tm, 'var');
    else this.finish(1 - tm, 'wrong');
  }
  collect() {
    const w = this.trick.win;
    this.bank();
    this.drew = false;
    const n = this.H - this.hands[0].length;
    if (n > 0 && !this.dead) {
      if (this.stock.length >= 4 * n) {
        for (let k = 0; k < n; k++)
          for (let j = 0; j < 4; j++) {
            const p = (w + j) % 4,
              c = this.stock.shift();
            this.hands[p].push(c);
            if (c === this.trump) this.trumpBy = p;
          }
        this.hands.forEach((h) => h.sort((a, b) => a - b));
        this.drew = true;
      } else this.dead = true;
    }
    if (!this.hands[0].length) {
      const a = this.pts[0],
        b = this.pts[1];
      if (Math.max(a, b) >= this.WIN && a !== b) return this.finish(a > b ? 0 : 1, 'end');
      return this.finish(null, 'none');
    }
    this.startTrick();
  }
}
// ბოტი წყვილებში: ევრისტიკა (საჯარო ინფორმაცია + საკუთარი ხელი), პარტნიორის გათვალისწინებით
function botPlay4(r, s, level) {
  const t = r.trick,
    tm = s % 2,
    used = r.used.slice();
  for (let c = 0; c < 36; c++) if (r.sec[c] && r.sec[c] - 1 !== tm) used[c] = 0;
  const V = {
    s, hand: r.hands[s], stockN: r.stock.length, trump: r.trump, T: r.T, trumpIn: r.trumpIn(), trumpBy: -9, tricks: r.tricks,
    oppN: r.hands.reduce((a, h, i) => a + (i === s ? 0 : h.length), 0), used, pts: [0, 0], strict: r.strict, dead: r.dead,
    leader: r.leader, H: r.H, big: r.big, WIN: r.WIN,
    trick: t ? { lead: t.plays.filter((p) => !p.hid || p.s % 2 === tm).flatMap((p) => p.cards), resp: null } : null,
  };
  const cands = t ? r.resps(s) : legalLeads(V.hand);
  if (cands.length === 1) return cands[0];
  if (Math.random() > [0.25, 0.7, 1][level]) return cands[mathRnd(cands.length)];
  const nz = level === 2 ? 0.6 : 3;
  if (!t) {
    // ჩამოსვლა: ერთი მეტოქე მხოლოდ მაშინ აჭრის n კარტს, თუ თვითონ ჰყავს n გადამჭრელი
    const X = unseenCtx(V),
      hi = r.hands[(s + 1) % 4].length,
      f0 = futureF(V);
    let bl = null,
      bvl = -1e9;
    for (const c of cands) {
      const n = c.length,
        Lp = sumPts(c);
      let weak = c[0],
        b = 0,
        cost = 0;
      for (const x of c) {
        if (str(x) < str(weak)) weak = x;
        cost += cardCost(x, r.T);
      }
      for (const u of X.U) if (beat1(weak, u, r.T)) b++;
      const p1 = pAtLeast(X.u, b, hi, n),
        p = 1 - (1 - p1) * (1 - p1);
      const v = (1 - p) * (Lp + 10 * n) - p * (Lp + 1.5 * n) - f0 * cost + (Math.random() - 0.5) * nz;
      if (v > bvl) {
        bvl = v;
        bl = c;
      }
    }
    return bl;
  }
  const f = futureF(V),
    mine = t.best % 2 === tm,
    k = 3 - t.plays.length,
    L = t.plays.reduce((a, p) => a + sumPts(p.cards), 0);
  let best = null,
    bv = -1e9;
  for (const c of cands) {
    const win = beats(t.bc, c, r.T),
      S = sumPts(c);
    let cost = 0;
    for (const x of c) cost += cardCost(x, r.T);
    let v;
    if (mine) v = (k === 0 ? S : S * 0.5) - f * cost * (win ? 1.3 : 1);
    else v = (win ? L + S + 3 - (k > 0 ? 2 : 0) : -(L + S)) - f * cost;
    v += (Math.random() - 0.5) * nz;
    if (v > bv) {
      bv = v;
      best = c;
    }
  }
  return best;
}

module.exports = {
  MAXS, DN, winProb, botRaise, botAnswer,
  PT, WIN, inDeck, suit, str, sumPts, shuffle, rndInt: randomInt,
  beats, legalLeads, legalResps, mustBeat, isBura, isMolodka, subsets,
  Round, viewOf, determinize, botPlay, Round4, botPlay4, inD,
};
