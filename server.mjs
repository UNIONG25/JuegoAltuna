#!/usr/bin/env node
/**
 * LASER TAG AR — Servidor de sala local (LAN) todo-en-uno
 * ---------------------------------------------------------
 * - Sirve index.html, config.js y vendor/ (MediaPipe Pose incluido).
 * - Relay WebSocket en /ws para salas de hasta 6 jugadores.
 * - HTTP  en el puerto 8080 (para este PC: http://localhost:8080).
 * - HTTPS en el puerto 8443 con certificado local autofirmado (para móviles
 *   en la misma red: https://IP-DEL-PC:8443). Acepta el aviso del navegador.
 *
 * No requiere dependencias externas: solo Node.js 18+.
 * Uso:  node server.mjs [--http-only] [--http-port 8080] [--https-port 8443]
 */
import http from 'node:http';
import https from 'node:https';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import net from 'node:net';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ---------------------------------------------------------------- argumentos
const args = process.argv.slice(2);
const hasFlag = (name) => args.includes(name);
const getArg = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const HTTP_ONLY = hasFlag('--http-only') || process.env.NO_HTTPS === '1';
const HTTP_PORT = Number(getArg('--http-port', process.env.HTTP_PORT || process.env.PORT || 8080));
const HTTPS_PORT = Number(getArg('--https-port', process.env.HTTPS_PORT || 8443));

const MAX_PLAYERS_PER_ROOM = 6;
const MAX_WS_MESSAGE = 32 * 1024; // 32 KB
const ROOM_RE = /[^A-Z0-9_-]/g;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.data': 'application/octet-stream',
  '.tflite': 'application/octet-stream',
  '.binarypb': 'application/octet-stream',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
};

// ---------------------------------------------------------------- utilidades
function normalizeRoom(value) {
  return String(value || '').trim().toUpperCase().replace(ROOM_RE, '').slice(0, 24) || 'SALA-1';
}

function getLocalIPv4() {
  const out = [];
  try {
    const ifaces = os.networkInterfaces();
    for (const list of Object.values(ifaces)) {
      for (const info of list || []) {
        if (info && info.family === 'IPv4' && !info.internal) out.push(info.address);
      }
    }
  } catch { /* ignore */ }
  return [...new Set(out)];
}

function log(...a) {
  const t = new Date().toLocaleTimeString('es-ES', { hour12: false });
  console.log(`[${t}]`, ...a);
}

// ------------------------------------------------------- certificado autofirmado
function derLen(len) {
  if (len < 0x80) return Buffer.from([len]);
  const bytes = [];
  let n = len;
  while (n > 0) { bytes.unshift(n & 0xff); n = Math.floor(n / 256); }
  return Buffer.from([0x80 | bytes.length, ...bytes]);
}
function der(tag, ...parts) {
  const content = Buffer.concat(parts.map((p) => (Buffer.isBuffer(p) ? p : Buffer.from(p))));
  return Buffer.concat([Buffer.from([tag]), derLen(content.length), content]);
}
const derSeq = (...p) => der(0x30, ...p);
const derSet = (...p) => der(0x31, ...p);
function derInt(value) {
  let b = typeof value === 'number' ? Buffer.from([value]) : Buffer.from(value);
  if (b.length === 0) b = Buffer.from([0]);
  if (b[0] & 0x80) b = Buffer.concat([Buffer.from([0]), b]);
  return der(0x02, b);
}
function derOid(oid) {
  const parts = oid.split('.').map(Number);
  const out = [40 * parts[0] + parts[1]];
  for (let i = 2; i < parts.length; i++) {
    let v = parts[i];
    const stack = [v & 0x7f];
    v = Math.floor(v / 128);
    while (v > 0) { stack.unshift((v & 0x7f) | 0x80); v = Math.floor(v / 128); }
    out.push(...stack);
  }
  return der(0x06, Buffer.from(out));
}
const derNull = () => der(0x05);
const derUtf8 = (s) => der(0x0c, Buffer.from(String(s), 'utf8'));
const derOctet = (b) => der(0x04, b);
function derTime(date) {
  const p = (n) => String(n).padStart(2, '0');
  const s = p(date.getUTCFullYear() % 100) + p(date.getUTCMonth() + 1) + p(date.getUTCDate()) +
    p(date.getUTCHours()) + p(date.getUTCMinutes()) + p(date.getUTCSeconds()) + 'Z';
  return der(0x17, Buffer.from(s, 'ascii'));
}
function ipToBuffer(ip) {
  if (net.isIPv4(ip)) return Buffer.from(ip.split('.').map(Number));
  if (net.isIPv6(ip)) {
    const expanded = expandIPv6(ip);
    if (!expanded) return null;
    const buf = Buffer.alloc(16);
    expanded.forEach((g, i) => buf.writeUInt16BE(g, i * 2));
    return buf;
  }
  return null;
}
function expandIPv6(ip) {
  let addr = ip.split('%')[0];
  // IPv4-mapped tail (::ffff:192.168.1.10)
  const v4 = addr.match(/^(.*:)(\d+\.\d+\.\d+\.\d+)$/);
  if (v4) {
    const oct = v4[2].split('.').map(Number);
    addr = v4[1] + ((oct[0] << 8) | oct[1]).toString(16) + ':' + ((oct[2] << 8) | oct[3]).toString(16);
  }
  const halves = addr.split('::');
  if (halves.length > 2) return null;
  const left = halves[0] ? halves[0].split(':') : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const missing = 8 - left.length - right.length;
  if (halves.length === 1 && left.length !== 8) return null;
  if (missing < 0) return null;
  const groups = [...left, ...Array(Math.max(0, missing)).fill('0'), ...right].map((g) => parseInt(g || '0', 16));
  if (groups.length !== 8 || groups.some((g) => Number.isNaN(g) || g < 0 || g > 0xffff)) return null;
  return groups;
}
function toPem(label, derBuf) {
  const b64 = derBuf.toString('base64').match(/.{1,64}/g).join('\n');
  return `-----BEGIN ${label}-----\n${b64}\n-----END ${label}-----\n`;
}

