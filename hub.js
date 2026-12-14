// ერთი პორტი, ერთი საიტი: node hub.js
// ჰაბი თვითონ უშვებს ყველა თამაშის server.js-ს და აჩვენებს მათ /<თამაში>/ მისამართზე.
const http = require('http'), net = require('net'), fs = require('fs'), os = require('os'), path = require('path');
const { spawn } = require('child_process');

const ROOT = __dirname;
const PORT = +process.env.PORT || 3000;
const BASE_INNER = +process.env.INNER_PORT || 4100;
const games = JSON.parse(fs.readFileSync(path.join(ROOT, 'games.json'), 'utf8'));
const MIME = {
  '.html': 'text/html;charset=utf-8', '.js': 'text/javascript;charset=utf-8', '.css': 'text/css;charset=utf-8',
  '.json': 'application/json', '.txt': 'text/plain;charset=utf-8', '.mp3': 'audio/mpeg', '.wav': 'audio/wav',
  '.ogg': 'audio/ogg', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon', '.woff2': 'font/woff2',
};

// ---------------------------------------------------------------- კლიენტის „შიმი“
// თამაშები სერვერს მიმართავენ აბსოლუტური გზებით (/ev, /api, ...). ეს კოდი მათ /<თამაში>/-ს უმატებს.
const SHIM = (base) => `(function(){var B=${JSON.stringify(base)};
function fx(u){if(typeof u!=='string')return u;
 if(u[0]==='/'&&u[1]!=='/'&&u!==B&&u.indexOf(B+'/')!==0&&u.indexOf(B+'?')!==0)return B+u;
 var o=location.origin;if(u.indexOf(o+'/')===0){var r=u.slice(o.length);if(r!==B&&r.indexOf(B+'/')!==0&&r.indexOf(B+'?')!==0)return o+B+r}
 return u}
var f=window.fetch;if(f)window.fetch=function(u,o){return f.call(this,(typeof u==='string')?fx(u):u,o)};
var E=window.EventSource;if(E){var NE=function(u,o){return new E(fx(u),o)};NE.prototype=E.prototype;NE.CONNECTING=0;NE.OPEN=1;NE.CLOSED=2;window.EventSource=NE}
var xo=XMLHttpRequest.prototype.open;XMLHttpRequest.prototype.open=function(m,u){arguments[1]=fx(u);return xo.apply(this,arguments)};
if(navigator.sendBeacon){var sb=navigator.sendBeacon.bind(navigator);navigator.sendBeacon=function(u,d){return sb(fx(u),d)}}
var W=window.WebSocket;if(W){var NW=function(u,p){try{var x=new URL(u,location.href);
 if(x.host===location.host&&(x.protocol==='ws:'||x.protocol==='wss:')){if(x.pathname==='/')x.pathname=B+'/';else if(x.pathname.indexOf(B+'/')!==0&&x.pathname!==B)x.pathname=B+x.pathname;u=x.toString()}}catch(e){}
 return p===undefined?new W(u):new W(u,p)};NW.prototype=W.prototype;NW.CONNECTING=0;NW.OPEN=1;NW.CLOSING=2;NW.CLOSED=3;window.WebSocket=NW}
})();`;


// ---------------------------------------------------------------- „მენიუში დაბრუნების“ ღილაკი (ემატება ყველა თამაშს)
function homeButton() {
  if (window.top !== window) return;
  function init() {
    var host = document.createElement('div');
    host.style.cssText = 'position:fixed;left:max(10px,env(safe-area-inset-left));bottom:max(10px,env(safe-area-inset-bottom));z-index:2147483647';
    var r = host.attachShadow({ mode: 'open' });
    r.innerHTML =
      '<style>' +
      '*{box-sizing:border-box;font-family:Sylfaen,"Noto Sans Georgian",system-ui,sans-serif}' +
      '.b{border:2px solid #f3c64a;border-radius:999px;padding:13px 24px;font-size:19px;font-weight:700;background:#e0a526;color:#2a0f1a;cursor:pointer;box-shadow:0 4px 16px rgba(0,0,0,.55),0 0 0 3px rgba(42,15,26,.55);transition:transform .15s,box-shadow .15s}' +
      '.b:hover,.b:focus-visible{transform:translateY(-2px) scale(1.04);box-shadow:0 6px 20px rgba(0,0,0,.6),0 0 0 3px rgba(42,15,26,.55)}' +
      '.b:focus-visible,button:focus-visible{outline:3px solid #e0a526;outline-offset:2px}' +
      '.m{position:fixed;inset:0;background:rgba(0,0,0,.6);display:none;align-items:center;justify-content:center;padding:20px}' +
      '.m.on{display:flex}' +
      '.d{background:#2a0f1a;color:#efe6d2;border-radius:16px;padding:24px;max-width:340px;width:100%;text-align:center;box-shadow:0 10px 40px rgba(0,0,0,.6)}' +
      '.d p{margin:0 0 20px;font-size:20px}' +
      '.r{display:flex;gap:10px}.r button{flex:1;border-radius:999px;padding:11px 8px;font-size:16px;cursor:pointer;border:1px solid #5a2c3d;background:transparent;color:#efe6d2}' +
      '.r .n{background:#e0a526;color:#2a0f1a;border-color:#e0a526;font-weight:600}' +
      '</style>' +
      '<button class="b" type="button">← მენიუ</button>' +
      '<div class="m"><div class="d" role="dialog" aria-modal="true"><p>გსურთ გასვლა?</p>' +
      '<div class="r"><button class="y" type="button">გასვლა</button><button class="n" type="button">დარჩენა</button></div></div></div>';
    var m = r.querySelector('.m'), stay = r.querySelector('.n');
    function open() { m.classList.add('on'); stay.focus(); }
    function close() { m.classList.remove('on'); }
    r.querySelector('.b').onclick = open;
    stay.onclick = close;
    r.querySelector('.y').onclick = function () { location.href = '/'; };
    m.onclick = function (e) { if (e.target === m) close(); };
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && m.classList.contains('on')) close(); }, true);
    document.body.appendChild(host);
  }
  if (document.body) init(); else document.addEventListener('DOMContentLoaded', init);
}

