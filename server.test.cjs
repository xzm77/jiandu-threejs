'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { setImmediate: yieldIO, setTimeout: wait } = require('node:timers/promises');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { tmpdir } = require('node:os');
const { createHost } = require('./server.cjs');
const { Scores } = require('./scores.cjs');
const { Team } = require('./team.cjs');
const { waves, RISE, DIVINE_CD } = globalThis.YunTrial;

async function fixture(t) {
  let seed = 41;
  const host = createHost({ automatic: false, random: () => ((seed = Math.imul(seed, 48271) >>> 0) / 4294967296) });
  host.server.listen(0, '127.0.0.1');
  await once(host.server, 'listening');
  const base = `http://127.0.0.1:${host.server.address().port}`;
  t.after(() => { host.close(); });
  const connect = async () => {
    const ws = new WebSocket(base.replace('http:', 'ws:') + '/coop');
    const inbox = [];
    ws.onmessage = e => inbox.push(JSON.parse(e.data));
    await once(ws, 'open');
    return {
      ws, inbox,
      send: x => ws.send(JSON.stringify(x)),
      async next(type, match = () => true) {
        const end = Date.now() + 2500;
        do {
          const i = inbox.findIndex(m => m.type === type && match(m));
          if (i >= 0) return inbox.splice(i, 1)[0];
          await wait(3);
        } while (Date.now() < end);
        assert.fail(`未收到 ${type}，当前消息：${inbox.map(m => m.type).slice(-5)}`);
      }
    };
  };
  async function advance(count) {
    for (let i = 1; i <= count; i++) {
      host.tick();
      if (i % 12 === 0) await yieldIO();
    }
    await yieldIO();
  }
  return { base, connect, advance };
}

test('静态资源白名单、来源限制与未开战的空天榜', async t => {
  const { base } = await fixture(t);
  assert.equal(await (await fetch(base + '/api/status')).text(), 'JianDuYunGuan-LAN-1');
  assert.match(await (await fetch(base + '/?room=123456')).text(), /多人历练/);
  assert.equal((await fetch(base + '/server.cjs')).status, 404);
  assert.equal((await fetch(base + '/api/board', { headers: { Origin: 'http://other.test' } })).status, 403);
  assert.deepEqual(await (await fetch(base + '/api/board')).json(), []);
});

test('四人准备、流派与房主权限、满员拒绝、离开后移交房主', async t => {
  const { connect } = await fixture(t);
  const host = await connect();
  host.send({ type: 'create', name: '<script>', kind: 'sword' });
  assert.match((await host.next('error')).message, /道号/);
  host.send({ type: 'create', name: '甲', kind: 'sword' });
  const { code } = await host.next('room');
  assert.match(code, /^\d{6}$/);
  const party = [];
  for (const name of ['乙','丙','丁']) {
    const p = await connect();
    p.send({ type: 'join', code, name, kind: 'fire' });
    party.push(p);
    assert.equal((await p.next('room')).members.length, party.length + 1);
  }
  const overflow = await connect();
  overflow.send({ type: 'join', code, name: '戊', kind: 'fire' });
  assert.match((await overflow.next('error')).message, /席位/);
  party[0].send({ type: 'start' });
  assert.match((await party[0].next('error')).message, /房主/);
  host.send({ type: 'start' });
  assert.match((await host.next('error')).message, /准备/);
  for (const p of party) p.send({ type: 'ready', ready: true });
  await host.next('room', r => r.members.length === 4 && r.members.every(p => p.ready));
  host.ws.close();
  const moved = await party[0].next('room', r => r.members[0].id === r.me);
  assert.equal(moved.members[0].name, '乙');
  party[0].send({ type: 'start' });
  assert.equal((await party[2].next('frame')).heroes.length, 3);
});