function generateSelfSignedCert(ips) {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const spki = publicKey.export({ type: 'spki', format: 'der' });
  const serial = crypto.randomBytes(16);
  serial[0] = (serial[0] & 0x7f) | 0x01;
  const sigAlg = derSeq(derOid('1.2.840.113549.1.1.11'), derNull());
  const name = derSeq(
    derSet(derSeq(derOid('2.5.4.10'), derUtf8('Laser Tag LAN'))),
    derSet(derSeq(derOid('2.5.4.3'), derUtf8('Laser Tag LAN Server'))),
  );
  const now = Date.now();
  const validity = derSeq(
    derTime(new Date(now - 24 * 3600 * 1000)),
    derTime(new Date(now + 820 * 24 * 3600 * 1000)),
  );
  const version = der(0xa0, derInt(2));
  const sanItems = [der(0x82, Buffer.from('localhost', 'ascii'))];
  const seen = new Set();
  for (const ip of ['127.0.0.1', ...ips]) {
    if (seen.has(ip)) continue;
    seen.add(ip);
    const buf = ipToBuffer(ip);
    if (!buf) continue;
    // [7] IMPLICIT iPAddress  => tag 0x87 ; [2] IMPLICIT dNSName => tag 0x82
    sanItems.push(der(buf.length === 4 ? 0x87 : 0x82, buf));
  }
  const san = derSeq(...sanItems);
  const extSan = derSeq(derOid('2.5.29.17'), derOctet(san));
  const extensions = der(0xa3, derSeq(extSan));
  const tbs = derSeq(version, derInt(serial), sigAlg, name, validity, name, spki, extensions);
  const signature = crypto.sign('sha256', tbs, privateKey);
  const certDer = derSeq(tbs, sigAlg, der(0x03, Buffer.concat([Buffer.from([0]), signature])));
  return {
    key: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
    cert: toPem('CERTIFICATE', certDer),
  };
}

async function loadOrCreateCert(ips) {
  const dir = path.join(__dirname, '.cert');
  const certPath = path.join(dir, 'cert.pem');
  const keyPath = path.join(dir, 'key.pem');
  try {
    const [cert, key] = await Promise.all([fsp.readFile(certPath, 'utf8'), fsp.readFile(keyPath, 'utf8')]);
    const x509 = new crypto.X509Certificate(cert);
    const now = Date.now();
    const valid = new Date(x509.validFrom).getTime() <= now && new Date(x509.validTo).getTime() > now + 24 * 3600 * 1000;
    const san = x509.subjectAltName || '';
    const hasIps = ips.every((ip) => san.includes(`IP Address:${ip}`));
    if (valid && hasIps) return { cert, key, created: false };
  } catch { /* generar nuevo */ }

  log('Generando certificado HTTPS local autofirmado…');
  const generated = generateSelfSignedCert(ips);
  try {
    await fsp.mkdir(dir, { recursive: true });
    await Promise.all([
      fsp.writeFile(certPath, generated.cert, { mode: 0o600 }),
      fsp.writeFile(keyPath, generated.key, { mode: 0o600 }),
    ]);
  } catch (err) {
    log('Aviso: no se pudo guardar el certificado en disco (' + err.message + '). Se usará solo en memoria.');
  }
  return { ...generated, created: true };
}