// ---------------------------------------------------------------- თამაშების გაშვება
games.forEach((g, i) => {
  g.dir = path.resolve(ROOT, g.dir);
  g.base = '/' + g.id;
  g.port = BASE_INNER + i;
  g.hasServer = fs.existsSync(path.join(g.dir, 'server.js'));
  g.entry = g.entry || 'index.html'; // საწყისი ფაილი, თუ server.js არ აქვს
  g.ready = false;
  g.fails = 0;
});
const byId = Object.fromEntries(games.map((g) => [g.id, g]));

function start(g) {
  if (!g.hasServer) return;
  const child = spawn(process.execPath, ['-r', path.join(ROOT, 'hub-listen.js'), 'server.js'], {
    cwd: g.dir,
    env: { ...process.env, PORT: String(g.port), HUB_PORT: String(g.port) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const t0 = Date.now();
  const log = (d) => String(d).split('\n').filter(Boolean).forEach((l) => console.log(`[${g.id}] ${l}`));
  child.stdout.on('data', log);
  child.stderr.on('data', log);
  child.on('exit', (code) => {
    g.ready = false;
    g.fails = Date.now() - t0 > 20000 ? 0 : g.fails + 1;
    const wait = Math.min(15000, 1000 * 2 ** g.fails);
    console.log(`[${g.id}] გაჩერდა (კოდი ${code}); თავიდან ვუშვებ ${wait / 1000} წმ-ში`);
    setTimeout(() => start(g), wait);
  });
  g.child = child;
}
function probe() {
  for (const g of games) {
    if (!g.hasServer) { g.ready = fs.existsSync(path.join(g.dir, g.entry)); continue; }
    const s = net.connect(g.port, '127.0.0.1');
    s.on('connect', () => { g.ready = true; s.destroy(); });
    s.on('error', () => { g.ready = false; });
  }
}
setInterval(probe, 2000).unref();

// ---------------------------------------------------------------- HTML-ის გადამუშავება
function rewriteHtml(g, html) {
  for (const [a, b] of g.patch || []) html = html.split(a).join(b);
  html = html.replace(/(\s(?:src|href|action)=)(["'])\/(?!\/)/gi, (m, p, q) => `${p}${q}${g.base}/`);
  const tag = `<script>${SHIM(g.base)}</script><script>(${homeButton.toString()})()</script>`;
  return /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (m) => m + tag) : tag + html;
}

// ---------------------------------------------------------------- პროქსი
function startingPage(res, g) {
  res.writeHead(503, { 'Content-Type': 'text/html;charset=utf-8', 'Retry-After': '2' });
  res.end(`<meta charset=utf-8><meta http-equiv=refresh content=2><body style="font-family:sans-serif;background:#2a0f1a;color:#efe6d2;display:grid;place-items:center;height:100vh;margin:0"><p>${g.title} ირთვება…</p>`);
}
function proxy(req, res, g, rest) {
  if (!g.ready) return startingPage(res, g);
  const headers = { ...req.headers, host: `127.0.0.1:${g.port}` };
  delete headers['accept-encoding']; // რომ HTML გავშიფროთ/შევცვალოთ
  const up = http.request({ host: '127.0.0.1', port: g.port, method: req.method, path: rest, headers }, (ur) => {
    const ct = String(ur.headers['content-type'] || '');
    const h = { ...ur.headers };
    if (h.location && h.location.startsWith('/') && !h.location.startsWith('//')) h.location = g.base + h.location;
    if (ct.startsWith('text/html')) {
      const chunks = [];
      ur.on('data', (c) => chunks.push(c));
      ur.on('end', () => {
        const body = Buffer.from(rewriteHtml(g, Buffer.concat(chunks).toString('utf8')));
        delete h['content-length']; delete h['content-range']; delete h['transfer-encoding'];
        h['content-length'] = body.length;
        h['cache-control'] = 'no-cache';
        res.writeHead(ur.statusCode, h);
        res.end(body);
      });
    } else {
      res.writeHead(ur.statusCode, h);
      if (ct.startsWith('text/event-stream')) res.flushHeaders();
      ur.pipe(res);
    }
  });
  up.on('error', () => { if (!res.headersSent) startingPage(res, g); else res.destroy(); });
  res.on('close', () => up.destroy());
  req.pipe(up);
}

// ერთგვაროვანი სტატიკა: იმ თამაშებისთვის, რომლებსაც server.js არ აქვთ
function serveStatic(req, res, g, rest) {
  let rel;
  try { rel = decodeURIComponent(rest.split('?')[0]); } catch (e) { res.writeHead(400); return res.end(); }
  const f = path.join(g.dir, rel === '/' ? g.entry : rel);
  const ct = MIME[path.extname(f).toLowerCase()];
  if (!ct || !f.startsWith(g.dir + path.sep)) { res.writeHead(404); return res.end(); }
  fs.readFile(f, (e, buf) => {
    if (e) { res.writeHead(404); return res.end(); }
    if (ct.startsWith('text/html')) buf = Buffer.from(rewriteHtml(g, buf.toString('utf8')));
    res.writeHead(200, { 'Content-Type': ct, 'Content-Length': buf.length });
    res.end(buf);
  });
}

function lanAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces()))
    for (const a of list || []) if (a.family === 'IPv4' && !a.internal) out.push(`http://${a.address}:${PORT}`);
  return out;
}

const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  const p = u.pathname;
  if (p === '/' || p === '/index.html') return fs.readFile(path.join(ROOT, 'index.html'), (e, b) => {
    if (e) { res.writeHead(500); return res.end('index.html ვერ მოიძებნა'); }
    res.writeHead(200, { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-cache' });
    res.end(b);
  });
  if (p === '/__hub/games') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    return res.end(JSON.stringify({
      lan: lanAddresses(),
      games: games.map((g) => ({ id: g.id, title: g.title, desc: g.desc, glyph: g.glyph, ready: g.ready })),
    }));
  }
  if (p === '/health') { res.writeHead(200); return res.end('ok'); }
  const m = /^\/([^/]+)(\/.*)?$/.exec(p);
  const g = m && byId[m[1]];
  if (!g) { res.writeHead(404, { 'Content-Type': 'text/plain;charset=utf-8' }); return res.end('ასეთი თამაში არ არსებობს'); }
  if (!m[2]) { res.writeHead(301, { Location: g.base + '/' + u.search }); return res.end(); }
  const rest = m[2] + u.search;
  return g.hasServer ? proxy(req, res, g, rest) : serveStatic(req, res, g, rest);
});

// WebSocket (მაგ. სიტყვობანასთვის)
server.on('upgrade', (req, sock, head) => {
  const m = /^\/([^/?]+)(\/[^?]*)?(\?.*)?$/.exec(req.url);
  const g = m && byId[m[1]];
  if (!g || !g.hasServer || !g.ready) return sock.destroy();
  const rest = (m[2] || '/') + (m[3] || '');
  const up = net.connect(g.port, '127.0.0.1', () => {
    let h = `${req.method} ${rest} HTTP/1.1\r\n`;
    for (let i = 0; i < req.rawHeaders.length; i += 2) {
      const k = req.rawHeaders[i];
      h += `${k}: ${k.toLowerCase() === 'host' ? '127.0.0.1:' + g.port : req.rawHeaders[i + 1]}\r\n`;
    }
    up.write(h + '\r\n');
    if (head && head.length) up.write(head);
    sock.pipe(up).pipe(sock);
  });
  up.on('error', () => sock.destroy());
  sock.on('error', () => up.destroy());
});

server.keepAliveTimeout = 0;
server.requestTimeout = 0;

function stopAll() { for (const g of games) { g.fails = 99; g.child && g.child.kill(); } process.exit(0); }
process.on('SIGINT', stopAll);
process.on('SIGTERM', stopAll);
process.on('uncaughtException', (e) => console.error(e));

games.forEach((g) => {
  if (!fs.existsSync(g.dir)) return console.log(`! ფოლდერი ვერ მოიძებნა: ${g.dir} (${g.title} გამოტოვებულია)`);
  start(g);
});
probe();
server.listen(PORT, '0.0.0.0', () => {
  console.log('\nთამაშები გაშვებულია');
  console.log('  ამ კომპიუტერზე:  http://localhost:' + PORT);
  lanAddresses().forEach((a) => console.log('  ლოკალურ ქსელში:  ' + a));
});
