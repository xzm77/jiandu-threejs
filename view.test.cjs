'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
globalThis.THREE = require('./vendor/three/build/three.min.js');
require('./actors.js');
require('./trial.js');

// 只检查绘制指令和实际 Three.js 骨架，不启动浏览器，不判断像素效果。
const motion = { matches: false };
globalThis.matchMedia = () => motion;
globalThis.document = { createElement: () => ({ getContext: context }) };
require('./view.js');

function context() {
  const stack = [];
  const g = { addColorStop(n) { assert.ok(n >= 0 && n <= 1); } };
  const ctx = {
    globalAlpha: 1, labels: new Set(),
    save() { stack.push(this.globalAlpha); },
    restore() { assert.ok(stack.length); this.globalAlpha = stack.pop(); },
    balanced() { assert.equal(stack.length, 0); assert.equal(this.globalAlpha, 1); },
    createLinearGradient: () => g, createRadialGradient: () => g
  };
  for (const name of ['beginPath', 'bezierCurveTo', 'quadraticCurveTo', 'clearRect', 'drawImage', 'ellipse',
    'fill', 'fillRect', 'fillText', 'lineTo', 'moveTo', 'rotate', 'scale', 'setLineDash', 'stroke', 'strokeText', 'translate']) {
    ctx[name] = (...args) => {
      if (args.some(v => v === undefined || (typeof v === 'number' && !Number.isFinite(v)))) assert.fail(name + ' 参数非法');
      if (name === 'ellipse') assert.ok(args[2] >= 0 && args[3] >= 0);
      if (name === 'fillText') ctx.labels.add(args[0]);
      assert.ok(ctx.globalAlpha >= 0 && ctx.globalAlpha <= 1);
    };
  }
  return ctx;
}

test('手机横置前后的同一擂台位置映射到相同的瞄准方向', () => {
  const aim = (width, height, x, y, rotated) => YunView.prototype.aimAt.call({
    el: { getBoundingClientRect: () => ({ left: 12, top: 20, width, height }) }
  }, x + 12, y + 20, { x: -1, z: 3 }, rotated);
  assert.deepEqual(aim(800, 360, 200, 270, false), aim(360, 800, 90, 200, true));
});

function testView() {
  const view = Object.assign(Object.create(YunView.prototype), {
    el: { style: {} }, ground: context(), effects: context(), gl: { render() {} },
    scene: new THREE.Scene(), pool: {}, bodies: new Map()
  });
  view.reset();
  return view;
}

test('持续雷链与雷光波：空瞄、串敌、聚气、贯穿、余光消退和减少动态效果', () => {
  const view = testView();
  const run = new YunTrial.Trial('thunder', { notify(type, data) { view.notify(type, data, run); } });
  run.beginWave(2);
  for (const z of [5, 8, 12]) run.spawn('brute', { x: 0, z });
  for (let i = 0; i < 45; i++) {
    run.time += 1 / 60;
    const aim = { fire: i < 11, aimX: 0, aimZ: i ? 5 : -5, cast: i === 2 };
    run.act(1 / 60, aim);
    view.draw(run, aim, false);
    view.effects.balanced();
    if (!i) assert.deepEqual(run.tether, []);
    if (i === 1) assert.equal(run.tether.length, 3);
    if (i === 5) assert.ok(run.spell && !view.el.style.transform);
    if (i === 10) {
      assert.ok(view.fx.some(f => f.type === 'beam'));
      assert.ok(view.el.style.transform);
      motion.matches = true;
      view.draw(run, aim, false);
      view.effects.balanced();
      assert.equal(view.el.style.transform, '');
      motion.matches = false;
    }
  }
  assert.equal(run.tether, null);
  assert.ok(!view.fx.some(f => f.type === 'beam'));
});