// ------------------------------------------------------------- HTTP estático
async function handleHttp(req, res) {
  let url;
  try { url = new URL(req.url, 'http://localhost'); } catch { res.writeHead(400); res.end('Bad request'); return; }

  if (url.pathname === '/health') {
    const body = JSON.stringify({
      ok: true,
      relay: true,
      name: 'laser-tag-lan',
      rooms: rooms.size,
      players: countRoomPlayers(),
      maxPlayersPerRoom: MAX_PLAYERS_PER_ROOM,
      time: Date.now(),
    });
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': '*',
      'Content-Length': Buffer.byteLength(body),
    });
    res.end(req.method === 'HEAD' ? undefined : body);
    return;
  }

  if (url.pathname === '/ws') {
    res.writeHead(426, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Se requiere WebSocket');
    return;
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8', Allow: 'GET, HEAD' });
    res.end('Método no permitido');
    return;
  }

  let rel;
  try { rel = decodeURIComponent(url.pathname); } catch { res.writeHead(400); res.end('Bad request'); return; }
  if (rel === '/') rel = '/index.html';
  const filePath = path.normalize(path.join(__dirname, rel));
  if (filePath !== __dirname && !filePath.startsWith(__dirname + path.sep)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Prohibido');
    return;
  }
  const base = path.basename(filePath);
  // No exponer archivos internos / sensibles
  if (base.startsWith('.') || /^server\.(mjs|js)$/i.test(base) || /\.(bat|cmd|ps1)$/i.test(base)) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('No encontrado');
    return;
  }

  let stat;
  try { stat = await fsp.stat(filePath); } catch { stat = null; }
  if (!stat || !stat.isFile()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('No encontrado');
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  const type = MIME[ext] || 'application/octet-stream';
  const isVendor = rel.startsWith('/vendor/');
  const headers = {
    'Content-Type': type,
    'Content-Length': stat.size,
    'Cache-Control': isVendor ? 'public, max-age=86400' : 'no-cache',
    'X-Content-Type-Options': 'nosniff',
  };
  res.writeHead(200, headers);
  if (req.method === 'HEAD') { res.end(); return; }
  const stream = fs.createReadStream(filePath);
  stream.on('error', () => { try { res.destroy(); } catch { /* ignore */ } });
  stream.pipe(res);
}

// --------------------------------------------------------- WebSocket (RFC6455)
const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
/** @type {Map<string, Set<any>>} */
const rooms = new Map();
/** @type {Set<any>} */
const clients = new Set();

function countRoomPlayers() {
  let n = 0;
  for (const set of rooms.values()) n += set.size;
  return n;
}

function encodeFrame(data, opcode = 0x1) {
  const payload = Buffer.isBuffer(data) ? data : Buffer.from(String(data), 'utf8');
  const len = payload.length;
  let header;
  if (len < 126) {
    header = Buffer.from([0x80 | opcode, len]);
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | opcode; header[1] = 126; header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | opcode; header[1] = 127; header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payload]);
}

function safeWrite(client, buf) {
  if (!client.alive) return;
  try { client.socket.write(buf); } catch { /* el evento close limpiará */ }
}

function sendJson(client, obj) {
  safeWrite(client, encodeFrame(JSON.stringify(obj)));
}

function broadcastToRoom(room, obj, except = null) {
  const set = rooms.get(room);
  if (!set || set.size === 0) return;
  const frame = encodeFrame(JSON.stringify(obj));
  for (const other of set) {
    if (other !== except && other.alive) safeWrite(other, frame);
  }
}

