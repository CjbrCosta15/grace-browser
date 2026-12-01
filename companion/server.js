const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

class GraceCompanionServer {
  constructor(options) {
    this.userDataDir = options.userDataDir;
    this.staticDir = options.staticDir;
    this.onParkThought = options.onParkThought || (() => {});
    this.onTimerCommand = options.onTimerCommand || (() => {});
    this.onStateRequest = options.onStateRequest || (() => {});
    this.configPath = path.join(this.userDataDir, 'grace-companion.json');
    this.thoughtsLogPath = path.join(this.userDataDir, 'grace-companion-thoughts.log');
    this.server = null;
    this.port = 47821;
    this.sseClients = new Set();
    this.heartbeatTimer = null;
    this.state = {
      intention: '',
      timerSeconds: 25 * 60,
      timerTotalSeconds: 25 * 60,
      timerRunning: false,
      timerPaused: false,
      parkedToday: 0,
      updatedAt: Date.now()
    };
    this.config = this.loadOrCreateConfig();
  }

  generatePin() {
    return String(crypto.randomInt(100000, 999999));
  }

  generateToken() {
    return crypto.randomBytes(24).toString('hex');
  }

  loadOrCreateConfig() {
    try {
      if (fs.existsSync(this.configPath)) {
        const parsed = JSON.parse(fs.readFileSync(this.configPath, 'utf8'));
        if (parsed && parsed.token && parsed.pin) {
          return {
            token: String(parsed.token),
            pin: String(parsed.pin),
            port: Number(parsed.port) || 47821
          };
        }
      }
    } catch {}
    const cfg = {
      token: this.generateToken(),
      pin: this.generatePin(),
      port: 47821
    };
    this.saveConfig(cfg);
    return cfg;
  }

  saveConfig(cfg) {
    try {
      fs.mkdirSync(this.userDataDir, { recursive: true });
      fs.writeFileSync(this.configPath, JSON.stringify(cfg, null, 2), 'utf8');
    } catch (err) {
      console.warn('[Grace Companion] Erro ao salvar config:', err.message);
    }
  }

  rotatePin() {
    this.config.pin = this.generatePin();
    this.saveConfig(this.config);
    return this.getInfo();
  }

  getLocalAddresses() {
    const nets = os.networkInterfaces();
    const ips = [];
    for (const name of Object.keys(nets)) {
      for (const info of nets[name] || []) {
        if (info.family === 'IPv4' && !info.internal && !info.address.startsWith('169.254.')) {
          ips.push({ iface: name, ip: info.address });
        }
      }
    }
    ips.sort((a, b) => {
      const aWifi = /wi-?fi|wlan|wireless/i.test(a.iface) ? 0 : 1;
      const bWifi = /wi-?fi|wlan|wireless/i.test(b.iface) ? 0 : 1;
      return aWifi - bWifi;
    });
    return ips;
  }

  getInfo() {
    const addrs = this.getLocalAddresses();
    const primaryIp = addrs.length > 0 ? addrs[0].ip : '127.0.0.1';
    const rawPin = this.config.pin;
    const formattedPin = rawPin.slice(0, 3) + '-' + rawPin.slice(3);
    return {
      running: Boolean(this.server && this.server.listening),
      port: this.port,
      ip: primaryIp,
      url: 'http://' + primaryIp + ':' + this.port,
      addresses: addrs.map(a => ({ iface: a.iface, url: 'http://' + a.ip + ':' + this.port })),
      pin: formattedPin,
      rawPin,
      connectedDevices: this.sseClients.size
    };
  }

  updateState(patch) {
    if (!patch || typeof patch !== 'object') return;
    this.state = {
      ...this.state,
      ...patch,
      updatedAt: Date.now()
    };
    this.broadcast('state', this.state);
  }

  broadcast(eventName, data) {
    const payload = 'event: ' + eventName + '\ndata: ' + JSON.stringify(data) + '\n\n';
    for (const res of Array.from(this.sseClients)) {
      try {
        res.write(payload);
      } catch {
        this.sseClients.delete(res);
      }
    }
  }

  isAuthorized(req, urlObj) {
    const auth = req.headers['authorization'] || '';
    const bearer = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
    const queryTok = urlObj.searchParams.get('token') || '';
    const candidate = bearer || queryTok;
    if (!candidate || candidate.length !== this.config.token.length) return false;
    try {
      return crypto.timingSafeEqual(Buffer.from(candidate), Buffer.from(this.config.token));
    } catch {
      return false;
    }
  }

  readJsonBody(req) {
    return new Promise((resolve) => {
      let raw = '';
      let aborted = false;
      req.on('data', (chunk) => {
        raw += chunk;
        if (raw.length > 16384) {
          aborted = true;
          req.destroy();
          resolve(null);
        }
      });
      req.on('end', () => {
        if (aborted) return;
        try { resolve(raw ? JSON.parse(raw) : {}); } catch { resolve(null); }
      });
      req.on('error', () => resolve(null));
    });
  }

