'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
require('./trial.js');
const duelInput = require('./duel-pilot.cjs');
const { Trial, RADIUS, RISE, DIVINE_CD, waves, arts, divineLimit } = YunTrial;

function seeded(seed) {
  return () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
}

const dt = 1 / 60;
test('主攻只服从输入方向，闪避有冷却，不能走出擂台', () => {
  const run = new Trial('sword');
  run.step(dt);
  assert.equal(run.shots.length, 0);
  run.step(dt, { fire: true, aimX: -4, aimZ: 3 });
  assert.ok(Math.abs(run.shots[0].ax + .8) < 1e-8);
  run.step(dt, { dash: true, mx: 1 });
  const cd = run.player.dashCd;
  run.hurt(12);
  assert.equal(run.player.hp, run.player.maxHp);
  for (let i = 0; i < 120; i++) run.step(dt, { dash: true, mx: 1 });
  assert.ok(run.player.dashCd < cd);
  assert.ok(run.player.x <= RADIUS - run.player.r);
});

test('升级暂停计时；每次三选一且不重复，重抽和连携生效', () => {
  const run = new Trial('sword', { random: seeded(2) });
  run.xp = run.need;
  run.step(dt);
  assert.equal(run.state, 'choose');
  const first = run.choices;
  run.step(dt, { mx: 1, fire: true });
  assert.equal(run.time, dt);
  run.offer(true);
  assert.equal(run.rerolls, 1);
  assert.equal(new Set([...first, ...run.choices]).size, 6);
  assert.ok(run.linkFor('split'));
  run.choices[0] = 'split';
  run.choose(0);
  run.step(dt, { fire: true, aimX: 1, aimZ: 0 });
  assert.equal(run.shots.length, 3);
  assert.ok(run.shots.every(s => s.power === run.art.power));
  assert.equal(run.links.length, 1);
});

test('职业首选、重悟及后续牌池不会串门，流派功法不会超过上限', () => {
  for (const [kind, core] of Object.entries({ sword: 'wheel', fire: 'ward', thunder: 'charge' })) {
    const run = new Trial(kind, { random: seeded(11) });
    const deck = YunTrial.pagesFor(kind);
    for (let i = 0; i < 30; i++) {
      run.level++;
      run.offer();
      if (!i) {
        assert.equal(run.choices[0], core);
        const first = run.choices;
        run.offer(true);
        assert.equal(new Set([...first, ...run.choices]).size, 6);
      }
      assert.ok(run.choices.length > 0 && run.choices.every(k => deck.includes(k) && run.ranks[k] < YunTrial.books[k].cap));
      if (run.art.pages.some(k => run.ranks[k] < YunTrial.books[k].cap)) assert.ok(run.art.pages.includes(run.choices[0]));
      run.choose(0);
    }
    for (const k of ['wheel','rain','split','pierce','ward','glyph','charge','peal']) {
      if (!run.art.pages.includes(k)) assert.equal(run.ranks[k], 0);
    }
  }
});

test('游剑轨迹与伤害判定同源，合鸣翻倍，剑雨扩阵并随剑潮延长', () => {
  const run = new Trial('sword', { random: () => .5 });
  run.beginWave(0);
  Object.assign(run.ranks, { wheel: 2, rain: 2, frost: 1 });
  run.act(dt, {});
  assert.equal(run.orbit.length, 4);
  const radius = () => Math.hypot(run.orbit[0].x, run.orbit[0].z);
  const r = radius();
  const enemy = run.spawn('brute', run.orbit[0]);
  run.act(dt, {});
  run.act(dt, {});
  assert.equal(enemy.maxHp - enemy.hp, 50);
  run.time = .2;
  run.act(dt, {});
  assert.ok(Math.abs(radius() - r) > .4);
  const near = radius();
  run.act(dt, { cast: true });
  assert.ok(radius() > near + 1);
  assert.equal(run.spell.left, 9);
});

test('金身符免伤有时限，长生诀使神通也能护身，逐魂焰随阵内近敌移动', () => {
  const run = new Trial('fire');
  run.beginWave(2);
  Object.assign(run.ranks, { ward: 1, glyph: 1, haste: 1 });
  const enemy = run.spawn('brute', { x: 5, z: 1 });
  run.act(dt, { cast: true, aimX: 4, aimZ: 0 });
  const p = run.player;
  assert.equal(p.ward, 1.5);
  assert.deepEqual([run.spell.x, run.spell.z], [enemy.x, enemy.z]);
  for (let i = 0; i < 89; i++) run.act(dt, {});
  run.hurt(25);
  assert.equal(p.hp, p.maxHp);
  run.act(dt, {});
  run.hurt(25);
  assert.equal(p.hp, p.maxHp - 25);
  run.ranks.body = 1;
  run.invoke();
  assert.equal(p.ward, 1.5);
  run.restore();
  assert.equal(p.ward, 0);
});

function holdChain(run, target, frames) {
  const p = run.player;
  for (let i = 0; i < frames; i++) run.act(dt, { fire: true, aimX: target.x - p.x, aimZ: target.z - p.z });
}