function leaveRoom(client, notify = true) {
  const room = client.room;
  const id = client.id;
  if (!room) return;
  client.room = null;
  const set = rooms.get(room);
  if (!set) return;
  set.delete(client);
  if (notify && id) {
    broadcastToRoom(room, { t: 'msg', data: { type: 'PEER_LEFT', from: id } });
  }
  if (set.size === 0) rooms.delete(room);
}

function closeClient(client, code = 1000, reason = '') {
  if (!client.alive) return;
  client.alive = false;
  leaveRoom(client, true);
  try {
    const rb = Buffer.from(reason, 'utf8');
    const payload = Buffer.alloc(2 + rb.length);
    payload.writeUInt16BE(code, 0);
    rb.copy(payload, 2);
    client.socket.end(encodeFrame(payload, 0x8));
  } catch { /* ignore */ }
  setTimeout(() => { try { client.socket.destroy(); } catch { /* ignore */ } }, 1000).unref();
}

function takeToken(client) {
  const now = Date.now();
  const elapsed = (now - client.lastRefill) / 1000;
  if (elapsed > 0) {
    client.tokens = Math.min(100, client.tokens + elapsed * 45);
    client.lastRefill = now;
  }
  if (client.tokens < 1) return false;
  client.tokens -= 1;
  return true;
}

function relayMessage(client, data) {
  if (!client.room || !client.id) return;
  if (!data || typeof data !== 'object' || Array.isArray(data)) return;
  if (!takeToken(client)) return; // límite anti-spam: se descarta en silencio
  const set = rooms.get(client.room);
  if (!set) return;
  // El servidor impone el remitente real (no se puede suplantar a otro jugador).
  const msg = { ...data, from: client.id };
  broadcastToRoom(client.room, { t: 'msg', data: msg }, client);
}

function handleJoin(client, msg) {
  const room = normalizeRoom(msg.room);
  const id = String(msg.id || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64) || crypto.randomUUID();
  if (client.room === room && client.id === id) {
    sendJson(client, { t: 'joined', room, count: (rooms.get(room) || new Set()).size });
    return;
  }
  if (client.room) leaveRoom(client, true);

  let set = rooms.get(room);
  if (!set) { set = new Set(); rooms.set(room, set); }

  // Si ya existe una conexión con el mismo id en la sala, se reemplaza.
  for (const other of [...set]) {
    if (other.id === id) {
      set.delete(other);
      other.room = null;
      try { other.socket.destroy(); } catch { /* ignore */ }
    }
  }

  if (set.size >= MAX_PLAYERS_PER_ROOM) {
    if (set.size === 0) rooms.delete(room);
    sendJson(client, { t: 'error', code: 'ROOM_FULL', message: 'La sala está llena (máximo 6 jugadores).' });
    return;
  }

  client.room = room;
  client.id = id;
  set.add(client);
  sendJson(client, { t: 'joined', room, count: set.size });
  broadcastToRoom(room, { t: 'msg', data: { type: 'PEER_JOINED', from: id } }, client);
  log(`${id.slice(0, 8)} entró en "${room}" (${set.size}/${MAX_PLAYERS_PER_ROOM})`);
}

function deliver(client, text) {
  if (!client.alive || typeof text !== 'string') return;
  let msg;
  try { msg = JSON.parse(text); } catch { return; }
  if (!msg || typeof msg !== 'object' || typeof msg.t !== 'string') return;
  if (msg.t === 'join') handleJoin(client, msg);
  else if (msg.t === 'msg') relayMessage(client, msg.data);
}

function handleFrame(client, fin, opcode, payload) {
  if (!client.alive) return;
  if (opcode >= 0x8) {
    if (!fin || payload.length > 125) { closeClient(client, 1002, 'Frame de control inválido'); return; }
    if (opcode === 0x8) {
      closeClient(client, 1000, '');
    } else if (opcode === 0x9) {
      safeWrite(client, encodeFrame(payload, 0xA));
    }
    // 0xA (pong) se ignora
    return;
  }
  if (opcode === 0x0) {
    if (!client.fragOpcode) { closeClient(client, 1002, 'Fragmento inesperado'); return; }
    client.fragLength += payload.length;
    if (client.fragLength > MAX_WS_MESSAGE) { closeClient(client, 1009, 'Mensaje demasiado grande'); return; }
    client.fragChunks.push(payload);
    if (fin) {
      const full = Buffer.concat(client.fragChunks);
      const op = client.fragOpcode;
      client.fragOpcode = null; client.fragChunks = []; client.fragLength = 0;
      if (op === 0x1) deliver(client, full.toString('utf8'));
    }
    return;
  }
  if (opcode === 0x1 || opcode === 0x2) {
    if (client.fragOpcode) { closeClient(client, 1002, 'Secuencia inválida'); return; }
    if (!fin) {
      client.fragOpcode = opcode; client.fragChunks = [payload]; client.fragLength = payload.length;
      return;
    }
    if (opcode === 0x1) deliver(client, payload.toString('utf8'));
    else closeClient(client, 1003, 'Solo se admite texto');
    return;
  }
  closeClient(client, 1002, 'Opcode inválido');
}