for (const kind of Object.keys(YunTrial.arts)) {
  test(`${YunTrial.arts[kind].name}：七境称号与模型、双帝护体与反伤、封路雷、金光与五式神通的绘制参数`, () => {
    const view = testView();
    const run = new YunTrial.Trial(kind, { notify(type, data) { view.notify(type, data, run); } });
    function draw() {
      view.ground.labels.clear();
      view.effects.labels.clear();
      view.draw(run, { aimX: 6, aimZ: 0 }, false);
      view.ground.balanced();
      view.effects.balanced();
      view.scene.updateMatrixWorld();
      view.scene.traverse(obj => assert.ok(obj.matrixWorld.elements.every(Number.isFinite)));
    }
    run.ranks[run.art.pages[0]] = 2;
    for (let stage = 0; stage < 7; stage++) {
      assert.equal(run.stage, stage);
      run.act(1 / 60, { cast: kind === 'fire', dash: stage >= 3 });
      draw();
      assert.ok(view.effects.labels.has(['小小练气', '区区筑基', '逆天改命', '元婴真人', '化神真君', '渡劫老祖', '天下无敌'][stage]));
      assert.ok(!view.effects.labels.has('无敌'));
      if (kind === 'fire') assert.ok(view.effects.labels.has('金身'));
      if (kind === 'sword') assert.equal(run.orbit.length, 4);
      run.restore();
      run.beginTrial();
      const boss = run.boss;
      assert.equal(run.guardPhase, 'spawn');
      draw();
      assert.ok(view.effects.labels.has('无敌'));
      const twin = run.bosses[1];
      if (stage === 6) {
        assert.ok(view.effects.labels.has('镇天帝君') && view.effects.labels.has('司雷帝君'));
        assert.notEqual(view.bodies.get(boss).key, view.bodies.get(twin).key);
        twin.spawn = 0;
        twin.reflect = 2;
        draw();
        assert.ok(view.effects.labels.has('无敌') && view.effects.labels.has('反伤'));
        twin.reflect = 0;
      }
      boss.spawn = 0;
      boss.shield = boss.haste = 1;
      run.storm(); run.storm(); run.storm();
      draw();
      assert.ok(view.ground.labels.has('封') && view.ground.labels.has('!'));
      run.stormCd = 10;
      for (let i = 0; i < 90; i++) { run.time += 1 / 60; run.waves(1 / 60); }
      boss.shield = 0;
      run.hit(boss, 1e6);
      draw();
      assert.equal(run.guardPhase, 'shield');
      assert.ok(view.effects.labels.has('无敌') && view.effects.labels.has('回天 +' + boss.maxHp * .3));
      assert.ok(!view.ground.labels.has('封') && run.rifts.some(r => r.zone && r.left < 0));
      assert.ok(view.fx.some(f => f.type === 'strike' && f.zone));
      boss.shield = 0;
      boss.reflectWarn = 1.2;
      draw();
      assert.equal(run.guardPhase, 'reflectWarn');
      assert.ok(view.effects.labels.has('收招'));
      boss.reflectWarn = 0;
      boss.reflect = 5;
      run.player.invul = 0;
      run.hit(boss, 50);
      motion.matches = true;
      draw();
      assert.equal(run.guardPhase, 'reflect');
      assert.ok(view.effects.labels.has('反伤') && [...view.effects.labels].some(s => String(s).startsWith('反伤 −')));
      motion.matches = false;
      boss.reflect = 0;
      assert.equal(run.guardPhase, '');
      draw();
      assert.ok(!['无敌', '收招', '反伤'].some(s => view.effects.labels.has(s)));
      if (stage >= 2) {
        const skill = run.art.forms[stage - 2];
        const frames = Math.round((.5 + (skill.hits - 1) * run.art.pulse) * 60);
        for (let i = 0; i < frames; i++) {
          run.time += 1 / 60;
          run.act(1 / 60, { divine: i === 0 });
          if (i % 5 === 0) draw();
          if (i === 0) assert.equal(view.rites[0].type, 'invoke');
          if (i === 29) {
            draw();
            assert.ok(view.rites.some(f => f.type === 'smite' && f.kind === kind && f.index === 0));
            assert.equal(!!view.el.style.transform, kind !== 'fire');
          }
        }
        draw();
        assert.ok(view.rites.some(f => f.last && f.stage === stage && f.index === skill.hits - 1));
        assert.equal(!!view.el.style.transform, stage >= 4 || kind !== 'fire');
        motion.matches = true;
        draw();
        assert.equal(view.el.style.transform, '');
        motion.matches = false;
        run.time += 1;
        draw();
        assert.equal(view.rites.length, 0);
      }
      boss.hp = 0;
      if (twin) {
        draw();
        assert.ok(!view.effects.labels.has('镇天帝君') && view.effects.labels.has('司雷帝君'));
        assert.equal(view.bodies.get(boss).root.visible, false);
        twin.hp = 0;
      }
      run.ascend();
      for (const matches of [true, false]) {
        motion.matches = matches;
        for (const left of [YunTrial.RISE, 2.3, 1.8, .25]) { run.rise = left; draw(); }
      }
      run.rise = 0;
    }
  });
}
