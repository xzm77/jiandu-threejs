'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { Team } = require('./team.cjs');
const { Trial, SoloAssist } = YunTrial;
const dt = 1 / 60;
const idle = Object.freeze({ mx: 0, mz: 0, aimX: 9, aimZ: 0, fire: false, cast: false, divine: false, dash: false });
const both = { attack: true, dodge: true };

function field() {
  const run = new Trial('sword', { random: () => .5 });
  run.beginWave(0);
  return run;
}

test('默认手动；只开战斗会瞄准最近的可攻击目标，不抢走位和玩家的出招', () => {
  const run = field(), assist = new SoloAssist();
  assert.equal(assist.active, false);
  assert.equal(assist.input(run, idle), idle);
  run.spawn('imp', { x: 1, z: 0 }).shield = 1;
  run.spawn('imp', { x: 2, z: 0 }).spawn = 1;
  run.spawn('imp', { x: 7, z: 1 });
  run.spawn('imp', { x: -3, z: 4 });
  assist.toggle('attack');
  const walk = { ...idle, mz: -1 };
  const shot = assist.input(run, walk);
  assert.deepEqual(shot, { ...walk, aimX: -3, aimZ: 4, fire: true, cast: true });
  for (const key of ['fire', 'cast', 'divine', 'dash']) {
    const manual = { ...idle, [key]: true };
    assert.deepEqual(assist.input(run, manual), manual);
  }
  run.step(dt, shot);
  assert.ok(run.player.spellCd > 0 && !assist.input(run, idle).cast);
  assist.toggle('attack');
  assert.equal(assist.input(run, idle), idle);
});

test('首领房仍按距离切换目标，现身和护盾时打小怪，反伤预警到结束全程收招', () => {
  const run = field(), assist = new SoloAssist({ attack: true });
  run.beginWave(4);
  run.beginTrial();
  const imp = run.spawn('imp', { x: 1, z: 0 });
  for (const phase of ['spawn', 'shield']) {
    run.boss[phase] = 1;
    assert.deepEqual(assist.input(run, idle), { ...idle, aimX: 1, aimZ: 0, fire: true, cast: true });
    run.boss[phase] = 0;
  }
  assert.equal(assist.input(run, idle).aimX, 1);
  imp.x = 10;
  assert.equal(assist.input(run, idle).aimZ, -8);
  imp.x = 1;
  for (const phase of ['reflectWarn', 'reflect']) {
    run.boss[phase] = 1;
    assert.deepEqual(assist.input(run, idle), idle);
    const force = { ...idle, fire: true };
    assert.deepEqual(assist.input(run, force), force);
    run.boss[phase] = 0;
    assert.equal(assist.input(run, idle).aimX, 1);
  }
  imp.hp = 0;
  assert.deepEqual(assist.input(run, idle), { ...idle, aimX: 0, aimZ: -8, fire: true, cast: true, divine: true });
  run.step(dt, assist.input(run, idle));
  assert.equal(run.player.divineSpent, 1);
  assert.equal(assist.input(run, idle).divine, false);
});

test('双帝各自护体，任一反伤都收招；单独护盾时改攻另一尊', () => {
  const run = field(), assist = new SoloAssist({ attack: true });
  run.beginWave(6);
  run.beginTrial();
  const [a, b] = run.bosses;
  a.spawn = b.spawn = 0;
  a.shield = 3;
  const shot = assist.input(run, idle);
  assert.ok(shot.fire && shot.divine && shot.aimX === b.x);
  b.reflectWarn = 1;
  assert.equal(run.guardPhase, 'reflectWarn');
  assert.deepEqual(assist.input(run, idle), idle);
  b.reflectWarn = 0;
  b.reflect = 5;
  assert.equal(run.guardPhase, 'reflect');
  assert.deepEqual(assist.input(run, idle), idle);
  b.hp = 0;
  a.shield = 0;
  assert.equal(assist.input(run, idle).aimX, a.x);
});

test('只开躲避：安全时站定，遇弹幕、冲锋和点名雷会走开，不攻击也不浪费闪避', () => {
  for (const setup of [
    run => run.darts.push({ x: -4, z: 0, vx: 8, vz: 0, damage: 20 }),
    run => run.warn(run.spawn('brute', { x: -4, z: 0 }), 4, run.player),
    run => run.rift(run.player, 2.4, .56)
  ]) {
    const run = field(), assist = new SoloAssist({ dodge: true });
    assert.deepEqual(assist.input(run, idle), idle);
    setup(run);
    for (let i = 0; i < 84; i++) {
      const input = assist.input(run, idle);
      assert.ok(!input.fire && !input.cast && !input.divine && !input.dash);
      run.step(dt, input);
    }
    assert.ok(Math.hypot(run.player.x, run.player.z) > 1);
    assert.equal(run.player.hp, run.player.maxHp);
  }
});

test('来不及走出雷圈才闪避，避开落点残电；手动接管和冷却均优先', () => {
  const run = field(), assist = new SoloAssist({ dodge: true });
  run.rift(run.player, 2.6, .18);
  run.rift({ x: 4.2, z: 0 }, 2, 0, '', 1.4);
  const manual = { ...idle, mx: -1 };
  assert.deepEqual(assist.input(run, manual), manual);
  const escape = assist.input(run, idle);
  assert.ok(escape.dash && escape.mx < .85);
  run.step(dt, escape);
  for (let i = 0; i < 60; i++) {
    const input = assist.input(run, idle);
    assert.equal(input.dash, false);
    run.step(dt, input);
  }
  assert.equal(run.player.hp, run.player.maxHp);
  assert.ok(run.player.dashCd > 0);
  run.rift(run.player, 2.6, .18);
  assert.equal(new SoloAssist({ dodge: true }).input(run, idle).dash, false);
});

test('双开可拾灵珠，悟道暂停等玩家选择，渡劫演出不夹带自动输入', () => {
  const run = field(), assist = new SoloAssist(both);
  run.drops.push({ x: 6, z: 0, xp: run.need, magnet: false });
  for (let i = 0; i < 60; i++) run.step(dt, assist.input(run, idle));
  assert.equal(run.state, 'choose');
  assert.equal(run.choices.length, 3);
  assert.equal(assist.input(run, idle), idle);
  run.choose(1);
  run.beginTrial();
  run.ascend();
  assert.equal(assist.input(run, idle), idle);
  while (run.rise) run.step(dt, assist.input(run, idle));
  assert.ok(assist.input(run, idle).mx || assist.input(run, idle).mz);
});

test('联机一人上榜、多人队伍和浏览器联机快照都只透传玩家输入', () => {
  const assist = new SoloAssist(both);
  for (const n of [1, 2, 4]) {
    const team = new Team(Array.from({ length: n }, (_, i) => ({ id: String(i), kind: 'fire', name: '道友' + i })));
    assert.equal(assist.input(team, idle), idle);
  }
  const online = new Trial('thunder');
  online.online = true;
  assert.equal(assist.input(online, idle), idle);
});
