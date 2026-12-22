'use strict';
// 联机只发送操作意图。这里的 Trial 原型只用来读功法、境界和冷却，不执行 step。
globalThis.YunLan = function ({ show, close, home, icon, primary, action, closeButton, clock,
  selected, select, screen, onFrame, onFinish }) {
  const { arts, Trial, RADIUS, speedFor } = YunTrial;
  const $ = id => document.getElementById(id), panel = $('panel');
  const web = /^https?:$/.test(location.protocol);
  const params = new URLSearchParams(location.search);
  const text = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
  const duration = ms => clock(ms / 1000) + '.' + Math.floor(ms / 100) % 10;
  const status = '<p class="net-status" id="netStatus" role="status"></p>';
  const head = (rule, title) => `${closeButton}<p class="rule">${rule}</p><h2 id="panelTitle">${title}</h2>`;
  const modes = { hunt: '斩妖榜', clear: '速通榜', power: '战力榜', recent: '战绩簿' };
  const hints = { hunt: '按全队斩妖数排名', clear: '仅计通关 · 战斗用时越短越好', power: '按单局个人伤害排名', recent: '最近完成的试炼' };
  let mode = 'hunt', size = 0, week = false;
  let name = '云客' + Math.floor(Math.random() * 900 + 100);
  let code = /^\d{6}$/.test(params.get('room')) ? params.get('room') : '';
  let socket, room, arena, targetPage, lastSend = 0, lastFire = false, pending, boardQuery = 0;

  function notice(message) {
    if ($('netStatus')) $('netStatus').textContent = message;
  }
  function connectPage(page) {
    targetPage = page;
    show('lanConnect', `${head('局域网 · 同道试炼', '连接主机')}
      <p class="copy">房主先运行「启动联机服务器.exe」。同伴也可以直接在浏览器打开房主窗口中的队友网址。</p>
      <label class="field">主机地址<input id="address" value="127.0.0.1:9033" spellcheck="false" autocomplete="off"></label>
      <p class="copy">本机房主保留默认地址，队友请填写房主的局域网地址。</p>
      ${status}${primary('connect', '前往主机')}`, '#address');
    $('address').select();
  }
  function navigate() {
    const raw = $('address').value.trim();
    let url;
    try { url = new URL(raw.includes('://') ? raw : 'http://' + raw); } catch { /* 在表单内提示 */ }
    if (!url || url.protocol !== 'http:' || url.username || url.password ||
        !/^(?:localhost|127\.0\.0\.1|(?:10\.\d+|192\.168|172\.(?:1[6-9]|2\d|3[01]))\.\d+\.\d+)$/.test(url.hostname)) {
      return notice('请填写房主显示的局域网 IPv4 地址，例如 192.168.1.8:9033。');
    }
    url.port = '9033';
    const invite = url.searchParams.get('room');
    location.assign(url.origin + (targetPage === 'board' ? '/?page=board' : /^\d{6}$/.test(invite) ? '/?room=' + invite : '/?page=party'));
  }

  function gate() {
    if (!web) return connectPage('party');
    const paths = Object.entries(arts).map(([k, art]) => `<button data-act="school" data-kind="${k}"
      aria-pressed="${k === selected()}">${icon(k)}${art.name}</button>`).join('');
    show('lanGate', `${head('局域网 · 一至四人', '多人历练')}
      <label class="field">道号<input id="alias" value="${text(name)}" maxlength="8" spellcheck="false" autocomplete="off"></label>
      <div class="schools" role="group" aria-label="修行流派">${paths}</div>
      <div class="join-line"><label class="field">房间号<input id="roomCode" placeholder="六位数字" inputmode="numeric" maxlength="6" autocomplete="off" value="${text(code)}"></label>
        <button class="join-button" data-act="join">加入房间</button></div>
      ${status}<div class="net-actions">${primary('create', '创建房间')}${action('match', '随机匹配')}</div>
      <p class="copy">凭号邀请同伴，或在本机服务器内随机组队。<br>共享修为 · 各自悟道 · 倒地后靠近救援</p>`, '#alias');
    $('alias').select();
  }

  function lobby() {
    const mine = room.members.find(p => p.id === room.me), owner = mine === room.members[0];
    const ready = room.members.every(p => p.ready) && (!room.open || room.members.length > 1);
    const seats = Array.from({ length: 4 }, (_, i) => {
      const p = room.members[i];
      if (!p) return '<div class="seat empty">虚位以待</div>';
      return `<div class="seat"><span class="coin">${icon(p.kind)}</span>
        <div><strong>${text(p.name)}${p === mine ? ' · 我' : ''}</strong>
          <small>${arts[p.kind].name}　${!i ? '房主' : p.ready ? '已准备' : '未准备'}</small></div></div>`;
    }).join('');
    const local = room.urls[0].startsWith('http://127.') || room.urls[0].startsWith('http://localhost:');
    const links = room.urls.map(url => `<input readonly aria-label="邀请网址" value="${text(url)}?room=${room.code}">`).join('');
    const cta = owner ? primary('startRoom', room.members.length > 1 || room.open ? '开启试炼' : '独自上榜') : primary('ready', mine.ready ? '取消准备' : '我已准备');
    show('lanRoom', `${head(`${room.open ? '随机组队' : '凭号组队'} · ${room.members.length} / 4`, `房间号 <b class="room-number">${room.code}</b>`)}
      <div class="invite"><span>${local ? '仅本机 · 可另开标签页加入' : '点选下方网址，复制给同一局域网的队友'}</span>${links}</div>
      <div class="seats">${seats}</div>${status}${cta}
      <div class="sheet-links">${action('quitRoom','退出房间')}</div>`, null);
    const button = panel.querySelector('.primary');
    button.disabled = owner && !ready;
    notice(owner && !ready ? (room.members.length === 1 ? '等待同伴加入…' : '等待同伴准备…') : !owner && mine.ready ? '等待房主开启试炼…' : '');
    if (!button.disabled) button.focus({ preventScroll: true });
    for (const input of panel.querySelectorAll('.invite input')) input.onclick = () => input.select();
  }

  function detach() {
    clearTimeout(pending);
    if (socket) socket.close();
    room = socket = arena = null;
  }
  function exit() {
    detach();
    home();
  }
  function waiting(busy, message) {
    for (const b of panel.querySelectorAll('[data-act="join"], [data-act="create"], [data-act="match"], [data-act="school"]')) b.disabled = busy;
    notice(message);
  }
  function send(cmd) {
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(cmd));
  }
  function enter(type) {
    if (socket) return;
    name = $('alias').value.trim();
    code = $('roomCode').value.trim();
    if (!/^[\p{L}\p{N}_·-]{1,8}$/u.test(name)) return notice('请用 1–8 个中英文字、数字、·、_ 或 - 作道号。');
    if (type === 'join' && !/^\d{6}$/.test(code)) return notice('请填写六位数字房间号。');
    if (type !== 'join') code = '';
    waiting(true, '正在连接云关…');
    const ws = socket = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/coop`);
    pending = setTimeout(() => { detach(); waiting(false, '连接超时，请检查主机是否仍在运行。'); }, 6500);
    ws.onopen = () => { if (ws === socket) send({ type, code, name, kind: selected() }); };
    ws.onmessage = event => {
      if (ws !== socket) return;
      const msg = JSON.parse(event.data);
      if (msg.type === 'error') {
        if (!room) { detach(); waiting(false, msg.message); }
        else notice(msg.message);
      } else if (msg.type === 'room') {
        clearTimeout(pending);
        room = msg;
        code = room.code;
        if (!arena) lobby();
      } else if (msg.type === 'frame') {
        receive(msg);
      }
    };
    ws.onclose = () => {
      if (ws !== socket) return;
      if (!room) { detach(); return waiting(false, '无法连接，请确认从联机服务器的网址进入。'); }
      exit();
      show('lanDropped', `${head('局域网', '连接已断开')}<p class="copy">请确认房主窗口与网络仍可用。已开战的房间不可中途加入。</p>${primary('reconnect', '重新组队')}`, '.primary');
    };
  }

  // 持有稳定的实体引用，避免每次收到状态都重建 Three.js 模型。
  let positions, synced;
  function receive(msg) {
    arena ||= Object.create(Trial.prototype);
    const old = new Map(arena.enemies?.map(e => [e.id, e]));
    positions = [];
    synced = performance.now();
    function merge(previous, next) {
      if (!previous) return next;
      const { x, z } = previous;
      Object.assign(previous, next);
      if (msg.state === 'fight') positions.push({ body: previous, x, z, tx: next.x, tz: next.z });
      return previous;
    }
    msg.enemies = msg.enemies.map(e => merge(old.get(e.id), e));
    const glide = (body, vx, vz) => positions.push({ body, x: body.x, z: body.z, tx: body.x + vx / 20, tz: body.z + vz / 20 });
    for (const d of msg.darts) glide(d, d.vx, d.vz);
    for (const hero of msg.heroes) {
      hero.player = merge(arena.heroes?.find(h => h.id === hero.id)?.player, hero.player);
      hero.art = arts[hero.kind];
      if (hero.tether) hero.tether = hero.tether.map(id => msg.enemies.find(e => e.id === id)).filter(Boolean);
      for (const shot of hero.shots) {
        const speed = shot.ultimate ? 32 : hero.art.speed;
        glide(shot, shot.ax * speed, shot.az * speed);
      }
    }
    const mine = msg.heroes.find(h => h.id === room.me);
    const { kind, art, player, ranks, choices, rerolls, spell, shots, orbit } = mine;
    Object.assign(arena, msg, { online: true, me: room.me, kind, art, player, ranks, choices, rerolls, spell, shots, orbit,
      arena, divine: mine.divine, bosses: msg.enemies.filter(e => e.kind === 'boss') });
    if (msg.state === 'won' || msg.state === 'lost') {
      onFinish(arena);
      mode = msg.state === 'won' ? 'clear' : 'hunt';
      size = msg.heroes.length;
      result();
    } else onFrame(arena);
  }

  function draw(input, now) {
    const dt = Math.max(0, Math.min(.05, (now - synced) / 1000));
    arena.visualDelta = dt;
    // 演出只用权威坐标；返回 true 让调用方清掉本帧的点按，不把它留到下一境。
    if (arena.rise > 0) return true;
    const p = arena.player;
    for (const { body, x, z, tx, tz } of positions) {
      if (body === p && p.hp && !p.dash && !arena.countdown) {
        // 自身最多预估一帧网络间隔，下一帧以权威坐标为准。
        const step = dt * speedFor(arena.stage, arena.ranks.stride) / Math.max(1, Math.hypot(input.mx, input.mz));
        p.x = tx + input.mx * step; p.z = tz + input.mz * step;
        const scale = Math.max(1, Math.hypot(p.x, p.z) / (RADIUS - p.r));
        p.x /= scale; p.z /= scale;
      } else {
        body.x = x + (tx - x) * dt * 20;
        body.z = z + (tz - z) * dt * 20;
      }
    }
    if (!p.hp || arena.countdown || socket.bufferedAmount > 8192) return;
    if (now - lastSend < 32 && input.fire === lastFire && !input.dash && !input.cast && !input.divine) return;
    send({ type: 'input', ...input });
    lastFire = input.fire;
    lastSend = now;
    return true;
  }

  function result() {
    const won = arena.state === 'won';
    const rows = arena.heroes.map(h => `<tr><th scope="row">${text(h.name)}${h.gone ? '（离）' : ''}</th><td>${h.kills}</td><td>${h.damage}</td><td>${h.saves}</td></tr>`).join('');
    show('lanResult', `${head(`${arena.heroes.length} 人试炼 · 房间 ${room.code}`, won ? '同道飞升' : '道途未尽')}
      <p class="copy">历时 ${duration(Math.round(arena.time * 1000))}　合斩 ${arena.kills} 妖　${arena.scoreId ? '已记入天榜' : '本局未能保存'}</p>
      <table class="ladder"><thead><tr><th>同道</th><th>斩妖</th><th>伤害</th><th>救援</th></tr></thead><tbody>${rows}</tbody></table>
      ${primary('replayRoom', '返回房间')}<div class="sheet-links">${action('showBoard', '仙道天榜')}${action('quitRoom', '退出房间')}</div>`, '.primary');
  }

  function board() {
    if (!web) return connectPage('board');
    const tabs = Object.entries(modes).map(([key, label]) => `<button data-act="mode" data-mode="${key}" aria-pressed="${mode === key}">${label}</button>`).join('');
    show('lanBoard', `${head('本服战绩 · 前二十', '仙道天榜')}
      <div class="schools" role="group" aria-label="榜单">${tabs}</div>
      <div class="filters"><label>队伍 <select id="size">${['全部','单人','双人','三人','四人'].map((x,i) => `<option value="${i}" ${size === i ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
      <label><input type="checkbox" id="week" ${week ? 'checked' : ''}> 本周</label>${action('refreshBoard', '刷新')}</div>
      <div id="boardRows" aria-live="polite"></div><p class="copy" id="boardHint"></p>${action('back', arena ? '返回结算' : '返回山门')}`, '[aria-pressed=true]');
    panel.classList.add('board-panel');
    $('size').onchange = e => { size = Number(e.target.value); loadBoard(); };
    $('week').onchange = e => { week = e.target.checked; loadBoard(); };
    loadBoard();
  }

  async function loadBoard() {
    const request = ++boardQuery, el = $('boardRows');
    $('boardHint').textContent = `${hints[mode]} · 不含离线单机成绩`;
    el.textContent = '正在翻阅天榜…';
    try {
      const res = await fetch(`/api/board?mode=${mode}&size=${size}&week=${+week}`);
      if (!res.ok) throw new Error();
      const data = await res.json();
      if (request !== boardQuery) return;
      if (!data.length) { el.textContent = '暂无战绩，静候道友留名。'; return; }
      const rows = data.map((run, i) => {
        const hero = run.heroes[run.star];
        const who = hero ? `${text(hero.name)} · ${arts[hero.kind].name}` : run.heroes.map(h => text(h.name) + (h.gone ? '（离）' : '')).join('、');
        const date = new Date(run.ended);
        const medal = mode === 'recent' ? `${date.getMonth() + 1}/${date.getDate()}` : i + 1;
        return `<tr class="${run.id === arena?.scoreId ? 'my-rank' : ''}"><td>${medal}</td><th scope="row">${who}</th>
          <td>${run.won ? '通关' : `第${run.stage + 1}关`}</td><td>${hero ? hero.damage : run.kills}</td><td>${duration(run.elapsed)}</td></tr>`;
      }).join('');
      el.innerHTML = `<table class="ladder"><thead><tr><th>${mode === 'recent' ? '日期' : '名次'}</th><th>${mode === 'power' ? '道号' : '同道'}</th><th>战果</th><th>${mode === 'power' ? '伤害' : '斩妖'}</th><th>用时</th></tr></thead><tbody>${rows}</tbody></table>`;
    } catch { if (request === boardQuery) el.textContent = '天榜暂不可用，请确认联机服务器已启动后刷新。'; }
  }

  function back() {
    if (screen() === 'lanBoard' && arena) result();
    else if (screen() === 'lanResult') { home(); arena = null; lobby(); }
    else if (screen() === 'lanRoom') exit();
    else if (['lanGate', 'lanConnect', 'lanBoard', 'lanDropped'].includes(screen())) { detach(); close(); }
    else return false;
    return true;
  }
  panel.addEventListener('click', event => {
    const b = event.target.closest('button');
    if (!b || b.disabled) return;
    const act = b.dataset.act;
    switch (act) {
      case 'connect': navigate(); break;
      case 'school':
        select(b.dataset.kind);
        for (const el of panel.querySelectorAll('[data-kind]')) el.setAttribute('aria-pressed', el === b);
        break;
      case 'create': case 'join': case 'match': enter(act); break;
      case 'ready': b.disabled = true; send({ type: 'ready', ready: !room.members.find(p => p.id === room.me).ready }); break;
      case 'startRoom': b.disabled = true; send({ type: 'start' }); break;
      case 'quitRoom': exit(); break;
      case 'replayRoom': back(); break;
      case 'reconnect': gate(); break;
      case 'showBoard': board(); break;
      case 'mode':
        mode = b.dataset.mode;
        for (const el of panel.querySelectorAll('[data-mode]')) el.setAttribute('aria-pressed', el === b);
        loadBoard(); break;
      case 'refreshBoard': loadBoard(); break;
    }
  });
  panel.addEventListener('input', () => notice(''));
  panel.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || event.isComposing || event.repeat || event.target.tagName !== 'INPUT') return;
    if (screen() === 'lanConnect') navigate();
    if (screen() === 'lanGate') enter($('roomCode').value || event.target.id === 'roomCode' ? 'join' : 'create');
  });
  $('together').onclick = gate;
  $('ranking').onclick = board;
  if (web && (code || params.get('page') === 'party')) gate();
  else if (web && params.get('page') === 'board') board();
  return { send, draw, back, detach };
};
