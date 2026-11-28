// ჩაიტვირთება თითოეულ თამაშის სერვერთან (node -r hub-listen.js server.js).
// აიძულებს სერვერს, მოუსმინოს ჰაბის მიერ მიცემულ შიდა პორტზე,
// თუნდაც თამაშის კოდში პორტი 3000-ად იყოს ჩაწერილი.
const net = require('net');
const orig = net.Server.prototype.listen;
net.Server.prototype.listen = function (...args) {
  const port = process.env.HUB_PORT;
  if (!port) return orig.apply(this, args);
  const cb = args.find((a) => typeof a === 'function');
  return orig.call(this, +port, '127.0.0.1', cb);
};
