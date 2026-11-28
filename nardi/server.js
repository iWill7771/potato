// გაშვება: node server.js
const http = require("http"),
  fs = require("fs"),
  os = require("os");
const path = require("path"),
  M = {
    ".html": "text/html;charset=utf-8",
    ".mp3": "audio/mpeg",
    ".wav": "audio/wav",
    ".ogg": "audio/ogg",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
  };
const C = {},
  T = {};
let n = 0,
  k = 0;
const send = (i, m) => C[i] && C[i].write("data:" + JSON.stringify(m) + "\n\n");
const bc = () => {
  const l = Object.values(T)
    .filter((t) => !t.g)
    .map((t) => ({ id: t.id, name: t.name, hc: t.hc }));
  for (const i in C) send(i, { t: "tables", l });
};
const mine = (id) => Object.values(T).find((t) => t.h == id || t.g == id);
const other = (t, id) => (t.h == id ? t.g : t.h);
function leave(id) {
  const t = mine(id);
  if (t) {
    send(other(t, id), { t: "left" });
    delete T[t.id];
  }
  bc();
}
http
  .createServer((q, r) => {
    if (q.url == "/ev") {
      const id = ++n;
      r.writeHead(200, {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
      });
      C[id] = r;
      send(id, { t: "hi", id });
      bc();
      q.on("close", () => {
        delete C[id];
        leave(id);
      });
    } else if (q.url == "/api") {
      let b = "";
      q.on("data", (d) => (b += d)).on("end", () => {
        try {
          const m = JSON.parse(b),
            id = m.id;
          if (m.t == "create") {
            leave(id);
            T[++k] = {
              id: k,
              name: String(m.name).slice(0, 20),
              h: id,
              hc: m.hc ? 1 : 0,
            };
            send(id, { t: "made" });
            bc();
          } else if (m.t == "join") {
            const t = T[m.tid];
            if (t && !t.g && t.h != id) {
              t.g = id;
              send(t.h, { t: "go", seat: 0, hc: t.hc });
              send(id, { t: "go", seat: 1, hc: t.hc });
              bc();
            }
          } else if (m.t == "relay") {
            const t = mine(id);
            t && send(other(t, id), m.m);
          }
        } catch (e) {}
        r.end();
      });
    } else {
      const f = path.join(
          __dirname,
          q.url == "/" ? "index.html" : q.url.split("?")[0],
        ),
        ct = M[path.extname(f)];
      if (!ct || !f.startsWith(__dirname)) {
        r.writeHead(404);
        return r.end();
      }
      fs.readFile(f, (e, d) => {
        if (e) {
          r.writeHead(404);
          return r.end();
        }
        const h = { "Content-Type": ct, "Accept-Ranges": "bytes" };
        // Range მხარდაჭერა, რომ ფონური მუსიკა (loop) სწორად იმუშაოს
        const rg = /^bytes=(\d*)-(\d*)$/.exec(q.headers.range || "");
        if (rg && (rg[1] || rg[2])) {
          const s = rg[1] ? +rg[1] : Math.max(0, d.length - +rg[2]);
          const en = rg[1] && rg[2] ? Math.min(+rg[2], d.length - 1) : d.length - 1;
          if (s > en) {
            r.writeHead(416, { "Content-Range": "bytes */" + d.length });
            return r.end();
          }
          h["Content-Range"] = `bytes ${s}-${en}/${d.length}`;
          h["Content-Length"] = en - s + 1;
          r.writeHead(206, h);
          return r.end(d.subarray(s, en + 1));
        }
        r.writeHead(200, h);
        r.end(d);
      });
    }
  })
  .listen(3000, "0.0.0.0", () => {
    console.log("ნარდი მზადაა. გახსენი ბრაუზერში:");
    Object.values(os.networkInterfaces())
      .flat()
      .filter((i) => i.family == "IPv4" && !i.internal)
      .forEach((i) => console.log("  http://" + i.address + ":3000"));
  });