test('炼气雷链前两击给三只小妖叠印，第三击击杀，余弧只轻伤下一只', () => {
  const run = new Trial('thunder', { random: () => .5 });
  run.beginWave(0);
  const pack = [4, 6, 8, 10].map(x => run.spawn('imp', { x, z: 0 }));
  holdChain(run, pack[0], 1);
  assert.deepEqual(pack.map(e => e.hp), [16, 17, 17, 21]);
  assert.deepEqual(pack.map(e => run.marksOn(e)), [1, 1, 1, 0]);
  holdChain(run, pack[0], 16);
  assert.deepEqual(pack.map(e => e.hp), [11, 13, 13, 21]);
  assert.deepEqual(pack.map(e => run.marksOn(e)), [2, 2, 2, 0]);
  holdChain(run, pack[0], 16);
  assert.deepEqual(pack.map(e => e.hp), [0, 0, 0, 16]);
  assert.deepEqual(pack.map(e => run.marksOn(e)), [0, 0, 0, 1]);
});

test('炼气、筑基轻击威力不同，孤敌三印落雷和两道回流不减伤', () => {
  for (const [stage, power] of [[0, 5], [1, 8]]) {
    const run = new Trial('thunder', { random: () => .5 });
    run.beginWave(stage);
    run.beginTrial();
    run.boss.spawn = 0;
    holdChain(run, run.boss, 17);
    assert.equal(run.dealt, power * 2);
    assert.equal(run.marksOn(run.boss), 2);
    holdChain(run, run.boss, 16);
    assert.equal(run.dealt, power * 2 + 76);
    assert.equal(run.marksOn(run.boss), 0);
  }
});

test('长按雷链立即串联三敌，转向、松手和重新按下都不能偷跑下一次伤害', () => {
  const run = new Trial('thunder', { random: () => .5 });
  run.beginWave(2);
  const [a, b, c, d, left] = [[4,0], [10,1], [11,6], [10,10], [-6,0]].map(([x,z]) => run.spawn('brute', { x, z }));
  holdChain(run, a, 1);
  assert.deepEqual(run.tether, [a, b, c]);
  assert.deepEqual([a,b,c,d,left].map(e => run.marksOn(e)), [1,1,1,0,0]);
  const damage = run.dealt;
  holdChain(run, left, 1);
  assert.deepEqual(run.tether, [left]);
  run.act(dt, {});
  assert.equal(run.tether, null);
  holdChain(run, a, 13);
  assert.equal(run.dealt, damage);
  holdChain(run, a, 1);
  assert.equal(run.dealt, damage * 2);
  assert.equal(run.shots.length, 0);
  for (let i = 0; i < 60; i++) run.act(dt, {});
  assert.equal(run.dealt, damage * 2);
  assert.equal(run.tether, null);
});

test('雷链空瞄不消耗攻速，跳过未现身和无敌目标，炼气补刀换敌不引雷，疾风诀加快放电', () => {
  let bolts = 0;
  const run = new Trial('thunder', { random: () => .5, notify(type) { if (type === 'bolt') bolts++; } });
  run.beginWave(0);
  run.ranks.haste = 4;
  const a = run.spawn('imp', { x: 5, z: 0 }), b = run.spawn('brute', { x: 9, z: 0 });
  a.hp = 5;
  a.shield = b.spawn = 1;
  holdChain(run, a, 1);
  assert.deepEqual(run.tether, []);
  assert.equal(run.player.fireCd, 0);
  a.shield = b.spawn = 0;
  holdChain(run, a, 1);
  assert.equal(a.hp, 0);
  assert.equal(bolts, 0);
  holdChain(run, a, 7);
  assert.deepEqual(run.tether, [b]);
  assert.equal(run.marksOn(b), 1);
  holdChain(run, a, 1);
  assert.equal(run.marksOn(b), 2);
});

test('雷光波聚气九帧锁定斜向直线，贯穿远近敌人，波心增伤，只清路径中的妖弹', () => {
  const events = [], run = thunderTrial(events);
  Object.assign(run.player, { x: -6, z: -8 });
  const pos = (along, side) => ({ x: -6 + .6 * along - .8 * side, z: -8 + .8 * along + .6 * side });
  const [near, far, edge, outside, behind, shield, spawn] = [[3,0],[23,0],[10,2.3],[8,3.5],[-2,0],[7,0],[17,0]]
    .map(([along, side]) => Object.assign(run.spawn('brute', pos(along, side)), { hp: 10000 }));
  shield.shield = spawn.spawn = 1;
  run.darts = [pos(17,0), pos(10,3), pos(-2,0)];
  run.act(dt, { cast: true, aimX: 3, aimZ: 4 });
  for (let i = 0; i < 7; i++) run.act(dt, { mx: 1, aimX: -1, aimZ: 0 });
  assert.equal(run.dealt, 0);
  run.act(dt, {});
  assert.equal(run.spell, null);
  assert.deepEqual(events.find(e => e.type === 'beam').data, { x: -6, z: -8, ax: .6, az: .8, length: 26, radius: 2.1, core: .75 });
  assert.deepEqual([near,far,edge,outside,behind,shield,spawn].map(e => 10000 - e.hp),
    [900,900,600,0,0,0,0].map(n => Math.round(n * run.damage)));
  assert.ok(near.stun && far.stun && edge.stun && !outside.stun && !behind.stun);
  assert.deepEqual(run.darts, [pos(10,3), pos(-2,0)]);
  for (let i = 0; i < 30; i++) run.act(dt, { cast: true });
  assert.equal(events.filter(e => e.type === 'beam').length, 1);
  assert.equal(events.filter(e => e.type === 'hit').length, 3);
});

