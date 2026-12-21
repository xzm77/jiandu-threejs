'use strict';
const { createHash } = require('node:crypto');
const { isUtf8 } = require('node:buffer');

// 仅接收浏览器的短文本指令；不协商压缩、扩展或二进制消息。
const MAX_COMMAND = 1024;
const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

function frame(op, bytes) {
  const n = bytes.length, start = n < 126 ? 2 : n < 65536 ? 4 : 10;
  const out = Buffer.alloc(start + n);
  out[0] = 0x80 | op;
  out[1] = start === 2 ? n : start === 4 ? 126 : 127;
  if (start === 4) out.writeUInt16BE(n, 2);
  if (start === 10) out.writeUInt32BE(n, 6);
  bytes.copy(out, start);
  return out;
}

function upgrade(req, socket, head, onMessage, onClose) {
  const key = req.headers['sec-websocket-key'];
  if (req.headers.upgrade?.toLowerCase() !== 'websocket' || req.headers['sec-websocket-version'] !== '13' ||
      !/^[a-zA-Z0-9+/]{22}==$/.test(key)) {
    socket.destroy();
    return;
  }
  const accept = createHash('sha1').update(key + GUID).digest('base64');
  socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n' +
    `Sec-WebSocket-Accept: ${accept}\r\n\r\n`);
  socket.setNoDelay(true);
  let pending = Buffer.alloc(0), fragment, closing = false;
  let windowStart = Date.now(), lastRead = windowStart, received = 0;
  function close(code = 1000) {
    if (closing) return;
    closing = true;
    const status = Buffer.alloc(2);
    status.writeUInt16BE(code);
    socket.end(frame(8, status));
    socket.setTimeout(1200, () => socket.destroy());
  }
  function read(chunk) {
    if (closing) return;
    pending = pending.length ? Buffer.concat([pending, chunk]) : chunk;
    while (pending.length >= 2 && !closing) {
      const a = pending[0], b = pending[1], op = a & 15, fin = a & 128;
      let n = b & 127, offset = 2;
      if ((a & 112) || !(b & 128) || (op >= 8 && (!fin || n > 125))) return close(1002);
      if (n === 127) return close(1009);
      if (n === 126) {
        if (pending.length < 4) return;
        n = pending.readUInt16BE(2);
        offset = 4;
      }
      if (n > MAX_COMMAND) return close(1009);
      const end = offset + 4 + n;
      if (pending.length < end) return;
      const now = Date.now();
      lastRead = now;
      if (now - windowStart >= 1000) { windowStart = now; received = 0; }
      if (++received > 120) return close(1008);
      let data = pending.subarray(offset + 4, end);
      for (let i = 0; i < n; i++) data[i] ^= pending[offset + (i & 3)];
      pending = pending.subarray(end);
      if (op === 8) return close();
      if (op === 9) { socket.write(frame(10, data)); continue; }
      if (op === 10) continue;
      if (op !== (fragment ? 0 : 1)) return close(1002);
      if (fragment) data = Buffer.concat([fragment, data]);
      if (data.length > MAX_COMMAND) return close(1009);
      fragment = fin ? undefined : data;
      if (!fin) continue;
      if (!isUtf8(data)) return close(1007);
      let message;
      try { message = JSON.parse(data.toString()); } catch { return close(1007); }
      if (!message || typeof message.type !== 'string') return close(1008);
      onMessage(message);
    }
  }
  const heartbeat = setInterval(() => {
    if (Date.now() - lastRead > 32000) return socket.destroy();
    if (!closing) socket.write(frame(9, Buffer.alloc(0)));
  }, 10000);
  socket.on('error', () => socket.destroy());
  socket.on('close', () => { clearInterval(heartbeat); onClose(); });
  socket.on('data', read);
  if (head.length) queueMicrotask(() => read(head));
  return {
    close,
    send(packet) {
      if (closing || socket.destroyed) return;
      if (socket.writableLength > 512 * 1024) return close(1008);
      socket.write(packet);
    }
  };
}

const packet = message => frame(1, Buffer.from(JSON.stringify(message)));
module.exports = { upgrade, packet };
