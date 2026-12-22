(() => {
  'use strict';
  const { Trial, SoloAssist, arts, books, bondsFor, waves, divineLimit, RISE, DIVINE_CD } = YunTrial;
  const $ = id => document.getElementById(id);
  const modal = $('modal'), panel = $('panel'), music = $('music');
  const attack = $('attack'), viewport = document.querySelector('meta[name="viewport"]');
  const menuViewport = viewport.content;
  const touch = matchMedia('(pointer: coarse)').matches;
  const touchHint = '左手移动 · 长按持续攻击，拖动转向';
  const rotated = matchMedia('(pointer: coarse) and (orientation: portrait)');
  const icons = { pierce: 'sword', blast: 'fire', chain: 'thunder', rain: 'swordArt', glyph: 'fireArt', charge: 'thunderArt', converge: 'thunder' };
  const icon = name => `<svg class="icon" aria-hidden="true"><use href="#i-${icons[name] || name}"/></svg>`;
  const clock = n => [Math.floor(n / 60), Math.floor(n % 60)].map(x => String(x).padStart(2, '0')).join(':');
  const rank = n => '零一二三四五'[n] + '重';
  const realm = () => game.realm + '期';
  const chapter = () => game.boss ? waves[game.stage].guard : waves[game.stage].name;
  const form = () => game.art.forms[game.stage - 2];
  function reward() {
    const bonus = ['炼气入道', '气血上限 +40', '伤害 +25%', '移速 +20% · 闪避冷却 0.5 秒', '神通可蓄两次',
      '减伤 30% · 每 3 秒回血 5%', '招式冷却减半 · 移速再增 20% · 每 3 秒回血 10%'][game.stage];
    return form() ? `${bonus} · ${form().name}` : bonus;
  }
  const realmGuide = () => form() ? `${reward()}　${form().guide}` : reward();
  const records = { kills: 0, wins: 0, muted: false };
  const storage = 'jiandu.yunguan:1';
  try { Object.assign(records, JSON.parse(localStorage.getItem(storage))); } catch { /* 无痕模式仍可游玩。 */ }
  function save() {
    try { localStorage.setItem(storage, JSON.stringify(records)); } catch { /* 只保留本次会话记录。 */ }
  }

  let selected = document.body?.dataset.preview === 'thunder' ? 'thunder' : 'sword', hard = false;
  let game, view, assist, ready, screen = '', frame, previous, bank, toastEnd;
  let offerKey, choosing;
  let audio, lastHit = 0, lastPick = 0, lastStrike = 0;
  const keys = new Set();
  let moveStick, attackStick, touchAim;
  let cursor, mouseDown, tap, dash, cast, divine;
  let autoFull = false, locked = false;

  // 全屏和方向锁都需要手势。浏览器拒绝锁屏时，战场和弹窗由样式一起横置。
  async function landscape() {
    if (!touch) return;
    try {
      if (!document.fullscreenElement && document.fullscreenEnabled) {
        await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
        autoFull = true;
      }
      if (window.screen.orientation?.lock && !locked) {
        await window.screen.orientation.lock('landscape');
        locked = true;
      }
    } catch { /* 保持网页横屏。 */ }
  }

  function audioStart() {
    if (records.muted || !game) return;
    if (window.AudioContext) {
      audio ||= new AudioContext();
      if (audio.state === 'suspended') audio.resume();
    }
    music.volume = .2;
    music.play().catch(() => {});
  }

  function note(from, to, length, volume, wave = 'sine', wait = 0) {
    if (!audio || records.muted) return;
    const o = audio.createOscillator(), gain = audio.createGain(), t = audio.currentTime + wait;
    o.type = wave;
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(to, t + length);
    gain.gain.setValueAtTime(.001, t);
    gain.gain.exponentialRampToValueAtTime(volume, t + .009);
    gain.gain.exponentialRampToValueAtTime(.001, t + length);
    o.connect(gain).connect(audio.destination);
    o.start(t);
    o.stop(t + length);
  }

  function thunderClap(heavy) {
    if (!audio || records.muted) return;
    note(2460, 135, .07, .057, 'sawtooth');
    note(190, 41, heavy ? .64 : .31, heavy ? .22 : .125, 'triangle', .015);
    if (heavy) note(85, 31, .83, .17, 'sine', .11);
  }

  function chime(notes) {
    notes.forEach((frequency, i) => note(frequency, frequency, .52, .095, 'sine', i * .085));
  }

  function soundIcon() {
    const label = records.muted ? '开启声音' : '静音';
    $('sound').innerHTML = icon(records.muted ? 'muted' : 'sound');
    $('sound').title = label + ' (M)';
    $('sound').setAttribute('aria-label', label);
  }

  function toggleSound() {
    records.muted = !records.muted;
    if (records.muted) music.pause();
    else audioStart();
    soundIcon();
    save();
  }

  function select(kind) {
    selected = kind;
    for (const b of $('paths').children) b.setAttribute('aria-pressed', b.dataset.kind === kind);
    const art = arts[kind];
    $('intro').innerHTML = kind === 'thunder' ? `<strong>${art.path}</strong><span>｜</span>${art.shot}` :
      `${art.shot}<span>｜</span>本命 · <strong>${books[art.pages[0]].name}</strong><span>｜</span>绝技 · ${art.spell}`;
  }

  function refreshMenu() {
    $('record').hidden = !records.kills;
    $('record').textContent = `最高斩妖 ${records.kills}　通关 ${records.wins} 次`;
    $('hard').hidden = !records.wins;
    $('hard').setAttribute('aria-pressed', hard);
    $('start').textContent = hard ? '挑战天劫' : '单人修炼';
  }

  function clearInput() {
    keys.clear();
    moveStick = attackStick = touchAim = null;
    $('leftStick').hidden = true;
    attack.classList.remove('held');
    mouseDown = tap = dash = cast = divine = false;
  }

  const assistButtons = { attack: $('autoAttack'), dodge: $('autoDodge') };
  function assistHud() {
    $('assistTools').hidden = !assist;
    for (const [mode, button] of Object.entries(assistButtons)) {
      const enabled = !!assist?.[mode];
      button.setAttribute('aria-pressed', enabled);
      button.querySelector('b').textContent = enabled ? '开' : '关';
    }
  }

  function toggleAssist(mode) {
    if (!assist || game.online || modal.open || game.state !== 'fight') return;
    assist.toggle(mode);
    assistHud();
  }

  function message(text, seconds = 2) {
    $('toast').textContent = text;
    toastEnd = game.time + seconds;
  }

  function notify(type, data) {
    view.notify(type, data, game);
    switch (type) {
      case 'shoot':
        if (selected === 'sword') note(850, 228, .078, .035, 'triangle');
        else if (selected === 'fire') note(211, 56, .17, .075, 'triangle');
        else note(1110, 155, .105, .037, 'triangle');
        break;
      case 'hit':
        if (game.time > lastHit + .085) { note(260, 72, .085, .065); lastHit = game.time; }
        break;
      case 'pickup':
        if (game.time > lastPick + .1) { note(934, 1397, .123, .031); lastPick = game.time; }
        break;
      case 'hurt': note(135, 36, .24, .13, 'triangle'); break;
      case 'dash': note(160, 551, .16, .053, 'triangle'); break;
      case 'bolt':
        if (data.main && !data.divine) thunderClap(false);
        break;
      case 'cast':
        if (selected === 'thunder') note(155, 1260, game.art.windup, .095, 'triangle');
        else chime([196, 392, 587, 784]);
        break;
      case 'beam':
        thunderClap(true);
        note(880, 70, .41, .07, 'triangle');
        break;
      case 'invoke':
        message(`${waves[data.stage].realm} · ${arts[data.kind].forms[data.stage - 2].name}`, 1.45);
        note(131, 784, .52, .12, 'triangle');
        break;
      case 'smite':
        if (data.kind === 'sword') { note(210, 35, .62, .2, 'triangle'); note(988, 247, .5, .08); }
        else if (data.kind === 'fire') note(293, 55, .46, .13, 'triangle');
        else thunderClap(true);
        break;
      case 'strike':
        if (game.time > lastStrike + .1) { note(164, 42, .32, .09, 'triangle'); lastStrike = game.time; }
        break;
      case 'level': chime([523, 659, 784, 1046]); break;
      case 'learn':
        message(data.link ? `合鸣 · ${data.link.name}　${data.link.text}` : `${books[data.key].name} · ${rank(game.ranks[data.key])}`, 1.6);
        note(523, 784, .2, .08);
        break;
      case 'seal': message('阵眼已亮 · 回血清场'); chime([392, 587, 784]); break;
      case 'combo': message(`${data.name} · 合击清场`); chime([392, 523, 784, 1046]); break;
      case 'trial':
        message(waves[data.stage].twins ? '天门双帝 · 镇天冲阵，司雷远攻' : `${waves[data.stage].guard}现身 · 红雷追身，橙雷封路`, 2.3);
        chime([392, 294, 196]);
        break;
      case 'ascend':
        toastEnd = 0;
        chime([262, 392, 523, 659, 784, 1046, 1318]);
        break;
      case 'stage':
        if (!ready) {
          if (data.stage === 1) message('踏入金阵 · 聚气回血', 2.5);
          else message(`${['神通初成', '神通变招', '可蓄两次', '末击清弹', '可蓄三次'][data.stage - 2]} · ${touch ? '点按' : '按 F 施放'}${form().name}`, 2.5);
        }
        break;
      case 'rage': message('守关者回天 +30% · 狂暴连射', 2.2); note(147, 43, .8, .13, 'triangle'); break;
    }
  }

  function show(name, contents, focus) {
    screen = name;
    cancelAnimationFrame(frame);
    clearInput();
    if (name === 'choose') music.volume = .075;
    else music.pause();
    panel.className = name === 'choose' ? 'choices' : '';
    panel.innerHTML = contents;
    if (!modal.open) modal.showModal();
    if (focus) panel.querySelector(focus).focus({ preventScroll: true });
  }

  function close() {
    screen = '';
    modal.close();
    clearInput();
  }

  const closeButton = '<button data-act="back" class="close" aria-label="关闭">' + icon('close') + '</button>';
  const primary = (act, text) => `<button data-act="${act}" class="primary">${text}</button>`;
  const action = (act, text) => `<button data-act="${act}" class="text-action">${text}</button>`;
  const metrics = () => `<div class="metrics">
    <span>历时<b>${clock(game.time)}</b></span><span>斩妖<b>${game.kills}</b></span>
    <span>境界<b>${realm()}</b></span></div>`;
  const learned = () => `<div class="learned">${Object.keys(books).filter(k => game.ranks[k]).map(k =>
    `<span title="${books[k].text}">${icon(k)}${books[k].name}·${game.ranks[k]}</span>`).join('')}</div>
    ${game.links.map(b => `<p class="bond">${b.name} · ${b.text}</p>`).join('')}`;

  function guide() {
    const art = arts[selected];
    const links = bondsFor(selected).map(b => `${books[b.a].name} ＋ ${books[b.b].name}：${b.text}`).join('<br>');
    show('guide', `${closeButton}<p class="rule">剑渡云关</p><h2 id="panelTitle">修行指南</h2>
      <div class="instructions">
        <p><strong>手动御敌</strong><span>${touch ? '左摇杆只管移动。右下大圆键点按攻击近敌，长按持续攻击，按住拖动可转向。左侧小键闪避，上方施放绝技和神通。' :
          'WASD 走位，按住鼠标左键持续攻击，或用方向键攻击。空格闪避，E 或右键施放绝技，Esc 暂停。'}</span></p>
        <p><strong>单人辅助</strong><span>自动战斗${touch ? '' : '（G）'}瞄准最近的可攻击目标，反伤预警时收招。自动躲避${touch ? '' : '（H）'}避开弹幕、冲锋与劫雷。两项都开还会拾灵珠、踩金阵。手动优先，悟道由你选，联机不可用。</span></p>
        <p><strong>${art.spell}</strong><span>${art.guide}${selected === 'thunder' ? '' : '施放时清除身边妖弹。'}</span></p>
        <p><strong>灵珠悟道</strong><span>靠近灵珠，升级后任选一本功法。首次必见「${books[art.pages[0]].name}」。筑基后站进金阵聚气，可以回血并清除妖弹。</span></p>
        ${selected === 'thunder' ? '<p><strong>紫霄天罚道</strong><span>长按牵出雷链，随准星转向，松手断链。初始连 3 敌，最多 5 敌。每次放电各叠一印，5 秒内可续印。炼气、筑基时前两印伤害低，第三印引雷并放出余弧。金丹起雷链威力全开，主击斩杀也能放出余弧。每次放电最多 4 道余弧，可叠至两印，不再连锁。</span></p>' : ''}
        ${art.pages.map(k => `<p><strong>${books[k].name}</strong><span>${books[k].text}</span></p>`).join('')}
        <p><strong>功法合鸣</strong><span>${links}</span></p>
        <p><strong>雷劫破境</strong><span>红圈追身，走开即可；橙色「封」雷落地后仍会伤人，等电痕消散再过。穿雷墙缺口，将妖怪引出「疾」「护」雷圈，防止它们加速或免伤。</span></p>
        <p><strong>守关斗法</strong><span>守关者首次半血时回复三成气血，无敌 4 秒并狂暴。扇射、环射连发 2–3 轮。金色「无敌」时专心躲避，橙色「收招」出现就松开攻击，等红色「反伤」的 5 秒倒计时结束再出手。</span></p>
        <p><strong>七境修行</strong><span>筑基气血上限 +40，金丹伤害 +25%，元婴移速 +20%，闪避冷却固定为 0.5 秒。每境过关回满气血、刷新招式。渡劫起减伤 30%，每 3 秒恢复气血上限的 5%。</span></p>
        <p><strong>飞升终劫</strong><span>保留减伤，移速再提升 20%，每 3 秒回血提高到 10%，绝技与神通冷却减半。镇天帝君近身冲阵，司雷帝君远程施法。两尊各自回天、护体、反伤，全部击败才算通关。</span></p>
        <p><strong>职业神通</strong><span>金丹起${touch ? '点按金色按钮' : '按 F'}施放，每 ${DIVINE_CD} 秒补一次，飞升后每 ${DIVINE_CD / 2} 秒补一次。化神可存两次，飞升可存三次，等上一式结束即可再放。渡劫起末击清除全场妖弹。</span></p>
        ${art.forms.map((f, i) => `<p><strong>${f.name}</strong><span>${waves[i + 2].realm} · ${f.guide}</span></p>`).join('')}
        <p><strong>同道历练</strong><span>共享修为，限时 10 秒各选功法。1.5 秒内相继施展绝技可合击，靠近倒地队友 1.5 秒可救援。联机时 Esc 不暂停。</span></p>
        ${records.wins ? '<p><strong>天劫模式</strong><span>敌人更多，气血提高 50%，伤害提高 35%。</span></p>' : ''}
      </div>${primary('back', '了然于心')}`, '.primary');
  }

  function bookCard(k, i) {
    const book = books[k], n = game.ranks[k], linked = game.linkFor(k);
    const pair = bondsFor(game.kind).find(b => b.a === k || b.b === k);
    const school = game.art.pages.includes(k);
    const tag = k === game.art.pages[0] ? '本命' : school ? game.art.name : '通用';
    let synergy = '';
    if (linked) synergy = `<span class="synergy lit"><b>合鸣 · ${linked.name}</b>${linked.text}</span>`;
    else if (pair && !game.links.includes(pair)) {
      const other = books[k === pair.a ? pair.b : pair.a].name;
      synergy = `<span class="synergy">与「${other}」合鸣</span>`;
    }
    return `<button class="book${school ? ' school' : ''}" data-act="pick" data-index="${i}">
      <span class="meta"><span>${touch ? '' : `<kbd>${i + 1}</kbd> `}${tag}</span>${n ? rank(n) + ' → ' + rank(n + 1) : '新得 · 一重'}</span>
      <span class="coin">${icon(k)}</span><strong>${book.name}</strong><span class="desc">${book.text}</span>${synergy}
    </button>`;
  }

  function choices() {
    choosing = false;
    if (game.online && !game.choices.length) {
      show('waiting', `<p class="rule">${realm()} · 第 ${game.level} 级</p>
        <h2 id="panelTitle">静候同道</h2>${learned()}<p class="copy" id="waitTimer"></p>`);
      return;
    }
    show('choose', `<p class="rule">${game.art.name} · ${realm()} · 第 ${game.level} 级</p>
      <h2 id="panelTitle">择一功法</h2>
      ${game.online ? '<p id="pickTimer"></p>' : ''}
      <div class="books">${game.choices.map(bookCard).join('')}</div>
      <button class="text-action" data-act="reroll" ${game.rerolls ? '' : 'disabled'}>${icon('echo')}重悟 ${game.rerolls}/2 ${touch ? '' : '<kbd>R</kbd>'}</button>
      ${game.online ? '' : action('pause', '查看功法')}`, '.book');
  }

  function pause() {
    if (!game || (screen && screen !== 'choose')) return;
    if (game.online) {
      if (screen === 'choose') return;
      lan.send({ type: 'input' });
      show('pause', `${closeButton}<p class="rule">同道历练 · ${chapter()}</p>
        <h2 id="panelTitle">随身功法</h2>${learned()}
        <p class="copy">${realm()} · ${realmGuide()}</p>
        <p class="copy">联机战斗仍在继续。离开后本局无法重返。</p>
        ${primary('back', '返回战场')}<div class="sheet-links">${action('quitRoom', '离开本局')}</div>`, '.primary');
      return;
    }
    show('pause', `${closeButton}<p class="rule">${game.practice ? '试演' : hard ? '天劫' : '试炼'} · ${chapter()}</p>
      <h2 id="panelTitle">暂歇片刻</h2>${metrics()}
      <p class="rule">${game.art.name} · ${game.art.spell}</p><p class="copy">${game.art.guide}</p>
      ${game.stage ? `<p class="copy">${realmGuide()}</p>` : ''}${learned()}
      <div class="keyline">${touch ? touchHint : `<span><kbd>WASD</kbd> 移动</span><span>按住左键攻击</span><span><kbd>空格</kbd> 闪避</span><span><kbd>E</kbd> 绝技</span>${form() ? '<span><kbd>F</kbd> 神通</span>' : ''}`}</div>
      ${primary('back', game.state === 'choose' ? '继续悟道' : '继续试炼')}
      <div class="sheet-links">${action('retry', '重新挑战')}${action('home', '返回山门')}</div>`, '.primary');
  }

  function result() {
    if (game.practice) {
      show('result', `<p class="rule">境界试演 · 不计战绩</p><h2 id="panelTitle">试演结束</h2>
        <p class="copy">${game.art.name} · ${chapter()}</p>${metrics()}
        ${primary('retry', '再试一次')}<div class="sheet-links">${action('home', '返回山门')}</div>`, '.primary');
      return;
    }
    const won = game.state === 'won', unlock = !records.wins && won;
    if (won) records.wins++;
    const best = game.kills > records.kills;
    records.kills = Math.max(records.kills, game.kills);
    save();
    chime(won ? [392, 523, 659, 784, 1046] : [392, 330, 262, 196]);
    show('result', `<p class="rule">${hard ? '天劫' : '云关'} · ${game.art.name}</p>
      <h2 id="panelTitle">${won ? '飞升圆满' : '道途未尽'}</h2>
      <p class="copy">${won ? `${chapter()}已伏，白玉天门洞开。` : `止步于「${chapter()}」 · ${game.bosses.length > 1 ? '尚余 ' + game.bosses.filter(e => e.hp > 0).length + ' 尊帝君' : game.boss ? '守关者尚余 ' + Math.ceil(game.boss.hp / game.boss.maxHp * 100) + '% 气血' : '闪避时可穿过妖群和弹幕'}`}</p>
      ${metrics()}${learned()}<p class="copy">${unlock ? '已解锁天劫模式，可在山门开启。' : best ? '刷新了最高斩妖纪录' : '最高斩妖 ' + records.kills + ' · 通关 ' + records.wins + ' 次'}</p>
      ${primary('retry', '再入云关')}<div class="sheet-links">${action('home', '返回山门')}</div>`, '.primary');
  }

  function home() {
    cancelAnimationFrame(frame);
    if (touch) viewport.content = menuViewport;
    if (locked) window.screen.orientation.unlock();
    if (autoFull && document.fullscreenElement) document.exitFullscreen().catch(() => {});
    locked = autoFull = false;
    game = assist = null;
    assistHud();
    close();
    music.pause();
    $('home').hidden = false;
    $('full').hidden = !document.fullscreenEnabled;
    $('battle').hidden = $('pause').hidden = true;
    refreshMenu();
    $('start').focus({ preventScroll: true });
  }

  function expandPractice(open) {
    const toggle = $('practiceToggle');
    $('practicePanel').hidden = !open;
    $('practiceTools').classList.toggle('folded', !open);
    toggle.setAttribute('aria-expanded', open);
    toggle.title = (open ? '收起' : '展开') + '境界试演';
    toggle.setAttribute('aria-label', toggle.title);
  }

  function rehearse(practice) {
    // 试演用独立的本地战场与固定功法，招式、守关者和破境仍走实战逻辑。
    game.practice = practice;
    const { stage, duel } = practice;
    const [core, technique, mastery, element] = game.art.pages;
    const pages = game.kind === 'thunder' ? [core, mastery, technique, 'body', core, mastery, technique, technique,
      'magnet', 'frost', 'body', 'power', 'haste', element, 'crit', 'power', 'stride', 'echo', 'power', 'haste',
      core, element, 'power', 'crit', 'haste', 'power', 'echo'] : [core, 'power', technique, 'haste', 'magnet', 'crit', 'body', 'power',
      'echo', 'frost', mastery, core, technique, 'haste', 'crit', element,
      'power', 'stride', 'body', 'haste', mastery, core, 'power', 'crit', 'haste', 'power', 'echo'];
    for (const k of pages.slice(0, stage * 4 + (duel ? 3 : 0))) {
      game.ranks[k]++;
      game.level++;
    }
    if (duel) {
      game.beginWave(stage);
      game.restore();
      game.beginTrial();
    } else {
      game.beginWave(stage - 1);
      game.ascend();
      game.opening(8 + stage);
      if (game.kind === 'thunder' && stage === 2) {
        for (const x of [4, 6.5, 12]) game.spawn('brute', { x, z: 0 });
      }
    }
  }

  function start(run, practice) {
    if (touch && !game) viewport.content = menuViewport + ', maximum-scale=1, user-scalable=no';
    if (!run && !game) landscape();
    close();
    $('home').hidden = $('full').hidden = true;
    $('battle').hidden = $('pause').hidden = false;
    try {
      view ||= new YunView();
      view.resize();
      view.reset();
      game = run || new Trial(selected, { notify, hard: hard && !practice });
      assist = game.online ? null : new SoloAssist(practice ? assist : null);
      assistHud();
      ready = !game.online && !practice?.duel;
      offerKey = '';
      cursor = null;
      lastHit = lastPick = lastStrike = toastEnd = 0;
      $('toast').textContent = '';
      $('practiceTools').hidden = !practice;
      if (practice) { audioStart(); rehearse(practice); }
      const combo = touch ? '长按雷链拖动瞄准 → 点雷光波 → 2 秒内点神通' : '按住左键牵雷 → 瞄准按 E 贯穿 → 2 秒内按 F';
      $('ready').textContent = !ready ? '' : practice && game.kind === 'thunder' && form() ? combo : practice ? `${realm()} · ${reward()}　${form() ? (touch ? '点按神通试招' : '按 F 试招') : '移动或出手开战'}` :
        touch ? touchHint : 'WASD 移动，按住左键攻击 · 操作或开启辅助即开战';
      $('teammates').replaceChildren();
      $('teammates').hidden = !run || run.heroes.length < 2;
      if (run) {
        for (const hero of run.heroes) {
          if (hero.id === run.me) continue;
          const row = document.createElement('div');
          row.id = 'ally-' + hero.id;
          row.style.setProperty('--tint', hero.art.color);
          row.append(document.createElement('b'), hero.name, document.createElement('i'));
          $('teammates').append(row);
        }
      }
      $('pause').title = run ? '查看功法（不暂停）' : '暂停 (Esc)';
      $('pause').setAttribute('aria-label', $('pause').title);
      $('build').setAttribute('aria-label', run ? '查看功法（不暂停）' : '查看功法与暂停');
      $('battle').style.setProperty('--spirit', game.art.color);
      const thunder = game.kind === 'thunder';
      $('crest').innerHTML = icon(selected);
      $('attackIcon').innerHTML = icon(thunder ? 'thunder' : 'attack');
      $('attackName').textContent = thunder ? '雷链' : '攻击';
      attack.setAttribute('aria-label', thunder ? '长按雷链持续攻击，拖动转向，松手断链' : '攻击近敌，长按连发，拖动转向');
      $('spellIcon').innerHTML = icon(thunder ? 'thunderWave' : selected);
      $('spellName').textContent = game.art.spell;
      $('spell').title = game.art.guide;
      $('spell').setAttribute('aria-label', `绝技 · ${game.art.spell}`);
      $('divineIcon').innerHTML = icon(game.kind + 'Art');
      $('bonds').textContent = game.links.map(b => b.name).join(' · ');
      music.currentTime = 0;
      hud();
      view.draw(game, { aimX: 9, aimZ: 0 }, ready);
      loop();
    } catch (error) {
      console.error(error);
      if (run) lan.detach();
      show('error', `<h2 id="panelTitle">战场未能载入</h2><p class="copy">请用新版 Edge 或 Chrome 打开完整的试玩目录，并确认浏览器支持 WebGL。</p>${primary('home', '返回山门')}`);
    }
  }

  function back() {
    if (lan.back()) return;
    if (screen === 'waiting') return;
    if (screen === 'guide') { close(); return; }
    if (screen === 'result' || screen === 'error') { home(); return; }
    if (screen === 'choose') { pause(); return; }
    if (game.state === 'choose') { choices(); return; }
    close();
    loop();
  }

  function pick(index) {
    if (game.online) {
      if (!choosing && game.choices[index]) {
        choosing = true;
        lan.send({ type: 'pick', index, level: game.level });
      }
      return;
    }
    game.choose(index);
    $('bonds').textContent = game.links.map(b => b.name).join(' · ');
    close();
    loop();
  }

  function reroll() {
    if (game.online) {
      if (!choosing && game.rerolls) {
        choosing = true;
        lan.send({ type: 'reroll', level: game.level });
      }
    } else { game.offer(true); choices(); }
  }

  modal.addEventListener('cancel', e => { e.preventDefault(); back(); });
  panel.addEventListener('click', e => {
    const button = e.target.closest('button');
    if (!button) return;
    switch (button.dataset.act) {
      case 'ready': case 'startRoom': landscape(); break;
      case 'back': back(); break;
      case 'home': home(); break;
      case 'retry': start(null, game.practice); break;
      case 'pause': pause(); break;
      case 'reroll': reroll(); break;
      case 'pick': pick(Number(button.dataset.index)); break;
    }
  });

  function write(id, text) {
    const el = $(id);
    if (el.textContent !== String(text)) el.textContent = text;
  }
  function cooling(id, value, max) {
    const btn = $(id);
    btn.classList.toggle('cooling', value > 0);
    btn.style.setProperty('--left', value / max * 100 + '%');
    const label = btn.querySelector('b'), text = value ? value.toFixed(1) : '';
    if (label.textContent !== text) label.textContent = text;
  }

  function divineHud() {
    const { stage, player: p, divine: active } = game;
    const button = $('divine'), count = $('divineCount'), limit = divineLimit(stage);
    button.hidden = !limit || game.rise > 0 || !p.hp;
    if (button.hidden) return;
    const skill = form(), stock = limit - p.divineSpent;
    if ($('divineName').textContent !== skill.name || count.textContent !== String(stock)) {
      write('divineName', skill.name);
      write('divineCount', stock);
      count.hidden = limit === 1;
      button.title = `${skill.guide}每 ${game.divineTime} 秒恢复一次，最多 ${limit} 次。`;
      button.setAttribute('aria-label', `神通 · ${skill.name}，剩余 ${stock} 次`);
    }
    if (limit > 1) count.style.setProperty('--filled', (1 - p.divineCd / game.divineTime) * 100 + '%');
    // 有余量时只需等当前连招结束，角标单独显示下一格的回充进度。
    button.disabled = !stock || !!active;
    if (stock && active) {
      const gap = game.art.pulse;
      cooling('divine', active.tick + (active.left - 1) * gap, .5 + (active.index + active.left - 1) * gap);
    } else cooling('divine', stock ? 0 : p.divineCd, game.divineTime);
  }

  function mission() {
    const { stage, boss } = game;
    if (game.bosses.some(e => e.hp > 0 && e.haste > 0)) return '守关者加速 · 拉开距离';
    if (game.bosses.some(e => e.hp > 0 && e.rage)) return '狂暴 · 小心多轮弹幕';
    if (game.bosses.length > 1) return '镇天冲阵 · 司雷远攻';
    if (boss) return '红圈追身 · 橙圈封路';
    if (game.waveLeft <= 6) return `劫云将至 · ${waves[stage].guard}`;
    if (stage === 1) {
      const lit = game.seals.filter(s => s.progress === 1).length;
      return lit === 2 ? '两仪阵已成' : `踏入金阵回血 ${lit}/2`;
    }
    return ['拾取灵珠 · 妖潮后渡劫', '', '引妖离阵 · 避开红圈', '看准缺口 · 穿过雷墙',
      '神通可蓄两次 · 迎战妖君', '环雷留双隙 · 闪避穿行', '神通可蓄三次 · 叩开天门'][stage];
  }

  const guardTips = { spawn: '首领现身 · 无敌', shield: '首领无敌 · 躲避', reflectWarn: '反伤将至 · 收招', reflect: '反伤生效 · 停手' };
  let guardSpan = 0;
  function guardHud() {
    const phase = game.guardPhase;
    const left = phase ? Math.max(...game.bosses.map(e => e.hp > 0 ? e[phase] : 0)) : 0;
    if ((battle.dataset.guard || '') !== phase) {
      if (phase) battle.dataset.guard = phase;
      else delete battle.dataset.guard;
      $('mission').setAttribute('aria-live', phase ? 'assertive' : 'polite');
      // 御雷短盾和回天长盾共用同一提示，进度跟随战斗时钟而非播放时间。
      guardSpan = left;
      if (phase === 'shield') note(784, 659, .45, .11);
      else if (phase === 'reflectWarn') {
        note(660, 330, .21, .1, 'triangle');
        note(440, 220, .28, .1, 'triangle', .22);
      } else if (phase === 'reflect') note(220, 98, .4, .12, 'triangle');
    }
    let tip = phase ? guardTips[phase] : mission();
    if (phase === 'shield' && game.bosses.some(e => e.hp > 0 && !game.phaseOf(e))) {
      tip = game.bosses[0].shield ? '镇天无敌 · 攻司雷' : '司雷无敌 · 攻镇天';
    }
    write('mission', tip);
    write('guardClock', left ? (Math.ceil(left * 10 - 1e-9) / 10).toFixed(1) + ' 秒' : '');
    if (phase) {
      guardSpan = Math.max(guardSpan, left);
      $('guardFill').style.transform = `scaleX(${left / guardSpan})`;
    }
  }

  function hud() {
    const { player: p, stage, boss, time, waveLeft, rise } = game;
    const [first, second] = game.bosses, wave = waves[stage];
    const fraction = first ? first.hp / first.maxHp : waveLeft / wave.seconds;
    write('realm', realm());
    write('level', game.player.surge > 0 ? `雷涌 · ${game.player.surge.toFixed(1)} 秒` : `${game.art.name} · ${game.level} 级`);
    write('hp', `${p.hp} / ${p.maxHp}`);
    write('xp', `修为 ${game.xp} / ${game.need}`);
    $('hpFill').style.transform = `scaleX(${p.hp / p.maxHp})`;
    $('xpFill').style.transform = `scaleX(${Math.min(1, game.xp / game.need)})`;
    $('waveFill').style.transform = `scaleX(${fraction})`;
    $('wave').classList.toggle('boss', !!boss);
    $('wave').classList.toggle('dual', !!second);
    $('twinTrack').hidden = !second;
    const final = stage === waves.length - 1;
    write('waveName', second ? wave.twins[0] : (boss ? '渡劫 · ' : '') + chapter());
    write('time', !first ? clock(Math.ceil(waveLeft)) : first.hp ? Math.ceil(fraction * 100) + '%' : '已伏');
    if (second) {
      write('twinName', wave.twins[1]);
      write('twinHp', second.hp ? Math.ceil(second.hp / second.maxHp * 100) + '%' : '已伏');
      $('twinFill').style.transform = `scaleX(${second.hp / second.maxHp})`;
    }
    guardHud();
    write('elapsed', clock(time));
    write('kills', game.kills);
    if (time > toastEnd) write('toast', '');
    battle.classList.toggle('rising', rise > 0);
    $('ascension').hidden = !rise;
    if (rise) {
      $('ascension').style.animationDelay = `${rise / RISE - 1}s`;
      write('riseTitle', boss ? '飞升圆满' : '渡劫成功');
      write('reward', boss ? `${chapter()}已伏 · 白玉天门洞开` : `${game.realm} · ${reward()}`);
    }
    if (game.practice && $('practiceStages').dataset.stage !== String(stage)) {
      $('practiceStages').dataset.stage = stage;
      for (const button of $('practiceStages').children) button.setAttribute('aria-pressed', Number(button.value) === stage);
      write('practiceBoss', (final ? '决战' : '渡劫') + ' · ' + waves[stage].guard);
    }
    $('hurt').style.opacity = Math.max(p.hit * .56, p.hp < 26 ? .23 : 0);
    cooling('dash', p.dashCd, game.dashTime);
    cooling('spell', p.spellCd, game.spellTime);
    divineHud();
  }

  function controls() {
    const held = code => +keys.has(code);
    const mx = moveStick ? moveStick.x : held('KeyD') - held('KeyA');
    const mz = moveStick ? moveStick.y : held('KeyS') - held('KeyW');
    const ax = held('ArrowRight') - held('ArrowLeft'), az = held('ArrowDown') - held('ArrowUp');
    const len = Math.hypot(ax, az), p = game.player;
    const firing = mouseDown || tap || !!attackStick;
    const lock = firing || (cast && game.kind === 'thunder');
    const near = touch && lock && !touchAim && !cursor && !len ? game.scanTargets().target : null;
    const aim = len ? { aimX: ax / len * 9, aimZ: az / len * 9 } :
      near ? { aimX: near.x - p.x, aimZ: near.z - p.z } :
      cursor ? view.aimAt(cursor.x, cursor.y, p, rotated.matches) : touchAim || { aimX: p.ax * 9, aimZ: p.az * 9 };
    return { ...aim, mx, mz, fire: firing || len > 0, dash, cast, divine };
  }

  function onlineFrame(run) {
    if (run !== game) {
      select(run.kind);
      start(run);
      if (screen === 'error') return;
    }
    for (const event of run.events) {
      if (!event.id || event.id === run.me) notify(event.type, event.data);
      else view.notify(event.type, event.data, game, true);
    }
    let down = false;
    for (const hero of run.heroes) {
      if (hero.id === run.me) continue;
      const row = $('ally-' + hero.id), p = hero.player;
      const value = hero.gone ? '已离开' : p.hp ? `${p.hp}/${p.maxHp}` : '待救援';
      if (row.firstChild.textContent !== value) row.firstChild.textContent = value;
      row.lastChild.style.transform = `scaleX(${p.hp / p.maxHp})`;
      if (!hero.gone && !p.hp) down = true;
    }
    write('ready', run.countdown ? `同道集结 · ${run.countdown}` : !run.player.hp ? '已倒地 · 等待同伴救援' : down ? '靠近倒地同伴 1.5 秒可救援' : '');
    write('bonds', run.links.map(b => b.name).join(' · '));
    if (run.state === 'choose') {
      const key = `${run.level}:${run.rerolls}:${run.choices}`;
      if (key !== offerKey) { offerKey = key; hud(); choices(); }
      const left = Math.ceil(run.wait);
      if (run.choices.length) write('pickTimer', `${left} 秒后自动修习第一本`);
      else write('waitTimer', `尚有 ${run.heroes.filter(h => h.choices.length).length} 人在悟道 · ${left} 秒后继续`);
    } else if (screen === 'choose' || screen === 'waiting') {
      close(); loop();
    }
  }

  function draw(now) {
    if (!game || modal.open) return;
    const dt = 1 / 60;
    const input = controls();
    if (game.online) {
      if (lan.draw(input, now)) tap = dash = cast = divine = false;
      hud();
      view.draw(game, game.player.hp ? input : null, !!game.countdown);
      frame = requestAnimationFrame(draw);
      return;
    }
    if (ready && !game.rise && (assist.active || input.mx || input.mz || input.fire || dash || cast || divine)) {
      ready = false;
      write('ready', '');
    }
    const elapsed = Math.min(.1, (now - previous) / 1000);
    previous = now;
    const idle = ready && !game.rise;
    bank = idle ? 0 : bank + elapsed;
    game.visualDelta = idle ? (game.visualDelta || 0) + elapsed : 0;
    let action = assist.input(game, input);
    while (bank >= dt && game.state === 'fight') {
      game.step(dt, action);
      bank -= dt;
      tap = dash = cast = divine = input.dash = input.cast = input.divine = false;
      if (ready && !game.rise) break;
      // 同一渲染帧里也可能进入反伤预警，不能沿用上一拍的自动攻击。
      action = assist.input(game, input);
    }
    hud();
    view.draw(game, action, ready);
    if (game.state === 'choose') choices();
    else if (game.state !== 'fight') result();
    else frame = requestAnimationFrame(draw);
  }

  function loop() {
    audioStart();
    bank = 0;
    previous = performance.now();
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(draw);
  }

  // CSS 顺时针横置时，屏幕点 (x,y) 对应战场点 (y, 宽度-x)。按下与拖动必须用同一坐标系。
  function touchPoint(e) {
    return rotated.matches ? { x: e.clientY, y: battle.clientHeight - e.clientX } : { x: e.clientX, y: e.clientY };
  }
  function trackStick(stick, point) {
    const x = point.x - stick.ox, y = point.y - stick.oy, len = Math.hypot(x, y);
    const moving = stick === moveStick;
    const scale = len > (moving ? 3 : 6) ? 1 / Math.max(32, len) : 0;
    stick.x = x * scale;
    stick.y = y * scale;
    if (moving) {
      $('leftStick').firstElementChild.style.transform = `translate(${stick.x * 32}px,${stick.y * 32}px)`;
    } else {
      // 以右指按下点为原点，留出轻触容差，拖出后手动瞄准优先于近敌。
      touchAim = scale ? { aimX: x / len * 9, aimZ: y / len * 9 } : null;
      attack.style.setProperty('--aim', `translate(${stick.x * 23}%,${stick.y * 23}%)`);
    }
  }
  function press(id) {
    if (id === 'attack') tap = true;
    if (id === 'dash') dash = true;
    if (id === 'spell') cast = true;
    if (id === 'divine') divine = true;
  }
  const battle = $('battle');
  for (const event of ['contextmenu', 'dblclick', 'gesturestart']) {
    battle.addEventListener(event, e => e.preventDefault(), { passive: false });
  }
  // 部分手机浏览器仍会在连续 touchend 后智能放大。招式在按下时触发，不依赖合成 click。
  battle.addEventListener('touchend', e => {
    const button = e.target.closest('button');
    if (e.cancelable && (!button || button.classList.contains('ability'))) e.preventDefault();
  }, { passive: false });
  battle.addEventListener('pointerdown', e => {
    const button = e.target.closest('button');
    if (modal.open || (button && (!touch || !button.classList.contains('ability') || button.disabled || e.button !== 0))) return;
    e.preventDefault();
    if (button && button !== attack) { press(button.id); return; }
    if (button === attack || e.pointerType === 'touch') {
      const point = touchPoint(e), aiming = button === attack;
      if (aiming ? attackStick : moveStick || point.x >= battle.clientWidth / 2) return;
      battle.setPointerCapture(e.pointerId);
      const stick = { id: e.pointerId, ox: point.x, oy: point.y };
      if (aiming) {
        cursor = null;
        attackStick = stick;
        attack.classList.add('held');
        tap = true;
      } else {
        moveStick = stick;
        const el = $('leftStick');
        el.hidden = false;
        el.style.left = point.x + 'px'; el.style.top = point.y + 'px';
      }
      trackStick(stick, point);
    } else {
      battle.setPointerCapture(e.pointerId);
      cursor = { x: e.clientX, y: e.clientY };
      if (e.button === 0) mouseDown = tap = true;
      if (e.button === 2) cast = true;
    }
  });
  battle.addEventListener('pointermove', e => {
    if (e.pointerId === moveStick?.id) trackStick(moveStick, touchPoint(e));
    else if (e.pointerId === attackStick?.id) trackStick(attackStick, touchPoint(e));
    else if (e.pointerType === 'mouse' && !e.target.closest('button')) {
      cursor = { x: e.clientX, y: e.clientY };
      // 鼠标已有一键按下时，另一键的按下或松开只会产生 pointermove。
      if (e.button === 2 && (e.buttons & 2)) cast = true;
      if (e.button === 0) mouseDown = !!(e.buttons & 1);
    }
  });
  function release(e) {
    if (e.pointerType === 'mouse' && !(e.buttons & 1)) mouseDown = false;
    if (e.pointerId === moveStick?.id) {
      moveStick = null;
      $('leftStick').hidden = true;
    }
    if (e.pointerId === attackStick?.id) {
      attackStick = null;
      attack.classList.remove('held');
    }
  }
  battle.addEventListener('pointerup', release);
  battle.addEventListener('pointercancel', release);
  battle.addEventListener('lostpointercapture', release);
  rotated.addEventListener('change', clearInput);

  window.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const key = e.code, index = ['Digit1', 'Digit2', 'Digit3'].indexOf(key);
    if (modal.open) {
      if (screen === 'choose' && !e.repeat) {
        if (index >= 0) pick(index);
        else if (key === 'KeyR' && game.rerolls) reroll();
      }
      return;
    }
    if (key === 'KeyM' && !e.repeat) toggleSound();
    if (!game) {
      if (index >= 0) select(Object.keys(arts)[index]);
      if (key === 'Enter' && !e.repeat && e.target === document.body) start();
      return;
    }
    if (key === 'KeyG' || key === 'KeyH') {
      if (!e.repeat) toggleAssist(key === 'KeyG' ? 'attack' : 'dodge');
      return;
    }
    if (['Space', 'Escape', 'KeyE', 'KeyF', 'KeyP', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(key)) e.preventDefault();
    if ((key === 'Escape' || key === 'KeyP') && !e.repeat) { pause(); return; }
    keys.add(key);
    if (!e.repeat && key === 'Space') dash = true;
    if (!e.repeat && key === 'KeyE') cast = true;
    if (!e.repeat && key === 'KeyF' && !$('divine').hidden && !$('divine').disabled) divine = true;
  });
  window.addEventListener('keyup', e => keys.delete(e.code));
  window.addEventListener('blur', () => {
    clearInput();
    if (game?.online) lan.send({ type: 'input' });
    else if (game && !modal.open && !ready) pause();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && game && !game.online && !modal.open) pause();
  });
  window.addEventListener('resize', () => {
    if (!game || !view) return;
    view.resize();
    view.draw(game, controls(), ready);
  });

  $('paths').innerHTML = Object.entries(arts).map(([key, art]) =>
    `<button class="path" data-kind="${key}" title="${art.shot} · ${art.guide}"><span class="coin">${icon(key)}</span>${art.name}</button>`).join('');
  for (const b of $('paths').children) b.onclick = () => select(b.dataset.kind);
  $('guide').onclick = guide;
  $('start').onclick = () => start();
  $('practice').onclick = () => { expandPractice(true); start(null, { stage: selected === 'thunder' ? 2 : 1 }); };
  $('practiceToggle').onclick = () => expandPractice($('practicePanel').hidden);
  $('practiceStages').innerHTML = waves.slice(1).map((wave, i) =>
    `<button value="${i + 1}">${wave.realm}</button>`).join('');
  for (const b of $('practiceStages').children) b.onclick = () => start(null, { stage: Number(b.value) });
  $('practiceBoss').onclick = () => start(null, { stage: game.stage, duel: true });
  $('exitPractice').onclick = home;
  $('hard').onclick = () => { hard = !hard; refreshMenu(); };
  $('pause').onclick = $('build').onclick = pause;
  for (const [mode, button] of Object.entries(assistButtons)) button.onclick = () => toggleAssist(mode);
  for (const button of battle.querySelectorAll('.ability')) {
    button.onclick = e => { if (!touch || !e.detail) press(button.id); };
  }
  $('sound').onclick = toggleSound;
  $('full').hidden = !document.fullscreenEnabled;
  $('full').onclick = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
  document.addEventListener('fullscreenchange', () => {
    $('full').innerHTML = icon(document.fullscreenElement ? 'exit' : 'full');
    $('full').title = document.fullscreenElement ? '退出全屏' : '全屏';
    $('full').setAttribute('aria-label', $('full').title);
  });
  for (let i = 0; i < 16; i++) {
    const leaf = document.createElement('i');
    leaf.style.cssText = `left:${42 + Math.random() * 77}%;--size:${7 + Math.random() * 12}px;--duration:${10 + Math.random() * 14}s;animation-delay:${-i * 2}s`;
    $('leaves').append(leaf);
  }
  select(selected);
  refreshMenu();
  soundIcon();
  const lan = YunLan({ show, close, home, icon, primary, action, closeButton, clock, select,
    selected: () => selected, screen: () => screen, onFrame: onlineFrame,
    onFinish(run) {
      onlineFrame(run);
      write('ready', '');
      hud();
      view.draw(run, null, false);
      chime(run.state === 'won' ? [392, 523, 659, 784, 1046] : [392, 330, 262, 196]);
    }
  });
})();