test('震霄诀强化雷光波和神通，雷涌期间护体雷池持续清弹', () => {
  const run = new Trial('thunder', { random: () => .5 });
  run.beginWave(2);
  const e = run.spawn('brute', { x: 9, z: 0 });
  e.hp = 10000;
  Object.assign(run.ranks, { charge: 1, peal: 2, echo: 1 });
  holdChain(run, e, 33);
  assert.equal(10000 - e.hp, 34 + 34 + 120);
  const beforeCast = e.hp;
  run.cast(0, 0);
  assert.equal(run.spell.left, 1);
  run.darts.push({ x: 0, z: 3 }, { x: 0, z: 6 });
  for (let i = 0; i < 9; i++) run.act(dt, {});
  assert.equal(beforeCast - e.hp, Math.round((600 + 100 * 2) * 1.5 * run.damage));
  assert.equal(run.spell, null);
  run.darts.push({ x: 2, z: 0 });
  run.act(dt, {});
  assert.deepEqual(run.darts.map(d => d.z), [6]);
  run.invoke();
  assert.equal(run.divine.left, 1);
  const hp = e.hp;
  run.smite(.49);
  assert.equal(e.hp, hp);
  run.smite(.01);
  assert.equal(hp - e.hp, Math.round((1365 + 195 * 2) * 1.3 * run.damage));
  assert.equal(run.divine, null);
});

function thunderTrial(events) {
  const run = new Trial('thunder', { random: () => .5, notify: (type, data) => events.push({ type, data }) });
  run.beginWave(2);
  run.level = 12;
  Object.assign(run.ranks, { charge: 2, chain: 3, converge: 3 });
  return run;
}

test('雷涌按出手时刻强化雷链与神通，两秒后恢复三印，切境重置', () => {
  const run = thunderTrial([]);
  const boss = run.spawn('boss', { x: 11, z: 0 });
  boss.spawn = 0;
  run.act(dt, { cast: true, fire: true });
  assert.equal(run.player.surge, 2);
  assert.equal(run.dealt, 313);
  assert.equal(run.marksOn(boss), 0);
  for (let i = 0; i < 119; i++) run.act(dt, {});
  run.invoke();
  run.act(dt, {});
  assert.equal(run.player.surge, 0);
  run.smite(.5);
  assert.equal(run.dealt, 313 + Math.round(900 * run.damage) + Math.round(1365 * 1.3 * run.damage));
  holdChain(run, boss, 1);
  assert.equal(run.marksOn(boss), 1);
  run.cast(0, 0);
  run.ascend();
  assert.equal(run.player.surge, 0);
  assert.equal(run.tether, null);
  assert.equal(run.spell, null);
});

test('金丹雷链斩杀薄血目标引出一条余弧，不递归', () => {
  const events = [], run = thunderTrial(events);
  const line = Array.from({ length: 7 }, (_, i) => run.spawn('imp', { x: i, z: 3 }));
  holdChain(run, line[0], 1);
  assert.equal(events.filter(e => e.type === 'arc' && e.data.secondary).length, 1);
  assert.equal(line[5].hp, 0);
  assert.equal(line[6].hp, 41);
});

test('紫霄天罚道：孤敌三击，四道回流只结算一次，护盾不耗传导', () => {
  const events = [], run = thunderTrial(events);
  const boss = run.spawn('boss', { x: 0, z: 4 });
  boss.spawn = 0;
  const shield = run.spawn('imp', { x: 0, z: 3 });
  shield.shield = 1;
  holdChain(run, boss, 33);
  assert.deepEqual(events.filter(e => e.type === 'hit').map(e => e.data.damage), [47, 47, 313]);
  assert.equal(run.dealt, 407);
  assert.equal(events.find(e => e.type === 'bolt').data.back, 4);
  assert.equal(run.marksOn(boss), 0);
});

test('紫霄天罚道：五雷同落、四道余弧，不递归击中第十只', () => {
  const events = [], run = thunderTrial(events);
  const line = [0, 1, 2, 3, 4].map(i => run.spawn('brute', { x: i * 3 - 6, z: 0 }));
  const outer = line.map(e => run.spawn('imp', { x: e.x, z: 5.5 }));
  holdChain(run, line[0], 33);
  assert.equal(run.dealt, 1244);
  assert.equal(run.kills, 9);
  assert.equal(outer[4].hp, 41);
  assert.equal(events.filter(e => e.type === 'bolt').length, 5);
  assert.equal(events.filter(e => e.type === 'arc' && e.data.secondary).length, 4);
});

test('紫霄天罚道：优先双印、余弧封顶、五秒过期，回天清印', () => {
  const run = thunderTrial([]);
  const a = run.spawn('brute', { x: 0, z: 0 });
  const b = run.spawn('brute', { x: 1, z: 0 });
  const c = run.spawn('boss', { x: 4, z: 0 });
  c.spawn = 0;
  run.addMark(c, false);
  run.addMark(c, false);
  assert.equal(run.addMark(c, true), false);
  assert.equal(run.conductor(a, [a], 4.8), c);
  run.time = 5;
  assert.equal(run.marksOn(c), 0);
  assert.equal(run.conductor(a, [a], 4.8), b);
  run.addMark(c, false);
  run.hit(c, c.hp);
  assert.equal(run.marksOn(c), 0);
});

