'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { Team } = require('./team.cjs');
const duelInput = require('./duel-pilot.cjs');
const { waves, RISE, DIVINE_CD, divineLimit } = globalThis.YunTrial;
const dt = 1 / 60;

function party(n = 2) {
  let seed = 42;
  const members = ['sword', 'thunder', 'fire', 'sword'].slice(0, n)
    .map((kind, i) => ({ kind, id: String(i), name: '同道' + i }));
  return new Team(members, { random: () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296) });
}

test('同队雷修独立叠印、引爆和同步，守关者回天清除所有人的印记', () => {
  const team = new Team(['1', '2'].map(id => ({ id, name: '同道' + id, kind: 'thunder' })));
  team.beginTrial();
  const [a, b] = team.heroes, boss = team.boss;
  boss.spawn = 0;
  const inputs = new Map([a, b].map(h => [h.id, { fire: true, aimX: boss.x - h.player.x, aimZ: boss.z - h.player.z }]));
  team.step(dt, inputs);
  inputs.delete(b.id);
  for (let i = 0; i < 16; i++) team.step(dt, inputs);
  const before = team.snapshot().enemies[0];
  for (let i = 0; i < 16; i++) team.step(dt, inputs);
  assert.equal(a.marksOn(before), 2);
  assert.equal(a.marksOn(boss), 0);
  assert.equal(b.marksOn(boss), 1);
  a.hit(boss, boss.hp);
  assert.equal(b.marksOn(team.snapshot().enemies[0]), 0);
});

test('组队快照用敌人编号同步雷链，松手断链，雷光波只同步一次出手方向', () => {
  const team = party(), h = team.heroes[1];
  team.beginWave(2);
  const enemies = [3, 6, 10].map(x => team.spawn('brute', { x, z: 0 }));
  team.step(dt, new Map([[h.id, { fire: true, aimX: 4.8, aimZ: 0, cast: true }]]));
  const hero = team.snapshot().heroes[1];
  assert.deepEqual(hero.tether, enemies.map(e => e.id));
  assert.equal(hero.shots.length, 0);
  assert.equal(hero.spell.ax, 1);
  for (let i = 0; i < 8; i++) team.step(dt);
  const frame = team.snapshot();
  assert.equal(frame.heroes[1].tether, undefined);
  assert.equal(frame.heroes[1].spell, null);
  assert.deepEqual(frame.events.filter(e => e.type === 'beam').map(e => [e.id, e.data.ax, e.data.az]), [[h.id, 1, 0]]);
  assert.deepEqual(team.snapshot().events, []);
});

test('队伍规模影响敌人数量和血量；独立走位、合击和特效只结算一次', () => {
  const duo = party(), four = party(4);
  assert.ok(four.enemies.length > duo.enemies.length && four.enemies[0].hp > duo.enemies[0].hp);
  duo.step(dt, new Map([['0', { mx: 1, dash: true, cast: true }], ['1', { cast: true }]]));
  const f = duo.snapshot();
  assert.ok(f.heroes[0].player.dashCd > 0 && !f.heroes[1].player.dashCd);
  assert.equal(f.events.filter(e => e.type === 'combo').length, 1);
  assert.equal(f.heroes.reduce((n, h) => n + h.kills, 0), f.kills);
  assert.deepEqual(duo.snapshot().events, []);
  assert.doesNotMatch(JSON.stringify(f), /"touched"/);
});