function onSocketData(client, chunk) {
  if (!client.alive) return;
  client.buffer = client.buffer.length ? Buffer.concat([client.buffer, chunk]) : chunk;
  try {
    for (;;) {
      const buf = client.buffer;
      if (buf.length < 2) return;
      const b0 = buf[0];
      const b1 = buf[1];
      const fin = (b0 & 0x80) !== 0;
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let len = b1 & 0x7f;
      let offset = 2;
      if (len === 126) {
        if (buf.length < 4) return;
        len = buf.readUInt16BE(2); offset = 4;
      } else if (len === 127) {
        if (buf.length < 10) return;
        const big = buf.readBigUInt64BE(2);
        if (big > BigInt(MAX_WS_MESSAGE)) { closeClient(client, 1009, 'Mensaje demasiado grande'); return; }
        len = Number(big); offset = 10;
      }
      if (opcode >= 0x8 && (!fin || len > 125)) { closeClient(client, 1002, 'Frame de control inválido'); return; }
      if (!masked) { closeClient(client, 1002, 'Los frames del cliente deben ir enmascarados'); return; }
      if (len > MAX_WS_MESSAGE) { closeClient(client, 1009, 'Mensaje demasiado grande'); return; }
      if (buf.length < offset + 4 + len) return;
      const mask = buf.subarray(offset, offset + 4);
      offset += 4;
      const payload = Buffer.allocUnsafe(len);
      for (let i = 0; i < len; i++) payload[i] = buf[offset + i] ^ mask[i & 3];
      client.buffer = buf.subarray(offset + len);
      handleFrame(client, fin, opcode, payload);
      if (!client.alive) { client.buffer = Buffer.alloc(0); return; }
    }
  } catch (err) {
    closeClient(client, 1002, 'Protocolo inválido');
  }
}

function attachClient(socket, ip, head) {
  const client = {
    socket, ip, buffer: Buffer.alloc(0), room: null, id: null, alive: true,
    fragOpcode: null, fragChunks: [], fragLength: 0,
    tokens: 100, lastRefill: Date.now(),
  };
  clients.add(client);
  socket.on('data', (chunk) => onSocketData(client, chunk));
  socket.on('close', () => detachClient(client));
  socket.on('error', () => { try { socket.destroy(); } catch { /* ignore */ } });
  socket.on('end', () => { /* el cliente cerró su lado */ });
  if (head && head.length) onSocketData(client, head);
}

function detachClient(client) {
  client.alive = false;
  leaveRoom(client, true);
  clients.delete(client);
}