test('妖潮开场八只、加快增援且不超上限，后两境环雷留双缺口', () => {
  const run = new Trial('sword', { random: () => .1 });
  assert.equal(run.enemies.length, 8);
  run.waves(1.5);
  assert.ok(run.spawnCd < .7);
  for (let i = 0; i < 35; i++) run.waves(.9);
  assert.equal(run.enemies.length, 50);
  for (const stage of [5, 6]) {
    run.beginWave(stage);
    run.restore();
    run.beginTrial();
    run.stormIndex = 4;
    run.storm();
    const ring = run.rifts.filter(r => r.delay === 1.65);
    assert.equal(ring.length, 8);
    const gaps = ring.filter((r, i) => Math.hypot(r.x - ring[(i+1)%8].x, r.z - ring[(i+1)%8].z) > 9);
    assert.equal(gaps.length, 2);
  }
});

test('元婴至飞升闪避每 30 帧可再用，仅位移帧免伤，踏云步不会将冷却减为负值', () => {
  for (const stage of [3, 4, 5, 6]) {
    let jumps = 0;
    const run = new Trial('sword', { notify(type) { if (type === 'dash') jumps++; } });
    run.beginWave(2);
    assert.equal(run.dashTime, 2.2);
    run.beginWave(stage);
    run.ranks.stride = 3;
    const p = run.player;
    run.act(dt, { dash: true });
    assert.equal(p.dashCd, .5);
    for (let i = 1; i < 30; i++) {
      run.act(dt, { dash: true });
      if (i === 8) { assert.ok(p.dash > 0); run.hurt(20); assert.equal(p.hp, p.maxHp); }
      if (i === 9) { assert.equal(p.dash + p.invul, 0); run.hurt(20); assert.ok(p.hp < p.maxHp); }
    }
    assert.equal(jumps, 1);
    run.act(dt, { dash: true });
    assert.equal(jumps, 2);
  }
});

test('渡劫起减伤三成，按气血上限每三秒恢复，暂停不计时、飞升翻倍且不溢出', () => {
  for (const [stage, damage, gain] of [[4, 20, 0], [5, 14, 10], [6, 14, 20]]) {
    const run = new Trial('fire');
    run.beginWave(stage);
    run.ranks.body = 2;
    run.restore();
    run.spawnCd = run.stormCd = 99;
    const p = run.player;
    assert.equal(p.maxHp, 200);
    p.hp = 100;
    p.invul = 0;
    run.hurt(20);
    for (let i = 0; i < 179; i++) run.step(dt);
    run.state = 'choose';
    run.step(3);
    assert.equal(p.hp, 100 - damage);
    run.state = 'fight';
    run.step(dt);
    assert.equal(p.hp, 100 - damage + gain);
    p.hp = 199;
    for (let i = 0; i < 180; i++) run.step(dt);
    assert.equal(p.hp, gain ? 200 : 199);
  }
});

test('飞升额外提速两成，绝技和神通回充时间减半，连续两次施放仍顺序回充', () => {
  const run = new Trial('sword'), p = run.player;
  run.beginWave(5);
  run.ranks.echo = 3;
  assert.equal(run.spellTime, 7);
  const speed = YunTrial.speedFor(5, 2);
  run.beginWave(6);
  run.ranks.stride = 2;
  run.act(dt, { mx: 1, cast: true, divine: true });
  assert.ok(Math.abs(p.x / dt - speed * 1.2) < 1e-8);
  assert.equal(p.spellCd, 3.5);
  assert.equal(p.divineCd, 10);
  for (let i = 0; i < 210; i++) run.act(dt, {});
  assert.equal(p.spellCd, 0);
  run.invoke();
  assert.equal(p.divineSpent, 2);
  assert.ok(Math.abs(p.divineCd - 6.5) < 1e-8);
  for (let i = 0; i < 390; i++) run.act(dt, {});
  assert.deepEqual([p.divineSpent, p.divineCd], [1, 10]);
});

test('仅飞升有双帝，先杀任意一尊都不清弹、不掉灵珠、不结算，两尊各自回天', () => {
  for (const first of [0, 1]) {
    const run = new Trial('thunder', { random: () => .5 });
    for (let stage = 0; stage < 7; stage++) {
      run.beginWave(stage);
      run.beginTrial();
      assert.equal(run.bosses.length, stage === 6 ? 2 : 1);
    }
    const a = run.bosses[first], b = run.bosses[1 - first];
    assert.ok(Math.abs(a.x - b.x) > 10 && Math.abs(a.cd - b.cd) > 1);
    a.spawn = b.spawn = 0;
    run.darts.push({ x: 10, z: 0, vx: 1, vz: 0, damage: 10 });
    for (const e of [a, b]) {
      run.hit(e, 1e6);
      assert.ok(e.rage && e.shield && e.hp === e.maxHp * .8);
      e.shield = 0;
      run.hit(e, 1e6);
      run.step(dt);
      if (e === a) {
        assert.equal(run.boss, b);
        assert.equal(run.rise, 0);
        assert.equal(run.darts.length, 1);
        assert.equal(b.hp, b.maxHp);
      }
    }
    assert.equal(run.darts.length + run.drops.length, 0);
    assert.equal(run.kills, 2);
    assert.equal(run.rise, RISE);
    while (run.rise > 0) run.step(dt);
    assert.equal(run.state, 'won');
  }
});

test('金阵必须在圈内聚气且只能结算一次，红圈按预警位置结算', () => {
  const run = new Trial('fire');
  run.beginWave(1);
  const seal = run.seals[0];
  Object.assign(run.player, { x: seal.x, z: seal.z, hp: 45 });
  for (let i = 0; i < 151; i++) run.waves(dt);
  assert.equal(run.player.hp, 70);
  assert.equal(run.xp, 5);
  run.rift(run.player, 2, .1);
  run.player.x = run.player.z = 0;
  run.waves(.2);
  assert.equal(run.player.hp, 70);
  run.rift(run.player, 2, .1);
  run.waves(.2);
  assert.equal(run.player.hp, 55);
});