test('匹配队友共享同一战场，只接受操作；团灭记一次榜，原房可再开', async t => {
  const { base, connect, advance } = await fixture(t);
  const a = await connect(), b = await connect();
  a.send({ type: 'match', name: '松', kind: 'sword' });
  const { code } = await a.next('room');
  b.send({ type: 'match', name: '月', kind: 'thunder' });
  assert.equal((await b.next('room')).code, code);
  b.send({ type: 'ready', ready: true });
  await a.next('room', r => r.members.length === 2 && r.members[1].ready);
  a.send({ type: 'start' });
  const start = await a.next('frame');
  assert.deepEqual(start, await b.next('frame'));
  assert.equal(start.countdown, 3);
  assert.equal(start.waveLeft, waves[0].seconds);
  assert.equal(start.rise, 0);
  assert.ok(start.enemies.every(e => e.shield === 0 && e.haste === 0));
  assert.ok(start.heroes.every(h => h.divine === null && h.player.divineCd === 0));
  await advance(180);
  await a.next('frame', f => f.countdown === 0);
  a.send({ type: 'input', mx: 1, hp: 999999, kills: 999999, fire: true, aimZ: 1 });
  b.send({ type: 'score', kills: 999999, state: 'won' });
  await wait(15);
  await advance(12);
  const moving = await b.next('frame', f => f.time > .15);
  assert.ok(moving.waveLeft < start.waveLeft);
  assert.ok(moving.heroes[0].player.x > start.heroes[0].player.x);
  assert.equal(moving.heroes[0].player.hp, 110);
  assert.equal(moving.heroes[1].player.x, start.heroes[1].player.x);
  const late = await connect();
  late.send({ type: 'join', name: '星', code, kind: 'fire' });
  assert.match((await late.next('error')).message, /已开始/);
  await advance(60 * 80);
  const end = await a.next('frame', f => f.state === 'lost');
  assert.deepEqual(end, await b.next('frame', f => f.state === 'lost'));
  const board = await (await fetch(base + '/api/board?size=2')).json();
  assert.equal(board.length, 1);
  assert.equal(board[0].id, end.scoreId);
  assert.equal(board[0].kills, end.kills);
  assert.equal(board[0].stage, end.stage);
  assert.ok(end.kills < 999999);
  assert.equal(board[0].won, false);
  a.inbox.length = 0;
  b.send({ type: 'ready', ready: true });
  await a.next('room', r => r.members[1].ready);
  a.send({ type: 'start' });
  assert.equal((await a.next('frame', f => f.time === 0 && f.countdown === 3)).heroes[0].player.hp, 110);
});

test('主机逐帧合并并消费神通，金丹前不施放，渡劫末尾的操作不带入下一境', async t => {
  const { connect, advance } = await fixture(t);
  const a = await connect();
  a.send({ type: 'create', name: '云', kind: 'sword' });
  const { me } = await a.next('room');
  a.send({ type: 'start' });
  await a.next('frame');
  await advance(180);
  await a.next('frame', f => !f.countdown);

  // 在真实判定前记录单帧按键，避免冷却掩盖重复投递。
  const presses = [], act = Team.prototype.act;
  let team;
  t.mock.method(Team.prototype, 'act', function (dt, inputs) {
    team = this;
    if (inputs.get(me).divine) presses.push(this.stage);
    return act.call(this, dt, inputs);
  });
  a.send({ type: 'input', stage: 4, divineSpent: -1, divine: true });
  await wait(10);
  await advance(3);
  const early = await a.next('frame', f => f.time > 0);
  assert.deepEqual(presses, [0]);
  assert.equal(early.heroes[0].divine, null);
  assert.equal(early.heroes[0].player.divineCd, 0);

  // 单独覆盖渡劫最后几帧的网络边界；完整的七关路线见 team.test.cjs。
  team.beginWave(1);
  team.ascend();
  await advance(Math.round(RISE * 60) - 3);
  const rising = await a.next('frame', f => f.rise > 0 && f.rise < .1);
  const press = { type: 'input', mx: 1, fire: true, dash: true, cast: true, divine: true };
  a.send(press);
  await wait(10);
  await advance(9);
  const ready = await a.next('frame', f => !f.rise && f.time > rising.time + .1);
  assert.equal(ready.stage, 2);
  assert.equal(ready.heroes[0].player.x, rising.heroes[0].player.x);
  assert.equal(ready.heroes[0].player.spellCd, 0);
  assert.equal(ready.heroes[0].player.divineCd, 0);
  assert.deepEqual(presses, [0]);

  a.send(press);
  a.send({ type: 'input', mx: -1, dash: false, cast: false, divine: false });
  await wait(10);
  await advance(3);
  const used = await a.next('frame', f => f.events.some(e => e.type === 'invoke' && e.id === me));
  const { player, divine } = used.heroes[0];
  assert.deepEqual(presses, [0, 2]);
  assert.equal(player.divineSpent, 1);
  assert.ok(player.x < ready.heroes[0].player.x && player.dashCd > 0 && player.spellCd > 0);
  assert.ok(divine && player.divineCd > 0 && player.divineCd <= DIVINE_CD);
});

