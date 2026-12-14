'use strict';
// ჯოკერი — წესები და ბოტები (სერვერი იყენებს).
// კარტი: 0..35 = მასტი*9 + ძალა (ძალა 0..8 = 6 7 8 9 10 J Q K A); 36 და 37 = ჯოკერი.
// ამოღებულია ♠6 და ♣6 (id 0 და 27) → 34 + 2 ჯოკერი = 36 კარტი. მასტები: 0 ♠  1 ♥  2 ♦  3 ♣
const { randomInt } = require('crypto');

const isJ = (c) => c >= 36, suit = (c) => (c / 9) | 0, rk = (c) => c % 9;

// ქულები ერთ ხელზე (b = დაკვეთა, t = აღებული). აქ შეგიძლია შეცვალო:
//   დაკვეთა შესრულდა: 50 + 50·b (პასი — 50) · ვერ შესრულდა: 10 ქულა ყოველ აღებულ ხელზე, ხოლო 0 აღებულზე −50.
const score = (b, t) => (b === t ? 50 + 50 * b : t > 0 ? 10 * t : -50);
// ფულკა: [1..8] · [9×4] · [8..1] · [9×4]. პრემია: თუ მოთამაშემ ფულკაში ყველა დაკვეთა შეასრულა, ემატება მისი საუკეთესო ხელის ქულა.
const PL = [[1, 2, 3, 4, 5, 6, 7, 8], [9, 9, 9, 9], [8, 7, 6, 5, 4, 3, 2, 1], [9, 9, 9, 9]];
const plan = (k) => { const o = []; for (let p = 0; p < k; p++) for (const n of PL[p]) o.push({ n, p }); return o; };

const deck = () => { const d = []; for (let c = 0; c < 36; c++) if (c !== 0 && c !== 27) d.push(c); d.push(36, 37); return d; };
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const sortH = (h) => h.sort((a, b) => (isJ(a) - isJ(b)) || (suit(a) - suit(b)) || (rk(a) - rk(b)));

// ხელი: n კარტი ყველას. n<9 — კოზირი ბანქოს ზედა კარტია (ჯოკერი = უკოზირო).
// n=9 — პირველი მოსაუბრე ირჩევს კოზირს (ან უკოზირო) პირველი 3 კარტის ნახვით.
function deal(n, dealer) {
  const d = shuffle(deck());
  const g = { n, dealer, hands: [0, 1, 2, 3].map((i) => d.slice(i * n, i * n + n)), trump: -1, tcard: -1, phase: 'bid',
    bids: [-1, -1, -1, -1], took: [0, 0, 0, 0], turn: (dealer + 1) % 4, trick: [], ls: -1, win: -1, last: null };
  if (n === 9) g.phase = 'trump';
  else { const t = d[4 * n]; g.tcard = t; g.trump = isJ(t) ? -1 : suit(t); g.hands.forEach(sortH); }
  return g;
}

// ბოლო მოსაუბრეს (დილერს) ეკრძალება ისეთი დაკვეთა, რომლითაც ჯამი = n
const forb = (g, s) => {
  if (s !== g.dealer) return -1;
  const f = g.n - g.bids.reduce((a, b) => a + (b > 0 ? b : 0), 0);
  return f >= 0 && f <= g.n ? f : -1;
};

// ლეგალური კარტები: მასტზე უნდა უპასუხო, თუ არა — კოზირით, თუ არც ის — ნებისმიერით. ჯოკერი ყოველთვის შეიძლება.
function legal(g, s) {
  const h = g.hands[s];
  if (!g.trick.length) return h.slice();
  const f = h.filter((c) => !isJ(c) && suit(c) === g.ls);
  let m;
  if (f.length) m = f;
  else { const t = g.trump >= 0 ? h.filter((c) => !isJ(c) && suit(c) === g.trump) : []; m = t.length ? t : h.filter((c) => !isJ(c)); }
  return m.concat(h.filter(isJ));
}

// jm: 'h' მაღალი (ართმევს ყველაფერს, მეორე ჯოკერი პირველს სჯობს) · 'l' დაბალი (ყველაზე სუსტი კარტი).
// პირველი სვლისას ჯოკერს მასტიც უნდა დაასახელო (js) — დანარჩენები ამ მასტზე გპასუხობენ.
function playCard(g, s, c, jm, js) {
  if (g.phase !== 'play' || g.turn !== s || !legal(g, s).includes(c)) return false;
  const e = { s, c };
  if (isJ(c)) {
    e.jm = jm === 'l' ? 'l' : 'h';
    if (!g.trick.length) { if (!(js >= 0 && js < 4)) return false; g.ls = e.js = js; }
  } else if (!g.trick.length) g.ls = suit(c);
  g.hands[s].splice(g.hands[s].indexOf(c), 1);
  g.trick.push(e);
  if (g.trick.length < 4) g.turn = (s + 1) % 4;
  else { g.turn = -1; g.phase = 'show'; g.win = winner(g); }
  return true;
}