test('劫雷快照区分三种落点，小妖加持生效后仍显式同步归零', () => {
  const run = party(), enemy = run.enemies[0];
  for (const boon of ['', 'haste', 'shield']) run.rift(enemy, 1, dt, boon);
  const start = run.snapshot();
  assert.equal(start.waveLeft, waves[0].seconds);
  assert.equal(start.rise, 0);
  assert.deepEqual(start.rifts.map(r => r.boon), ['', 'haste', 'shield']);
  assert.ok(start.enemies.every(e => e.haste === 0 && e.shield === 0));
  run.step(dt);
  const buffed = run.snapshot().enemies.find(e => e.id === enemy.id);
  assert.ok(buffed.haste > 0 && buffed.shield > 0);
  for (let i = 0; i < 60 * 4; i++) run.step(dt);
  const expired = run.snapshot().enemies.find(e => e.id === enemy.id);
  assert.equal(expired.haste, 0);
  assert.equal(expired.shield, 0);
});

test('联机反伤按攻击者独立结算，预警和反伤显式归零，回天只全队广播一次', () => {
  const run = party(3), [a, b, c] = run.heroes;
  run.random = () => .5;
  run.beginWave(1);
  run.beginTrial();
  const e = run.boss;
  e.spawn = 0;
  e.guardCd = dt;
  run.moveFoes(dt);
  const cue = run.snapshot().enemies[0];
  assert.deepEqual([cue.reflectWarn, cue.reflect], [1.2, 0]);
  for (let i = 0; i < 72; i++) run.moveFoes(dt);
  a.hit(e, 40);
  a.hit(e, 40);
  b.hit(e, 40);
  const mirrored = run.snapshot();
  assert.deepEqual([mirrored.enemies[0].reflectWarn, mirrored.enemies[0].reflect], [0, 5]);
  assert.deepEqual(mirrored.heroes.map(h => h.player.hp), [100, 100, 110]);
  assert.deepEqual(mirrored.events.filter(f => f.data.reflected).map(f => f.id), [a.id, b.id]);
  run.time += .8;
  a.player.hp = 1;
  a.hit(e, 40);
  assert.equal(a.player.hp, 0);
  assert.equal(run.state, 'fight');
  c.hit(e, 1e6);
  b.hit(e, 1e6);
  const healed = run.snapshot();
  assert.deepEqual(healed.events.filter(f => f.type === 'rage').map(f => [f.id, f.data.gain]), [[null, e.maxHp * .3]]);
  const ward = healed.enemies[0];
  assert.deepEqual([ward.shield, ward.reflectWarn, ward.reflect], [4, 0, 0]);
  assert.equal(ward.hp, ward.maxHp * .8);
  run.depart(a.id);
  assert.equal(e.hp, e.maxHp * .8);
  run.moveFoes(4);
  c.hit(e, 1e6);
  assert.equal(e.hp, 0);
  assert.ok(!run.snapshot().events.some(f => f.type === 'rage'));
});

test('多人追身雷逐个点名，封路雷共享空地，快照能区分预警和落地残电', () => {
  const run = party(4);
  run.beginWave(4);
  run.beginTrial();
  run.heroes[3].hurt(999);
  run.storm();
  const warning = run.snapshot();
  assert.equal(warning.rifts.filter(r => !r.zone).length, 3);
  const zones = warning.rifts.filter(r => r.zone);
  assert.equal(zones.length, 2);
  assert.ok(zones.every(r => r.left > 0 && warning.heroes.every(({ player: p }) =>
    Math.hypot(p.x - r.x, p.z - r.z) > r.radius)));
  run.stormCd = 10;
  for (let i = 0; i < 76; i++) run.waves(dt);
  const landed = run.snapshot();
  assert.equal(landed.rifts.length, zones.length);
  assert.ok(landed.rifts.every(r => r.left < 0 && r.left + r.zone > 0));
  assert.equal(landed.events.filter(e => e.type === 'strike' && e.data.zone).length, zones.length);
  run.ascend();
  assert.deepEqual(run.snapshot().rifts, []);
});