  sendJson(res, status, obj) {
    const body = JSON.stringify(obj);
    res.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    });
    res.end(body);
  }

  handleRequest(req, res) {
    let urlObj;
    try {
      urlObj = new URL(req.url, 'http://localhost');
    } catch {
      return this.sendJson(res, 400, { ok: false });
    }
    const pathname = urlObj.pathname;

    if (req.method === 'GET' && (pathname === '/' || pathname === '/index.html')) {
      try {
        const html = fs.readFileSync(path.join(this.staticDir, 'mobile.html'), 'utf8');
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
        return res.end(html);
      } catch {
        return this.sendJson(res, 500, { ok: false, error: 'mobile_ui_missing' });
      }
    }

    if (req.method === 'GET' && pathname === '/manifest.json') {
      const manifest = {
        name: 'Grace Companion - Escudo de Foco',
        short_name: 'Grace Foco',
        start_url: '/',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#19141d',
        theme_color: '#19141d',
        icons: [
          { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' }
        ]
      };
      res.writeHead(200, { 'Content-Type': 'application/manifest+json; charset=utf-8' });
      return res.end(JSON.stringify(manifest));
    }

    if (req.method === 'GET' && pathname === '/icon.svg') {
      const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 192 192"><rect width="192" height="192" rx="44" fill="#19141d"/><circle cx="96" cy="96" r="54" fill="none" stroke="#d9b85b" stroke-width="10" opacity="0.9"/><circle cx="96" cy="96" r="18" fill="#d9b85b"/></svg>';
      res.writeHead(200, { 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'public, max-age=86400' });
      return res.end(svg);
    }

    if (req.method === 'GET' && pathname === '/api/ping') {
      return this.sendJson(res, 200, { ok: true, app: 'grace-companion', version: '1.0.0' });
    }

    if (req.method === 'POST' && pathname === '/api/pair') {
      return this.readJsonBody(req).then((body) => {
        const pinInput = String((body && body.pin) || '').replace(/\D/g, '');
        if (!pinInput || pinInput !== this.config.pin) {
          return this.sendJson(res, 401, { ok: false, error: 'pin_invalido' });
        }
        return this.sendJson(res, 200, { ok: true, token: this.config.token, state: this.state });
      });
    }

    if (!this.isAuthorized(req, urlObj)) {
      return this.sendJson(res, 401, { ok: false, error: 'unauthorized' });
    }

    if (req.method === 'GET' && pathname === '/api/state') {
      try { this.onStateRequest(); } catch {}
      return this.sendJson(res, 200, { ok: true, state: this.state });
    }

    if (req.method === 'GET' && pathname === '/api/events') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        'Connection': 'keep-alive',
        'X-Accel-Buffering': 'no'
      });
      res.write('retry: 3000\n');
      res.write('event: state\ndata: ' + JSON.stringify(this.state) + '\n\n');
      this.sseClients.add(res);
      try { this.onStateRequest(); } catch {}
      req.on('close', () => {
        this.sseClients.delete(res);
      });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/park') {
      return this.readJsonBody(req).then((body) => {
        const text = String((body && body.text) || '').trim().slice(0, 2000);
        if (!text) return this.sendJson(res, 400, { ok: false, error: 'empty_text' });
        const now = new Date();
        const hh = String(now.getHours()).padStart(2, '0');
        const mm = String(now.getMinutes()).padStart(2, '0');
        const entry = '\n\n[Celular ' + hh + ':' + mm + '] ' + text;
        try {
          fs.appendFileSync(this.thoughtsLogPath, '[' + now.toISOString() + '] ' + text + '\n', 'utf8');
        } catch {}
        try {
          this.onParkThought(entry, text);
        } catch {}
        this.state.parkedToday = (this.state.parkedToday || 0) + 1;
        this.broadcast('parked', { count: this.state.parkedToday, at: hh + ':' + mm });
        return this.sendJson(res, 200, { ok: true, at: hh + ':' + mm, count: this.state.parkedToday });
      });
    }

    if (req.method === 'POST' && pathname === '/api/timer') {
      return this.readJsonBody(req).then((body) => {
        const action = String((body && body.action) || 'toggle');
        if (!['toggle', 'reset'].includes(action)) {
          return this.sendJson(res, 400, { ok: false, error: 'invalid_action' });
        }
        try { this.onTimerCommand(action); } catch {}
        return this.sendJson(res, 200, { ok: true, action });
      });
    }

    return this.sendJson(res, 404, { ok: false, error: 'not_found' });
  }

  start(startPort) {
    const basePort = startPort || this.config.port || 47821;
    return new Promise((resolve) => {
      const tryListen = (portAttempt, remaining) => {
        const srv = http.createServer((req, res) => this.handleRequest(req, res));
        srv.once('error', (err) => {
          if (err && err.code === 'EADDRINUSE' && remaining > 0) {
            tryListen(portAttempt + 1, remaining - 1);
          } else {
            console.warn('[Grace Companion] Nao foi possivel iniciar servidor:', err.message);
            resolve(null);
          }
        });
        srv.once('listening', () => {
          this.server = srv;
          this.port = portAttempt;
          if (this.config.port !== portAttempt) {
            this.config.port = portAttempt;
            this.saveConfig(this.config);
          }
          if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
          this.heartbeatTimer = setInterval(() => {
            for (const res of Array.from(this.sseClients)) {
              try { res.write(': ping\n\n'); } catch { this.sseClients.delete(res); }
            }
          }, 20000);
          console.log('[Grace Companion] Ativo em ' + this.getInfo().url);
          resolve(this.getInfo());
        });
        srv.listen(portAttempt, '0.0.0.0');
      };
      tryListen(basePort, 8);
    });
  }

  stop() {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    for (const res of Array.from(this.sseClients)) {
      try { res.end(); } catch {}
    }
    this.sseClients.clear();
    if (this.server) {
      try { this.server.close(); } catch {}
      this.server = null;
    }
  }
}

module.exports = { GraceCompanionServer };