test('渡劫不能靠升级或等时间跳过，守关者半血回天，金光期间清场回满并刷新冷却', () => {
  const run = new Trial('sword', { random: seeded(3) });
  run.level = 3;
  run.xp = run.need;
  run.step(dt);
  run.choose(0);
  assert.equal(run.level, 4);
  assert.equal(run.realm, '炼气');
  const p = run.player, cap = p.maxHp;
  run.waveLeft = dt;
  run.step(dt);
  const guard = run.boss;
  assert.equal(guard.kind, 'boss');
  for (let i = 0; i < 75; i++) run.step(dt);
  run.hit(guard, 1e6);
  run.hit(guard, 1e6);
  assert.ok(guard.rage && guard.shield === 4 && guard.hp === guard.maxHp * .8);
  for (let i = 0; i < 240; i++) run.step(dt);
  assert.equal(guard.shield, 0);
  assert.equal(run.realm, '炼气');
  Object.assign(p, { hp: 9, hit: 1, dashCd: 1, spellCd: 10 });
  run.hit(guard, 1e6);
  run.step(dt);
  assert.equal(run.realm, '筑基');
  assert.equal(p.hp, cap + 40);
  assert.equal(p.hp, p.maxHp);
  assert.equal(p.hit + p.dashCd + p.spellCd + run.darts.length + run.rifts.length, 0);
  assert.equal(run.rise, RISE);
  while (run.rise > 0) run.step(dt, { fire: true, cast: true });
  assert.equal(run.waveLeft, waves[1].seconds);
  assert.equal(run.shots.length, 0);
  assert.equal(run.seals.length, 2);
  const power = run.damage;
  run.beginWave(2);
  assert.equal(run.damage, power * 1.25);
  run.step(dt, { mx: 1 });
  const dx = p.x;
  run.beginWave(3);
  run.step(dt, { mx: 1 });
  assert.ok(Math.abs(p.x - dx * 2.2) < 1e-8);
});

test('渡劫连续点名，锁定后可以走开，雷墙留活口，御雷免伤和疾雷加速会消退', () => {
  const run = new Trial('fire');
  run.beginWave(2);
  run.beginTrial();
  run.storm();
  const first = run.rifts[0];
  run.player.x = 7;
  run.storm();
  assert.equal(first.x, 0);
  assert.deepEqual(run.rifts.filter(r => !r.zone && !r.boon).map(r => r.x), [0, 7]);
  assert.ok(run.rifts.some(r => r.boon === 'haste'));
  const beforeWall = run.rifts.length;
  run.storm();
  const wall = run.rifts.slice(beforeWall + 1);
  assert.equal(wall.length, 6);
  const gap = Math.hypot(wall[1].x - wall[2].x, wall[1].z - wall[2].z);
  assert.ok(gap > wall[1].radius * 3);
  run.rifts.length = 0;
  run.stormCd = 10;
  const e = run.spawn('imp', { x: -7, z: 0 });
  e.spawn = 0;
  run.rift(e, 2, dt, 'shield');
  run.rift(e, 2, dt, 'haste');
  run.waves(dt);
  run.hit(e, 999);
  assert.equal(e.hp, e.maxHp);
  run.moveFoes(dt);
  assert.ok(e.x + 7 > e.speed * dt * 1.5);
  for (let i = 0; i < 181; i++) run.moveFoes(dt);
  assert.equal(e.shield + e.haste, 0);
  run.hit(e, 999);
  assert.ok(e.hp <= 0);
});

test('前五境守关者气血提高 20%，半血只回天一次，过量、多段与回血不虚增或扣减战力', () => {
  const before = [2500, 6000, 13500, 24000, 45000];
  for (const [stage, hp] of before.entries()) {
    const heals = [];
    const run = new Trial('sword', { random: () => .5, hard: stage === 4,
      notify(type, data) { if (type === 'rage') heals.push(data.gain); } });
    run.beginWave(stage);
    run.beginTrial();
    const e = run.boss;
    assert.equal(e.maxHp, hp * 1.2 * (run.hard ? 1.5 : 1));
    Object.assign(e, { spawn: 0, rounds: 3, rush: .4, reflect: 2 });
    run.hit(e, 1e6);
    assert.equal(run.dealt, e.maxHp / 2);
    assert.equal(e.hp, e.maxHp * .8);
    assert.equal(e.rounds + e.rush + e.reflect, 0);
    assert.equal(e.intent, 'nova');
    assert.equal(e.shield, 4);
    run.stormCd = 10;
    run.rift(e, 2, dt, 'shield');
    run.waves(dt);
    assert.equal(e.shield, 4);
    run.hit(e, 1e6);
    assert.equal(e.hp, e.maxHp * .8);
    for (let i = 0; i < 240; i++) run.moveFoes(dt);
    run.hit(e, e.maxHp * .4 / run.damage);
    assert.equal(e.hp, e.maxHp * .4);
    run.hit(e, 1e6);
    assert.deepEqual(heals, [e.maxHp * .3]);
    assert.equal(run.dealt, e.maxHp * 1.3);
    assert.equal(run.kills, 1);
  }
});