test('化神神通独立判定、同步与冷却，倒地中止未完成的神通', () => {
  const run = party(), [a, b] = run.heroes;
  const inputs = new Map([[b.id, { divine: true }]]);
  run.step(dt, inputs);
  assert.equal(b.player.divineCd, 0);
  assert.equal(b.divine, null);
  run.beginWave(4);
  run.step(dt, inputs);
  const cast = run.snapshot();
  assert.deepEqual(cast.events.filter(e => e.type === 'invoke').map(e => e.id), [b.id]);
  assert.equal(cast.heroes[0].divine, null);
  assert.equal(cast.heroes[0].player.divineCd, 0);
  assert.equal(cast.heroes[0].player.divineSpent, 0);
  assert.equal(cast.heroes[1].player.divineCd, DIVINE_CD);
  assert.equal(cast.heroes[1].player.divineSpent, 1);
  assert.deepEqual(cast.heroes[1].divine, b.divine);
  assert.notEqual(cast.heroes[1].divine, b.divine);
  for (let i = 0; i < 29; i++) run.step(dt, inputs);
  const next = run.snapshot();
  assert.ok(next.events.some(e => e.type === 'smite' && e.id === b.id));
  assert.ok(!next.events.some(e => e.type === 'invoke'));
  assert.equal(next.heroes[1].divine, null);
  run.step(dt, inputs);
  assert.ok(b.divine);
  // 雷修第二次出手会重新获得 0.55 秒护体；此处单独验证倒地中断。
  b.player.invul = 0;
  b.hurt(999);
  assert.equal(run.snapshot().heroes[1].divine, null);
  assert.ok(a.player.hp && !b.player.hp);
});

test('联机突破与双次神通：各自消耗，快照记录施法时的境界和连击', () => {
  const run = party(), [a, b] = run.heroes;
  run.beginWave(3);
  a.invoke();
  assert.equal(a.divine.left, 2);
  run.ascend();
  const after = run.snapshot();
  assert.equal(after.events.find(e => e.type === 'invoke').data.stage, 3);
  assert.equal(after.stage, 4);
  assert.ok(after.heroes.every(h => !h.divine && !h.player.divineCd && !h.player.divineSpent));
  while (run.rise) run.step(dt);
  const key = new Map([[a.id, { divine: true }]]);
  run.step(dt, key);
  for (let i = 0; i < 119; i++) run.step(dt);
  run.step(dt, key);
  const frame = run.snapshot();
  assert.deepEqual(frame.heroes.map(h => h.player.divineSpent), [2, 0]);
  assert.equal(frame.events.filter(e => e.type === 'invoke').length, 2);
  assert.deepEqual(frame.events.filter(e => e.type === 'smite').map(e => e.data.index), [0, 1, 2]);
  assert.equal(b.divine, null);
});

test('队友倒地可救起，救援中断清零，离场不可复活，最后一人倒地才失败', () => {
  const duo = party(), [a, b] = duo.heroes;
  a.hurt(999);
  assert.equal(duo.state, 'fight');
  b.player.x = a.player.x;
  for (let i = 0; i < 45; i++) duo.step(dt);
  assert.ok(Math.abs(a.rescue - .5) < .001);
  b.player.x = -4;
  duo.step(dt);
  assert.equal(a.rescue, 0);
  b.player.x = a.player.x;
  for (let i = 0; i < 90; i++) duo.step(dt);
  assert.equal(a.player.hp, 44);
  assert.equal(b.saves, 1);
  duo.depart(a.id);
  assert.ok(a.gone && !a.player.hp);
  b.hurt(999);
  assert.equal(duo.state, 'lost');
});