function winner(g) {
  let best = -9, w = -1;
  g.trick.forEach((e, i) => {
    let p;
    if (isJ(e.c)) p = e.jm === 'h' ? 1000 + i : i === 0 ? 99 : -1; // დაბალი ჯოკერი პირველ სვლაზე = დასახელებული მასტის უმცირესი კარტი
    else { const s = suit(e.c); p = s === g.trump ? 200 + rk(e.c) : s === g.ls ? 100 + rk(e.c) : 0; }
    if (p > best) { best = p; w = e.s; }
  });
  return w;
}

// ---------------------------------------------------------------- ბოტები
const TP = [0.05, 0.1, 0.15, 0.2, 0.3, 0.4, 0.55, 0.75, 0.95]; // კოზირის კარტის აღების შანსი
const OP = [0, 0, 0, 0, 0.05, 0.1, 0.2, 0.4, 0.75]; // არაკოზირის
const est = (h, tr) => h.reduce((a, c) => a + (isJ(c) ? 1 : suit(c) === tr ? TP[rk(c)] : OP[rk(c)]), 0);

function botBid(g, s) {
  const e = est(g.hands[s], g.trump);
  let b = Math.max(0, Math.min(g.n, Math.round(e)));
  if (b === forb(g, s)) { const a = e > b ? b + 1 : b - 1; b = a < 0 ? b + 1 : a > g.n ? b - 1 : a; }
  return b;
}
function botTrump(g, s) {
  const h = g.hands[s].slice(0, 3), k = [0, 0, 0, 0];
  h.forEach((c) => { if (!isJ(c)) k[suit(c)] += rk(c) + 2; });
  return k.indexOf(Math.max(...k));
}
const by = (a, f, mx) => (a.length ? a.reduce((x, y) => ((mx ? f(y) > f(x) : f(y) < f(x)) ? y : x)) : null);

function botPlay(g, s) {
  const h = g.hands[s], L = legal(g, s), tr = g.trump, need = g.bids[s] - g.took[s], want = need > 0;
  const cost = (c) => (isJ(c) ? 100 : suit(c) === tr ? 50 + rk(c) : rk(c));
  const nj = L.filter((c) => !isJ(c)), jk = L.filter(isJ);
  const bestSuit = () => {
    const k = [0, 0, 0, 0]; h.forEach((c) => !isJ(c) && k[suit(c)]++);
    const t = k.indexOf(Math.max(...k)); return tr >= 0 && k[tr] >= k[t] - 1 ? tr : t;
  };
  if (!g.trick.length) { // ვიწყებ
    if (want) {
      if (jk.length && (need >= h.length || !nj.length)) return { c: jk[0], jm: 'h', js: bestSuit() };
      if (nj.length) return { c: by(nj, cost, true) };
    } else if (nj.length) return { c: by(nj, cost, false) };
    return { c: jk[0], jm: want ? 'h' : 'l', js: bestSuit() };
  }
  const opts = [];
  for (const c of L) isJ(c) ? opts.push({ c, jm: 'h' }, { c, jm: 'l' }) : opts.push({ c });
  const wins = (o) => winner({ ...g, trick: g.trick.concat({ s, c: o.c, jm: o.jm }) }) === s;
  const W = opts.filter(wins), N = opts.filter((o) => !wins(o));
  const oc = (o) => cost(o.c);
  if (want) return by(W, oc, false) || by(N.filter((o) => !isJ(o.c)), oc, false) || N[0];
  // ხელი აღარ მინდა: ვყრი ყველაზე მაღალ კარტს, რომელიც ვერ აიღებს (კოზირს ვინახავ)
  const dump = (o) => rk(o.c) - (suit(o.c) === tr ? 30 : 0);
  return by(N.filter((o) => !isJ(o.c)), dump, true) || N[0] || by(W, oc, false);
}

module.exports = { plan, deal, legal, playCard, winner, forb, score, sortH, botBid, botPlay, botTrump, isJ, suit, rk };
