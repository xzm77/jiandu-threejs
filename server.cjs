'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { randomInt } = require('node:crypto');
const { isIPv4 } = require('node:net');
const { upgrade, packet } = require('./socket.cjs');
const { Scores } = require('./scores.cjs');
const { Team } = require('./team.cjs');
require('./trial.js');

const PORT = 9033, HOST = '127.0.0.1', DT = 1 / 60;
const files = ['index.html', 'style.css', 'vendor/three/build/three.min.js', 'trial.js', 'actors.js',
  'view.js', 'lan.js', 'app.js', 'art/peaks.jpg', 'art/altar.jpg', 'art/title.jpg', 'art/ascent.mp3'];
const mime = { html: 'text/html; charset=utf-8', css: 'text/css', js: 'text/javascript', jpg: 'image/jpeg', mp3: 'audio/mpeg' };
const privateV4 = ip => isIPv4(ip) && /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(ip);

function createHost({ lan = false, dbFile = ':memory:', automatic = true, random = Math.random } = {}) {
  const addresses = lan ? Object.values(os.networkInterfaces()).flat().map(n => n.address).filter(privateV4) : [];
  const assets = new Map(files.map(file => ['/' + file, {
    type: mime[path.extname(file).slice(1)], data: fs.readFileSync(path.join(__dirname, file))
  }]));
  const scores = new Scores(dbFile);
  const rooms = new Map(), clients = new Set();
  let sequence = 0, ticks = 0;

  function allowed(req) {
    const { localAddress, localPort, remoteAddress } = req.socket;
    const host = req.headers.host;
    const local = localAddress === HOST && remoteAddress === HOST;
    return req.method === 'GET' && (local || (lan && privateV4(localAddress) && privateV4(remoteAddress))) &&
      (host === `${localAddress}:${localPort}` || (local && host === `localhost:${localPort}`)) &&
      (!req.headers.origin || req.headers.origin === `http://${host}`);
  }

  const server = http.createServer((req, res) => {
    if (!allowed(req)) return res.writeHead(403).end();
    const [route, query] = req.url.split('?', 2);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'self'; connect-src 'self' ws:; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'");
    const reply = (type, data) => res.writeHead(200, { 'Content-Type': type, 'Content-Length': Buffer.byteLength(data) }).end(data);
    if (route === '/api/status') return reply('text/plain', 'JianDuYunGuan-LAN-1');
    if (route === '/api/board') {
      try { return reply('application/json', JSON.stringify(scores.list(new URLSearchParams(query)))); }
      catch { return res.writeHead(503).end(); }
    }
    const asset = assets.get(route === '/' ? '/index.html' : route);
    if (asset) return reply(asset.type, asset.data);
    res.writeHead(404).end();
  });

  function lobby(room) {
    const members = room.peers.map(({ id, name, kind, ready }, i) => ({ id, name, kind, ready: !i || ready }));
    for (const peer of room.peers) {
      peer.socket.send(packet({ type: 'room', code: room.code, open: room.open, me: peer.id, urls: peer.urls, members }));
    }
  }

  function leave(peer) {
    const room = peer.room;
    if (!room) return;
    room.peers.splice(room.peers.indexOf(peer), 1);
    peer.room = null;
    if (!room.peers.length) rooms.delete(room.code);
    else if (room.team) room.team.depart(peer.id);
    else lobby(room);
  }

  function enter(peer, cmd) {
    const name = typeof cmd.name === 'string' ? cmd.name.trim() : '';
    if (!/^[\p{L}\p{N}_·-]{1,8}$/u.test(name)) return '道号限 1–8 个字，可用中英文、数字、点号或短横线。';
    if (typeof cmd.kind !== 'string' || !Object.hasOwn(YunTrial.arts, cmd.kind)) return '请选择修行流派。';
    const open = cmd.type === 'match';
    let room;
    if (cmd.type === 'join') {
      room = rooms.get(cmd.code);
      if (!room) return '未找到此房间，请核对房间号和主机地址。';
      if (room.team) return '试炼已开始，请等队友返回房间。';
      if (room.peers.length === 4) return '四个席位都已有人。';
      if (room.peers.some(p => p.name === name)) return '房间中已有同名道友，请换个道号。';
    } else if (open) {
      room = [...rooms.values()].find(r => r.open && !r.team && r.peers.length < 4 && !r.peers.some(p => p.name === name));
    }
    if (!room) {
      let code;
      do { code = String(randomInt(100000, 1000000)); } while (rooms.has(code));
      room = { code, open, peers: [], team: null };
      rooms.set(code, room);
    }
    Object.assign(peer, { room, name, kind: cmd.kind, ready: false });
    room.peers.push(peer);
    lobby(room);
  }

  function publish(room) {
    const snap = room.team.snapshot();
    const ended = snap.state === 'won' || snap.state === 'lost';
    if (ended) {
      try { snap.scoreId = scores.record(snap); }
      catch (err) { console.error('本局战绩未能保存：', err.message); }
    }
    const data = packet({ type: 'frame', countdown: Math.ceil(room.countdown / 60), ...snap });
    for (const peer of room.peers) peer.socket.send(data);
    if (ended) {
      room.team = null;
      for (const peer of room.peers) peer.ready = false;
      lobby(room);
    }
  }

  const axis = (v, max) => Number.isFinite(v) ? Math.max(-max, Math.min(max, v)) : 0;
  function dispatch(peer, cmd) {
    const room = peer.room;
    if (!room) {
      if (['create', 'join', 'match'].includes(cmd.type)) return enter(peer, cmd);
      return;
    }
    if (cmd.type === 'leave') return leave(peer);
    const team = room.team;
    if (!team) {
      if (cmd.type === 'ready' && peer !== room.peers[0]) {
        peer.ready = cmd.ready === true;
        lobby(room);
      } else if (cmd.type === 'start') {
        if (peer !== room.peers[0]) return '只有房主能开启试炼。';
        if ((room.open && room.peers.length < 2) || room.peers.slice(1).some(p => !p.ready)) return '请等待同伴准备。';
        room.team = new Team(room.peers.map(({ id, name, kind }) => ({ id, name, kind })), { random });
        room.countdown = 180;
        for (const p of room.peers) p.input = {};
        publish(room);
      }
      return;
    }
    if (team.state === 'choose') {
      if (cmd.level !== team.level) return;
      if (cmd.type === 'pick' && Number.isInteger(cmd.index) && cmd.index >= 0 && cmd.index < 3) team.choose(peer.id, cmd.index);
      if (cmd.type === 'reroll') team.reroll(peer.id);
    } else if (cmd.type === 'input' && !room.countdown && !team.rise) {
      peer.input = { mx: axis(cmd.mx, 1), mz: axis(cmd.mz, 1), aimX: axis(cmd.aimX, 48), aimZ: axis(cmd.aimZ, 48),
        fire: cmd.fire === true, dash: cmd.dash === true || peer.input.dash,
        cast: cmd.cast === true || peer.input.cast, divine: cmd.divine === true || peer.input.divine };
      peer.updated = ticks;
    }
  }

  server.on('upgrade', (req, socket, head) => {
    if (!allowed(req) || req.url !== '/coop' || clients.size >= 48) return socket.destroy();
    const urls = req.socket.localAddress === HOST && addresses.length ?
      addresses.map(ip => `http://${ip}:${req.socket.localPort}/`) : [`http://${req.headers.host}/`];
    const peer = { id: String(++sequence), urls };
    peer.socket = upgrade(req, socket, head, message => {
      const error = dispatch(peer, message);
      if (error) peer.socket.send(packet({ type: 'error', message: error }));
    }, () => { clients.delete(peer); leave(peer); });
    if (peer.socket) clients.add(peer);
  });

  // 所有房间共用固定 60 Hz 时钟。只接收意图，不接受客户端的坐标、时间或战绩。
  function tick() {
    ticks++;
    for (const room of rooms.values()) {
      if (!room.team) continue;
      if (room.countdown) room.countdown--;
      else {
        const inputs = new Map();
        for (const p of room.peers) {
          if (ticks - p.updated > 18 || room.team.state !== 'fight' || room.team.rise) p.input = {};
          inputs.set(p.id, p.input);
        }
        room.team.step(DT, inputs);
        for (const p of room.peers) p.input.dash = p.input.cast = p.input.divine = false;
      }
      if (ticks % 3 === 0) publish(room);
    }
  }

  let last = performance.now(), bank = 0;
  const timer = automatic && setInterval(() => {
    const now = performance.now();
    bank += Math.min(.25, (now - last) / 1000);
    last = now;
    while (bank >= DT) { tick(); bank -= DT; }
  }, 16);
  server.on('close', () => { clearInterval(timer); scores.close(); });
  function close() {
    for (const p of clients) p.socket.close(1001);
    server.close();
  }
  return { server, tick, close, addresses };
}