test('双人同级悟道分别选牌，过期输入无效，等待时战斗计时冻结', async t => {
  const { connect, advance } = await fixture(t);
  const a = await connect(), b = await connect();
  a.send({ type: 'create', name: '雷', kind: 'thunder' });
  const { code } = await a.next('room');
  b.send({ type: 'join', name: '火', kind: 'fire', code });
  await b.next('room');
  b.send({ type: 'ready', ready: true });
  await a.next('room', r => r.members.length === 2 && r.members[1].ready);
  a.send({ type: 'start' });
  await a.next('frame');
  await advance(180 + 60 * 6);
  // 雷修在右侧出生，朝队友方向贯穿两人之间的妖群。
  a.send({ type: 'input', cast: true, aimX: -4, aimZ: 0 });
  await wait(10);
  await advance(120);
  const wave = await a.next('frame', f => f.events.some(e => e.type === 'beam'));
  assert.equal(wave.events.find(e => e.type === 'beam').data.ax, -1);
  const turn = await b.next('frame', f => f.state === 'choose');
  assert.ok(turn.heroes.every(h => h.choices.length === 3));
  assert.deepEqual(turn.heroes.map(h => h.choices[0]), ['charge', 'ward']);
  a.send({ type: 'reroll', level: turn.level });
  b.send({ type: 'pick', index: 2, level: turn.level - 1 });
  await wait(10);
  await advance(6);
  const redraw = await a.next('frame', f => f.heroes[0].rerolls === 1);
  assert.equal(redraw.time, turn.time);
  assert.deepEqual(redraw.heroes[1].choices, turn.heroes[1].choices);
  a.send({ type: 'pick', index: 0, level: turn.level });
  b.send({ type: 'pick', index: 2, level: turn.level });
  await wait(10);
  await advance(6);
  const next = await a.next('frame', f => f.time > turn.time);
  for (const [i, key] of [redraw.heroes[0].choices[0], turn.heroes[1].choices[2]].entries()) {
    assert.equal(next.heroes[i].ranks[key], turn.heroes[i].ranks[key] + 1);
  }
});

test('天榜 SQLite 关闭重开后仍可按周、队伍、战果和个人伤害筛选', () => {
  const file = path.join(tmpdir(), `yun-test-${randomUUID()}.sqlite`);
  let db = new Scores(file);
  try {
    const hero = { name: '测试', kind: 'sword', kills: 9, damage: 1200, saves: 1, gone: false };
    db.record({ state: 'won', time: 121, stage: 3, kills: 9, heroes: [hero] });
    db.record({ state: 'lost', time: 95, stage: 2, kills: 12, heroes: [hero, { ...hero, damage: 1500 }] });
    db.record({ state: 'lost', time: 310, stage: 4, kills: 9, heroes: [hero] });
    db.close();
    db = new Scores(file);
    const list = query => db.list(new URLSearchParams(query));
    assert.equal(list('mode=hunt')[0].kills, 12);
    assert.equal(list('mode=clear&week=1').length, 1);
    assert.equal(list('mode=clear&size=2').length, 0);
    assert.equal(list('mode=power&size=2')[0].star, 1);
    assert.deepEqual(list('mode=recent').map(r => r.stage).sort(), [2, 3, 4]);
  } finally {
    db.close();
    fs.unlinkSync(file);
  }
});