test('先预警再反伤，期间可打伤守关者，停手后恢复输出窗口，再轮到无敌', () => {
  const run = new Trial('sword', { random: () => .5 });
  run.beginWave(1);
  run.beginTrial();
  const e = run.boss, p = run.player;
  e.spawn = 0;
  const tick = n => { for (let i = 0; i < n; i++) { run.time += dt; run.moveFoes(dt); } };
  tick(360);
  assert.equal(e.reflectWarn, 1.2);
  run.hit(e, 40);
  assert.equal(p.hp, p.maxHp);
  run.state = 'choose';
  run.step(2);
  assert.equal(e.reflectWarn, 1.2);
  run.state = 'fight';
  tick(72);
  assert.equal(e.reflect, 5);
  run.rift(e, 2, dt, 'shield');
  run.waves(dt);
  assert.equal(e.shield, 0);
  run.hit(e, 40);
  run.hit(e, 40);
  assert.equal(e.hp, e.maxHp - 120);
  assert.equal(p.hp, p.maxHp - 10);
  assert.equal(p.invul, 0);
  tick(46);
  run.hit(e, 1000);
  assert.equal(p.hp, p.maxHp - 10 - Math.round(p.maxHp * .12));
  tick(254);
  assert.equal(e.reflect + e.shield + e.reflectWarn, 0);
  const hp = p.hp;
  run.hit(e, 40);
  assert.equal(p.hp, hp);
  tick(540);
  assert.equal(e.shield, 4);
  const left = e.hp;
  run.hit(e, 40);
  assert.equal(e.hp, left);
  tick(240);
  run.hit(e, 40);
  assert.equal(e.hp, left - 40);
});

test('反伤不追罚旧火阵或被动环剑，但新发出的主攻可让攻击者倒地', () => {
  const run = new Trial('fire', { random: () => .5 });
  run.beginTrial();
  Object.assign(run.boss, { x: 2.25, z: 0, spawn: 0 });
  run.ranks.wheel = 1;
  run.cast(2, 0);
  run.player.invul = 0;
  run.boss.reflect = 5;
  run.act(dt, {});
  assert.equal(run.boss.hp, run.boss.maxHp - 50 - 25);
  assert.equal(run.player.hp, run.player.maxHp);
  run.player.hp = 1;
  run.act(dt, { fire: true, aimX: 1, aimZ: 0 });
  run.flyShots(.1);
  assert.equal(run.state, 'lost');
  assert.equal(run.shots.length, 0);
});

test('扇射、环射每组随机 2–3 轮，间隔 0.6–0.9 秒且错角；灯妖仍只发一弹', () => {
  for (const intent of ['fan', 'nova']) for (const [roll, count] of [[0, 2], [.999, 3]]) {
    const run = new Trial('fire', { random: () => roll });
    run.beginWave(4);
    run.beginTrial();
    const e = run.boss;
    e.spawn = e.cd = 0;
    e.cycle = waves[4].pattern.indexOf(intent);
    run.moveFoes(dt);
    const size = intent === 'fan' ? 7 : 19, times = [];
    for (let i = 0; e.warning > 0 && i < 240; i++) {
      const before = run.darts.length;
      run.moveFoes(dt);
      if (before === run.darts.length) continue;
      assert.equal(run.darts.length - before, size);
      if (before) {
        assert.ok(i - times.at(-1) >= 36 && i - times.at(-1) <= 54);
        assert.notEqual(run.darts[before].vx, run.darts[before - size].vx);
      }
      times.push(i);
    }
    assert.equal(times.length, count);
    assert.equal(e.rounds, 0);
    assert.ok(run.darts.every(d => d.damage === 18));
  }
  const run = new Trial('sword');
  const wisp = run.spawn('wisp', { x: 5, z: 0 });
  run.warn(wisp, 5, run.player);
  run.release(wisp);
  assert.deepEqual(run.darts.map(d => d.damage), [9]);
});

test('渡劫雷先等守关者现身，狂暴后仍留足预警和走位时间，妖潮雷不变', () => {
  for (const [stage, interval] of [2.4, 2.25, 2.1, 1.95, 1.8, 1.65, 1.6].entries()) {
    const run = new Trial('sword');
    run.beginWave(stage);
    if (stage >= 2) {
      run.storm();
      assert.equal(run.stormCd, Math.max(2.2, 4.4 - .44 * stage));
      run.waves(1.18);
      assert.equal(run.player.maxHp - run.player.hp, stage >= 5 ? 11 : 15);
    }
    run.beginTrial();
    assert.ok(run.stormCd >= run.boss.spawn);
    run.storm();
    assert.ok(run.rifts[0].delay >= 1.2);
    assert.ok(Math.abs(run.stormCd - interval) < 1e-8);
    run.boss.rage = true;
    run.storm();
    assert.ok(Math.abs(run.stormCd - (interval - .2)) < 1e-8);
  }
});

test('金丹渡劫主动召雷、地图雷和守关者碰撞分别造成 22、18 和 23 点伤害', () => {
  const run = new Trial('sword');
  run.beginWave(2);
  run.beginTrial();
  const e = run.boss, p = run.player;
  e.spawn = 0;
  run.stormCd = 10;
  run.warn(e, 8, p);
  assert.equal(e.intent, 'storm');
  run.waves(1.32);
  assert.equal(p.maxHp - p.hp, 22);
  p.invul = 0;
  run.rift(p, 2, dt);
  run.waves(dt);
  assert.equal(p.maxHp - p.hp, 22 + 18);
  p.invul = 0;
  e.z = 0;
  run.moveFoes(dt);
  assert.equal(p.maxHp - p.hp, 22 + 18 + 23);
});