if (require.main === module) {
  const lan = process.argv.includes('--lan');
  const demo = !lan && process.argv.includes('--demo');
  const folder = path.resolve('排行榜数据');
  if (!demo) fs.mkdirSync(folder, { recursive: true });
  const host = createHost({ lan, dbFile: demo ? ':memory:' : path.join(folder, '天榜.sqlite') });
  host.server.on('error', err => {
    console.error(err.code === 'EADDRINUSE' ? `端口 ${PORT} 已被占用，请确认是否已启动服务器。` : err.message);
    process.exit(1);
  });
  host.server.listen(PORT, lan ? '0.0.0.0' : HOST, () => {
    console.log(`\n  剑渡云关 · ${lan ? '局域网' : '本机'}试炼\n\n  房主：双击「剑渡云关.exe」或打开 http://${HOST}:${PORT}/`);
    for (const ip of host.addresses) console.log(`  队友：浏览器打开 http://${ip}:${PORT}/`);
    if (lan && !host.addresses.length) console.log('  暂无可用的私有 IPv4 地址，仅可在本机试玩。');
    console.log('  房主创建房间后，将房间号告知队友。请保留本窗口，按 Ctrl+C 停服。');
    console.log(demo ? '  本次为临时演示，天榜不写入磁盘。' : '  天榜保存在「排行榜数据」目录。');
  });
  process.once('SIGINT', host.close);
}
module.exports = { createHost };
