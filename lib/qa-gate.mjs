// The only way out of the QA testers' browser (qa-accounts.mjs): a proxy on
// this computer that passes on the app under test and refuses everything else.
// A page's guard sees one page; a popup, a worker or a socket one opens comes
// through here all the same.
import http from 'node:http';
import net from 'node:net';

const LOCAL = /^(?:localhost|[a-z0-9.-]+\.localhost|127\.0\.0\.1|\[::1\])$/i;
const PASSED_ON = name => !/^(?:proxy-.*|connection|keep-alive|transfer-encoding|upgrade|te|trailer)$/i.test(name);

function address(url) {
  const { protocol, hostname, port } = new URL(url);
  return { hostname, port: Number(port) || (/^(?:https|wss):$/.test(protocol) ? 443 : 80) };
}
const key = ({ hostname, port }) => hostname.toLowerCase() + ':' + port;
// Chromium resolves every *.localhost to this computer; Node asks the system.
const target = ({ hostname, port }) => ({ port, host: /localhost$/i.test(hostname) ? 'localhost' : hostname.replace(/^\[|\]$/g, '') });

export class Gate {
  constructor() {
    this.allowed = new Set();
    this.refused = new Set();
    this.sockets = new Set();
    this.server = http.createServer((request, response) => this.request(request, response));
    this.server.on('connect', (request, socket, head) => this.connect(request, socket, head));
    this.server.on('connection', socket => {
      this.sockets.add(socket);
      socket.on('close', () => this.sockets.delete(socket));
      socket.on('error', () => {});
    });
  }

  async open() {
    await new Promise((resolve, reject) => {
      this.server.once('error', reject);
      this.server.listen(0, '127.0.0.1', resolve);
    });
    return 'http://127.0.0.1:' + this.server.address().port;
  }

  allow(origin) {
    const app = address(origin);
    if (LOCAL.test(app.hostname)) this.allowed.add(key(app));
  }

  // Where this request may go, or null.
  admit(url) {
    let app;
    try { app = address(url); } catch { return null; }
    if (this.allowed.has(key(app))) return target(app);
    if (this.refused.size < 50) this.refused.add(key(app));
    return null;
  }

  request(request, response) {
    const to = /^http:\/\//i.test(request.url) ? this.admit(request.url) : null;
    if (!to) return response.writeHead(403).end();
    const { pathname, search } = new URL(request.url);
    const headers = Object.fromEntries(Object.entries(request.headers).filter(([name]) => PASSED_ON(name)));
    const onward = http.request({ ...to, method: request.method, path: pathname + search, headers }, answer => {
      const raw = answer.rawHeaders.flatMap((name, index, all) => (index % 2 || !PASSED_ON(name) ? [] : [name, all[index + 1]]));
      response.writeHead(answer.statusCode, answer.statusMessage, raw);
      answer.on('error', () => response.destroy());
      answer.pipe(response);
    });
    onward.on('error', () => (response.headersSent ? response.destroy() : response.writeHead(502).end()));
    response.on('close', () => onward.destroy());
    request.pipe(onward);
  }

  // https, and every WebSocket, asks for a tunnel to one host and port.
  connect(request, socket, head) {
    const to = this.admit('http://' + request.url);
    if (!to) return socket.end('HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\n\r\n');
    const onward = net.connect(to, () => {
      socket.write('HTTP/1.1 200 Connection Established\r\n\r\n');
      onward.write(head);
      socket.pipe(onward).pipe(socket);
    });
    onward.on('error', () => socket.destroy());
    onward.on('close', () => socket.destroy());
    socket.on('close', () => onward.destroy());
  }

  close() {
    for (const socket of this.sockets) socket.destroy();
    this.server.close();
  }
}