test('渡劫清除未完成的救援与合击，只复活在队成员；演出计时但不行动', () => {
  const run = party(3), [a, b, c] = run.heroes;
  run.depart(c.id);
  a.hurt(999);
  b.player.x = a.player.x;
  run.step(dt, new Map([[b.id, { cast: true }]]));
  assert.ok(a.rescue > 0 && run.lastCast.hero === b);
  run.ascend();
  const start = run.snapshot();
  assert.equal(run.lastCast, null);
  assert.equal(start.rise, RISE);
  assert.equal(start.waveLeft, waves[1].seconds);
  for (const { player, rescue } of start.heroes.slice(0, 2)) {
    assert.equal(rescue, 0);
    assert.equal(player.hp, player.maxHp);
    assert.equal(player.spellCd, 0);
  }
  assert.ok(start.heroes[2].gone && !start.heroes[2].player.hp);
  run.step(dt, new Map([[a.id, { mx: 1, fire: true, dash: true, cast: true, divine: true }]]));
  const during = run.snapshot();
  assert.equal(during.state, 'fight');
  assert.ok(during.time > start.time && during.rise < start.rise);
  assert.equal(during.waveLeft, start.waveLeft);
  assert.deepEqual(during.heroes, start.heroes);
});

test('共享修为，悟道冻结至 10 秒自动选牌，离开者不会卡住全队', () => {
  const run = party(), [a, b] = run.heroes;
  run.xp = run.need;
  run.step(dt);
  assert.ok(run.choose(a.id, 1));
  const key = b.choices[0], rank = b.ranks[key];
  for (let i = 0; i < 600; i++) run.step(dt);
  assert.equal(run.time, dt);
  assert.equal(b.ranks[key], rank + 1);
  assert.equal(run.state, 'fight');
  run.xp = run.need;
  run.step(dt);
  run.choose(a.id, 0);
  run.depart(b.id);
  assert.equal(run.state, 'fight');
});

test('同级悟道发各自流派的本命牌，飞升后招式、金身和护体剑分别同步', () => {
  const run = party(3);
  run.xp = run.need;
  run.step(dt);
  const choices = run.snapshot().heroes;
  assert.deepEqual(choices.map(h => h.choices[0]), ['wheel', 'charge', 'ward']);
  for (const h of choices) run.choose(h.id, 0);
  run.beginWave(6);
  run.step(dt, new Map(choices.map(h => [h.id, { cast: true, divine: true }])));
  const frame = run.snapshot();
  assert.deepEqual(frame.heroes.map(h => h.player.ward), [0, 0, 1.5]);
  assert.deepEqual(frame.heroes.map(h => h.orbit.length), [2, 0, 0]);
  assert.deepEqual(frame.heroes.map(h => h.divine.left), [5, 1, 11]);
  assert.equal(frame.heroes[1].divine.surge, true);
  assert.equal(Object.assign(Object.create(YunTrial.Trial.prototype), frame).need, run.need);
});

test('联机飞升恢复不复活倒地者，双帝血条按序同步，击败一尊不影响另一尊和队伍状态', () => {
  const run = party(), [a, b] = run.heroes;
  run.beginWave(6);
  run.spawnCd = run.stormCd = 99;
  a.player.hp = 50;
  b.hurt(999);
  for (let i = 0; i < 180; i++) run.step(dt);
  assert.equal(a.player.hp, 61);
  assert.equal(b.player.hp, 0);
  run.beginTrial();
  const [left, right] = run.bosses;
  left.spawn = right.spawn = 0;
  a.hit(left, 1e6);
  left.shield = 0;
  a.hit(left, 1e6);
  run.step(dt, new Map([[a.id, { dash: true, cast: true, divine: true }]]));
  const frame = run.snapshot(), p = frame.heroes[0].player;
  assert.deepEqual([p.dashCd, p.spellCd, p.divineCd], [.5, 6.5, 10]);
  assert.deepEqual(frame.enemies.map(e => [e.id, e.hp]), [[left.id, 0], [right.id, right.maxHp]]);
  assert.equal(frame.rise, 0);
  assert.equal(frame.heroes[1].player.hp, 0);
});