test('守关者狂暴后追得更紧、出手更勤、弹幕更密，仍保留预警', () => {
  const run = new Trial('fire', { random: () => .5 });
  run.beginWave(4);
  run.beginTrial();
  const e = run.boss;
  e.spawn = 0;
  function attack() {
    const start = e.z;
    e.cycle = 0;
    e.cd = 0;
    run.darts.length = 0;
    run.moveFoes(dt);
    assert.ok(e.warning >= .8 && !run.darts.length);
    while (e.warning > 0) run.moveFoes(dt);
    return { move: e.z - start, count: run.darts.length, cd: e.cd };
  }
  const calm = attack();
  e.rage = true;
  const rage = attack();
  assert.equal(calm.cd, 1.7);
  assert.equal(rage.cd, 1.25);
  assert.ok(rage.move > calm.move && rage.count > calm.count);
});

test('封路雷选取前路空地，落地仅触发一次，残电会伤到后来踏入者并按时消失', () => {
  let strikes = 0;
  const run = new Trial('thunder', { notify(type, data) { if (type === 'strike' && data.zone) strikes++; } });
  run.beginWave(4);
  run.act(dt, { mx: 1 });
  run.beginTrial();
  run.storm();
  const p = run.player, hp = p.hp, zones = run.rifts.filter(r => r.zone);
  assert.equal(zones.length, 2);
  assert.ok(zones[0].x > p.x && zones[0].z === p.z);
  for (const r of zones) {
    assert.ok(Math.hypot(r.x, r.z) + r.radius <= RADIUS + 1e-8);
    assert.ok(Math.hypot(r.x - p.x, r.z - p.z) > r.radius + p.r);
    assert.ok(Math.hypot(r.x - run.boss.x, r.z - run.boss.z) > r.radius + run.boss.r);
  }
  run.stormCd = 10;
  p.z = 8;
  for (let i = 0; i < 75; i++) run.waves(dt);
  assert.equal(p.hp, hp);
  assert.ok(run.rifts.every(r => r.zone && r.left < 0));
  p.x = zones[0].x;
  p.z = zones[0].z;
  run.waves(dt);
  assert.equal(hp - p.hp, 10);
  const hurt = p.hp;
  run.waves(dt);
  assert.equal(p.hp, hurt);
  for (let i = 0; i < 100; i++) run.waves(dt);
  assert.equal(run.rifts.length, 0);
  assert.equal(strikes, zones.length);
});

for (const [kind, counts] of Object.entries({ sword: [1,2,3,4,5], fire: [3,5,7,9,11], thunder: [1,1,1,1,1] })) {
  test(`${arts[kind].name}金丹至飞升五式神通，末击清弹，不覆盖前一招或影响绝技`, () => {
    const events = [];
    const run = new Trial(kind, { random: () => .5, notify: (type, data) => events.push({ type, ...data }) });
    for (const stage of [0, 1]) {
      run.beginWave(stage);
      run.act(dt, { divine: true });
      assert.equal(run.divine, null);
      assert.equal(run.player.divineCd, 0);
    }
    for (const stage of [2, 3, 4, 5, 6]) {
      events.length = 0;
      run.beginWave(stage);
      run.restore();
      const inner = run.spawn('brute', { x: 2, z: 0 });
      const guard = run.spawn('boss', { x: 12, z: 0 });
      guard.spawn = 0;
      inner.hp = guard.hp = guard.maxHp = 10000;
      run.darts = [1, 5, 9].map(x => ({ x, z: 0 }));
      run.act(dt, { divine: true });
      assert.equal(run.player.divineCd, stage === 6 ? 10 : DIVINE_CD);
      assert.equal(run.player.spellCd, 0);
      assert.equal(inner.hp, 10000);
      const count = counts[stage - 2];
      const frames = Math.round((.5 + run.art.pulse * (count - 1)) * 60);
      for (let i = 1; i < frames; i++) run.act(dt, { divine: true });
      assert.equal(events.filter(e => e.type === 'invoke').length, 1);
      const impacts = events.filter(e => e.type === 'smite');
      assert.equal(impacts.length, count);
      assert.ok(impacts.every((e, i) => e.stage === stage && e.index === i && e.last === (i === count - 1)));
      assert.equal(run.divine, null);
      assert.ok(guard.hp < 10000 && inner.hp < 10000);
      if (kind === 'sword') {
        assert.equal(run.darts.length, 0);
        assert.deepEqual(impacts.map(e => e.x), [0, ...Array(count - 1).fill(12)]);
        if (stage === 2) assert.equal(10000 - inner.hp, 2 * (10000 - guard.hp));
      } else if (kind === 'fire') {
        assert.ok(inner.stun > 0 && !guard.stun);
        assert.equal(inner.x < 2, stage >= 3);
        assert.equal(guard.x, 12);
      } else {
        assert.equal(events.filter(e => e.type === 'bolt').length, count * 2);
        assert.equal(10000 - guard.hp, Math.round(run.art.forms[stage - 2].power * run.damage));
        assert.equal(10000 - inner.hp, Math.round(run.art.forms[stage - 2].power * .65 * run.damage));
        assert.deepEqual(run.darts.map(d => d.x), [1,5,9].slice(stage - 2));
      }
      if (stage >= 5) assert.equal(run.darts.length, 0);
      run.act(dt, { divine: true });
      assert.equal(!!run.divine, stage >= 4);
    }
  });
}