function handleUpgrade(req, socket, head) {
  socket.on('error', () => { try { socket.destroy(); } catch { /* ignore */ } });
  let pathname = '';
  try { pathname = new URL(req.url, 'http://localhost').pathname; } catch { pathname = ''; }
  const key = req.headers['sec-websocket-key'];
  const upgrade = String(req.headers.upgrade || '').toLowerCase();
  const version = String(req.headers['sec-websocket-version'] || '');
  if (pathname !== '/ws' || upgrade !== 'websocket' || typeof key !== 'string' || !key.length) {
    socket.write('HTTP/1.1 400 Bad Request\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
    socket.destroy();
    return;
  }
  if (version !== '13') {
    socket.write('HTTP/1.1 426 Upgrade Required\r\nSec-WebSocket-Version: 13\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
    socket.destroy();
    return;
  }
  const accept = crypto.createHash('sha1').update(key + WS_GUID).digest('base64');
  socket.write(
    'HTTP/1.1 101 Switching Protocols\r\n' +
    'Upgrade: websocket\r\n' +
    'Connection: Upgrade\r\n' +
    `Sec-WebSocket-Accept: ${accept}\r\n\r\n`,
  );
  socket.setNoDelay(true);
  attachClient(socket, req.socket.remoteAddress || '', head);
}

// PING de protocolo para detectar conexiones muertas (los navegadores responden PONG solos)
const protocolPing = setInterval(() => {
  for (const c of clients) {
    if (c.alive) safeWrite(c, encodeFrame(Buffer.alloc(0), 0x9));
  }
}, 25000);
protocolPing.unref();

// ------------------------------------------------------------------ arranque
function listenOn(server, port) {
  return new Promise((resolve, reject) => {
    const onError = (err) => { server.off('listening', onListening); reject(err); };
    const onListening = () => { server.off('error', onError); resolve(server.address().port); };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(port);
  });
}
async function listenWithFallback(server, startPort) {
  for (let p = startPort; p < startPort + 20; p++) {
    try { return await listenOn(server, p); }
    catch (err) {
      if (err.code === 'EADDRINUSE' || err.code === 'EACCES') continue;
      throw err;
    }
  }
  throw new Error(`No hay puertos libres desde ${startPort}`);
}

async function main() {
  const ips = getLocalIPv4();

  const httpServer = http.createServer((req, res) => {
    handleHttp(req, res).catch(() => { try { res.writeHead(500); res.end('Error interno'); } catch { /* ignore */ } });
  });
  httpServer.on('upgrade', (req, socket, head) => handleUpgrade(req, socket, head));
  httpServer.on('clientError', (err, socket) => { try { socket.destroy(); } catch { /* ignore */ } });

  let httpsServer = null;
  let httpsPortActual = null;
  if (!HTTP_ONLY) {
    try {
      const { cert, key } = await loadOrCreateCert(ips);
      httpsServer = https.createServer({ cert, key }, (req, res) => {
        handleHttp(req, res).catch(() => { try { res.writeHead(500); res.end('Error interno'); } catch { /* ignore */ } });
      });
      httpsServer.on('upgrade', (req, socket, head) => handleUpgrade(req, socket, head));
      httpsServer.on('clientError', () => { /* ignorar errores TLS/HTTP */ });
    } catch (err) {
      log('Aviso: HTTPS no disponible (' + err.message + '). Se usará solo HTTP.');
      httpsServer = null;
    }
  }

  const httpPortActual = await listenWithFallback(httpServer, HTTP_PORT);
  if (httpsServer) {
    try { httpsPortActual = await listenWithFallback(httpsServer, HTTPS_PORT); }
    catch (err) { log('Aviso: no se pudo abrir HTTPS (' + err.message + ').'); httpsServer = null; }
  }

  console.log('');
  console.log('  ╔══════════════════════════════════════════════════════════╗');
  console.log('  ║        LASER TAG AR · SERVIDOR LAN (hasta 6 jugadores)   ║');
  console.log('  ╚══════════════════════════════════════════════════════════╝');
  console.log('');
  console.log('  En este PC (cámara permitida en localhost):');
  console.log(`    →  http://localhost:${httpPortActual}`);
  if (httpsPortActual) {
    console.log('');
    console.log('  Móviles / otros equipos de la misma red (Wi-Fi):');
    for (const ip of ips.length ? ips : ['IP-DE-TU-PC']) {
      console.log(`    →  https://${ip}:${httpsPortActual}`);
    }
    console.log('    Acepta el aviso de certificado ("Avanzado → Continuar") una sola vez.');
  } else {
    console.log('');
    console.log('  (HTTPS desactivado: los móviles no podrán usar la cámara salvo con HTTPS)');
  }
  if (ips.length > 1) {
    console.log('');
    console.log('  Varias redes detectadas; usa la IP de tu Wi-Fi habitual.');
  }
  console.log('');
  console.log(`  Salas: máximo ${MAX_PLAYERS_PER_ROOM} jugadores · Relay WebSocket: /ws · Estado: /health`);
  console.log('  Deja esta ventana abierta mientras juegas. Ctrl+C para detener.');
  console.log('');

  const shutdown = () => {
    console.log('\nCerrando servidor…');
    clearInterval(protocolPing);
    for (const c of clients) { try { c.socket.destroy(); } catch { /* ignore */ } }
    try { httpServer.close(); } catch { /* ignore */ }
    if (httpsServer) { try { httpsServer.close(); } catch { /* ignore */ } }
    setTimeout(() => process.exit(0), 150).unref();
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('Error fatal al iniciar el servidor:', err);
  process.exit(1);
});