// 每 100 ms 做一次操作选择；全程只走位、瞄准、施法、选牌，不改波次、怪物、时间、血量或伤害。
for (const count of [2, 4]) test(`${count} 人从炼气至飞升并击败天门双帝`, t => {
  const run = party(count), inputs = new Map(), trials = [], stages = [], fights = [], invokes = [];
  let trialStart;
  const want = ['split','glyph','charge','power','haste','blast','chain','wheel','ward','peal','crit','body'];
  for (let tick = 0; tick < 60 * 720; tick++) {
    if (run.state === 'choose') {
      for (const h of run.heroes) {
        const key = want.find(k => h.choices.includes(k));
        run.choose(h.id, key ? h.choices.indexOf(key) : 0);
      }
    }
    if (run.state !== 'fight') break;
    if (run.rise > 0) inputs.clear();
    else if (tick % 6 === 0) {
      for (const [i, h] of run.heroes.entries()) {
        const p = h.player, d = e => Math.hypot(e.x - p.x, e.z - p.z);
        if (!p.hp) { inputs.delete(h.id); continue; }
        if (run.boss) { inputs.set(h.id, duelInput(run, h)); continue; }
        const aim = run.enemies.slice().sort((a, b) => d(a) - d(b))[0];
        const a = run.time * .73 + i * .22, dx = Math.cos(a) * 8 - p.x, dz = Math.sin(a) * 8 - p.z;
        const n = Math.max(1, Math.hypot(dx, dz));
        inputs.set(h.id, { mx: dx / n, mz: dz / n, fire: !!aim, aimX: aim ? aim.x - p.x : 0,
          aimZ: aim ? aim.z - p.z : 0, cast: !p.spellCd && aim?.spawn <= 0 && d(aim) < 9,
          divine: !h.divine && p.divineSpent < divineLimit(run.stage) && aim?.spawn <= 0 });
      }
    }
    run.step(dt, inputs);
    for (const input of inputs.values()) input.dash = input.cast = input.divine = false;
    if (tick % 3 !== 0 && run.state === 'fight') continue;
    const frame = run.snapshot();
    for (const { type, id, data } of frame.events) {
      if (type === 'trial') {
        trials.push(data.stage);
        trialStart = frame.time;
        assert.equal(frame.waveLeft, 0);
        assert.ok(frame.enemies.some(e => e.kind === 'boss' && e.hp > 0 && e.shield === 0 && e.haste === 0));
      } else if (type === 'kill' && data.kind === 'boss') {
        fights.push((frame.time - trialStart).toFixed(1));
      } else if (type === 'ascend') {
        assert.equal(frame.state, 'fight');
        assert.ok(frame.rise > 0);
        const boss = frame.enemies.find(e => e.kind === 'boss');
        if (data.final) assert.equal(boss.hp, 0);
        else assert.equal(boss, undefined);
      } else if (type === 'stage') stages.push(data.stage);
      else if (type === 'invoke') {
        assert.ok(data.stage >= 2 && data.stage <= frame.stage);
        invokes.push(id);
      }
    }
  }
  t.diagnostic(`${run.state} · ${run.time.toFixed(1)} 秒 · Lv.${run.level} · 击败 ${run.kills} · 守关战 ${fights.join('/')} 秒 · 神通 ${invokes.length} 次 · 救援 ${run.heroes.reduce((n, h) => n + h.saves, 0)} 次`);
  if (run.state !== 'won') t.diagnostic(`${run.realm} · 守关者 ${run.boss?.hp} · ${run.guardPhase}`);
  assert.deepEqual(trials, [0, 1, 2, 3, 4, 5, 6]);
  assert.deepEqual(stages, [1, 2, 3, 4, 5, 6]);
  assert.equal(fights.length, 8);
  assert.equal(new Set(invokes).size, count);
  assert.equal(run.state, 'won');
  assert.equal(run.rise, 0);
  assert.ok(run.time >= 460 && run.time <= 720);
  assert.ok(run.boss.rage && run.boss.hp <= 0);
  assert.equal(run.kills, run.heroes.reduce((sum, h) => sum + h.slain, 0));
});