test('元婴剑修开场清怪后，第二剑仍能追斩即将现身的敌人', () => {
  const hits = [];
  const run = new Trial('sword', { random: seeded(42), notify(type, data) { if (type === 'smite') hits.push(data); } });
  run.beginWave(3);
  run.opening(8);
  run.step(dt, { divine: true });
  for (let i = 1; i < 72; i++) run.step(dt);
  assert.equal(hits.length, 2);
  assert.ok(Math.hypot(hits[1].x, hits[1].z) > hits[0].radius);
  assert.ok(run.kills > 8);
});

test('化神两格按顺序回充，第二次施放不抹掉第一格进度，渡劫补满', () => {
  const run = new Trial('sword'), p = run.player;
  assert.deepEqual(waves.map((_, i) => divineLimit(i)), [0, 0, 1, 1, 2, 2, 3]);
  run.beginWave(4);
  const tick = n => { for (let i = 0; i < n; i++) run.act(dt, {}); };
  run.act(dt, { divine: true });
  tick(119);
  run.act(dt, { divine: true });
  assert.equal(p.divineSpent, 2);
  assert.ok(Math.abs(p.divineCd - (DIVINE_CD - 2)) < 1e-8);
  tick(119);
  run.act(dt, { divine: true });
  assert.equal(run.divine, null);
  tick(60 * (DIVINE_CD - 4));
  assert.equal(p.divineSpent, 1);
  assert.equal(p.divineCd, DIVINE_CD);
  tick(60 * DIVINE_CD);
  assert.equal(p.divineSpent + p.divineCd, 0);
  run.beginTrial();
  run.act(dt, { divine: true });
  run.ascend();
  assert.equal(run.divine, null);
  assert.equal(p.divineSpent + p.divineCd, 0);
});

test('无输入会战败，结算停止推进；重开不继承局内数据', () => {
  const run = new Trial('fire', { random: seeded(11) });
  for (let i = 0; i < 1200; i++) run.step(dt);
  assert.equal(run.state, 'lost');
  const endTime = run.time;
  run.step(dt, { fire: true });
  assert.equal(run.time, endTime);
  const next = new Trial(run.kind);
  assert.equal(next.time, 0);
  assert.equal(next.player.hp, next.player.maxHp);
});

// 仅测试使用：每 100ms 看预警、选走位和招式；只操作按键与选牌，不改战场数据。
for (const kind of Object.keys(arts)) {
  test(`${arts[kind].name} 七境通关，金丹起逐境使用神通，击败天门双帝`, t => {
    const stages = [], trials = [], lengths = [], heals = [];
    let start;
    const invoked = new Set();
    const run = new Trial(kind, { random: seeded(42), notify(event, data) {
      if (event === 'stage') stages.push(data.stage);
      if (event === 'trial') { trials.push(data.stage); start = run.time; }
      if (event === 'rage') heals.push(data.gain);
      if (event === 'ascend') lengths.push((run.time - start).toFixed(1));
      if (event === 'invoke') invoked.add(data.stage);
    } });
    const build = ['split', 'glyph', 'charge', 'power', 'haste', 'crit', 'body', 'magnet', 'wheel', 'ward', 'peal', 'blast', 'chain'];
    let input, lead = 0;
    for (let i = 0; i < 60 * 780; i++) {
      if (run.state === 'choose') {
        const book = build.find(k => run.choices.includes(k));
        run.choose(book ? run.choices.indexOf(book) : 0);
      }
      if (run.state !== 'fight') break;
      if (i % 6 === 0 && run.boss) input = duelInput(run, run);
      else if (i % 6 === 0) {
        const p = run.player;
        const d = e => Math.hypot(e.x - p.x, e.z - p.z);
        const aim = run.enemies.slice().sort((a, b) => d(a) - d(b))[0];
        const dash = !p.dashCd && !p.invul && (run.darts.some(dart => d(dart) < 2) ||
          run.rifts.some(r => r.left < .28 && d(r) < r.radius + 1.4));
        if (dash) lead += .4;
        const a = run.time * .73 + lead;
        input = { mx: Math.cos(a) * 8 - p.x, mz: Math.sin(a) * 8 - p.z, dash,
          fire: !!aim, aimX: aim ? aim.x - p.x : 0, aimZ: aim ? aim.z - p.z : 0,
          cast: aim && aim.spawn <= 0 && d(aim) < 9,
          divine: !run.divine && p.divineSpent < divineLimit(run.stage) && run.enemies.length > 4 };
      }
      run.step(dt, input);
      input.dash = input.cast = input.divine = false;
    }
    t.diagnostic(`${run.state} · ${run.time.toFixed(1)} 秒 · Lv.${run.level} · 击败 ${run.kills} · 各场守关 ${lengths.join('/')} 秒`);
    if (run.state !== 'won') t.diagnostic(`${run.realm} · 气血 ${run.player.hp}/${run.player.maxHp} · 守关者 ${run.boss?.hp} · ${run.guardPhase}`);
    assert.deepEqual(trials, [0, 1, 2, 3, 4, 5, 6]);
    assert.deepEqual(stages, [1, 2, 3, 4, 5, 6]);
    assert.deepEqual(heals, [...waves.map(w => w.hp * .3), waves[6].hp * .3]);
    assert.ok(run.time > waves.reduce((sum, wave) => sum + wave.seconds, 0));
    assert.deepEqual([...invoked], [2, 3, 4, 5, 6]);
    assert.equal(run.state, 'won');
    assert.ok(run.boss.rage && run.boss.hp <= 0);
  });
}
