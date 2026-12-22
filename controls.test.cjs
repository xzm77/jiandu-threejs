'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');
require('./trial.js');

// 走 app.js 的事件监听和真实战斗帧，只替代页面、渲染和时钟。
function play(touch, portrait = false, entry = 'start', preview) {
  const nodes = new Map(), abilities = ['attack', 'dash', 'spell', 'divine'];
  const viewport = { content: 'width=device-width, initial-scale=1' };
  const listen = { addEventListener(type, fn) { this[type] = fn; } };
  function el(id) {
    if (!nodes.has(id)) nodes.set(id, {
      ...listen, id, style: { setProperty() {} }, dataset: {}, children: [], firstElementChild: { style: {} },
      classList: { toggle() {}, remove() {}, add() {}, contains: name => name === 'ability' && abilities.includes(id) },
      closest() { return abilities.includes(id) || id === 'practiceToggle' ? this : null; },
      querySelector: () => ({}), querySelectorAll: () => abilities.map(el),
      setAttribute(name, value) { this[name] = String(value); }, append() {}, replaceChildren() {}, setPointerCapture() {},
      close() {}, focus() {}, pause() {}, async play() {}
    });
    return nodes.get(id);
  }
  let frame, now = 0, game, input;
  const window = { ...listen, screen: {} }, battle = el('battle');
  Object.assign(battle, { clientWidth: 800, clientHeight: 360 });
  runInNewContext(readFileSync(require.resolve('./app.js'), 'utf8'), {
    window, document: { ...listen, body: { dataset: { preview } }, getElementById: el, createElement: el, querySelector: () => viewport },
    matchMedia: q => ({ ...listen, matches: touch && (!q.includes('portrait') || portrait) }),
    performance: { now: () => now }, requestAnimationFrame(fn) { frame = fn; }, cancelAnimationFrame() {},
    YunTrial, YunLan: () => ({}), YunView: class {
      reset() {} resize() {} notify() {}
      aimAt(x, y) { return { aimX: x, aimZ: y }; }
      draw(run, aim) { game = run; input = aim; }
    }
  });
  el(entry).onclick();
  return {
    el, window, game, viewport,
    point(type, id, x, y, target = 'battle', buttons = {}) {
      battle[type]({ pointerType: touch ? 'touch' : 'mouse', pointerId: id, clientX: x, clientY: y,
        button: type === 'pointermove' ? -1 : 0, ...buttons, target: el(target), preventDefault() {} });
    },
    step() {
      frame(now += 17);
      return [input.mx, input.mz, input.aimX, input.aimZ, input.fire];
    }
  };
}

test('天罚体验版预选雷修，试演从金丹开始并带满传导与回流', () => {
  const { game, el } = play(false, false, 'practice', 'thunder');
  assert.equal(game.kind, 'thunder');
  assert.equal(game.stage, 2);
  assert.deepEqual([game.ranks.charge, game.ranks.chain, game.ranks.converge], [2, 3, 3]);
  assert.match(el('intro').innerHTML, /紫霄天罚道/);
  assert.equal(el('spellName').textContent, '紫霄雷光波');
  assert.equal(el('attackName').textContent, '雷链');
  assert.equal(game.enemies.filter(e => e.kind === 'brute' && e.z === 0 && e.x > 0).length, 3);
});

test('雷修左键长按时右键发波，准星后续转向不扫射，右键未松也能断链', () => {
  const { game, point, step } = play(false, false, 'start', 'thunder');
  game.beginWave(2);
  game.spawn('brute', { x: 5, z: 0 });
  game.spawn('brute', { x: 8, z: 0 });
  point('pointerdown', 1, 5, 0);
  step();
  assert.equal(game.tether.length, 2);
  point('pointermove', 1, 5, 0, 'battle', { button: 2, buttons: 3 });
  step();
  assert.equal(game.player.surge, 2);
  point('pointermove', 1, 0, 6);
  assert.equal(step()[4], true);
  assert.deepEqual([game.player.az, game.spell.ax, game.spell.az], [1, 1, 0]);
  point('pointermove', 1, 0, 6, 'battle', { button: 0, buttons: 2 });
  assert.equal(step()[4], false);
  assert.equal(game.tether, null);
  for (let i = 0; i < 7; i++) step();
  assert.equal(game.kills, 2);
});

test('触控雷链拖动可指定雷光波方向，取消攻击不打断已经出手的绝技', () => {
  const { game, point, step } = play(true, false, 'start', 'thunder');
  game.beginWave(2);
  const left = game.spawn('brute', { x: -6, z: 0 });
  game.spawn('brute', { x: 3, z: 0 });
  point('pointerdown', 2, 730, 280, 'attack');
  point('pointermove', 2, 665, 280);
  point('pointerdown', 3, 610, 225, 'spell');
  step();
  assert.deepEqual(game.tether, [left]);
  assert.equal(game.spell.ax, -1);
  point('pointercancel', 2);
  step();
  assert.equal(game.tether, null);
  for (let i = 0; i < 8; i++) step();
  assert.equal(left.hp, 0);
  assert.equal(game.kills, 1);
});

test('双指：左手移动不转向，右手拖动瞄准，松开左手仍可原地连发', () => {
  const { point, step, game } = play(true);
  point('pointerdown', 1, 100, 200);
  point('pointermove', 1, 100, 168);
  assert.deepEqual(step(), [0, -1, 9, 0, false]);
  point('pointerdown', 2, 730, 280, 'attack');
  point('pointermove', 2, 612, 280);
  assert.deepEqual(step(), [0, -1, -9, 0, true]);
  assert.equal(game.shots[0].ax, -1);
  point('pointermove', 1, 132, 200);
  assert.deepEqual(step(), [1, 0, -9, 0, true]);
  point('pointermove', 2, 730, 230);
  assert.deepEqual(step(), [1, 0, 0, -9, true]);
  point('pointerup', 1);
  assert.deepEqual(step(), [0, 0, 0, -9, true]);
  point('pointercancel', 2);
  assert.deepEqual(step(), [0, 0, 0, -9, false]);
});

test('网页旋转横屏：两个触点使用同一坐标系，松开攻击不打断移动', () => {
  const { point, step } = play(true, true);
  point('pointerdown', 1, 160, 100);
  point('pointermove', 1, 160, 84);
  assert.deepEqual(step(), [-.5, 0, 9, 0, false]);
  point('pointerdown', 2, 80, 730, 'attack');
  point('pointermove', 2, 120, 730);
  assert.deepEqual(step(), [-.5, 0, 0, -9, true]);
  point('pointerup', 2);
  assert.deepEqual(step(), [-.5, 0, 0, -9, false]);
});

test('右手轻点攻击近敌，细微抖动不抢瞄准，短按不丢招', () => {
  const { point, step, game } = play(true);
  game.spawn('imp', { x: 0, z: -4 });
  point('pointerdown', 2, 730, 280, 'attack');
  point('pointermove', 2, 732, 281);
  point('pointerup', 2);
  assert.deepEqual(step(), [0, 0, 0, -4, true]);
  assert.equal(game.shots[0].az, -1);
  assert.deepEqual(step(), [0, 0, 0, -9, false]);
});

test('境界试演可收起再展开，点击标题不会启动摇杆或重置试演', () => {
  for (const touch of [true, false]) {
    const { point, el, game } = play(touch, false, 'practice');
    const toggle = el('practiceToggle'), panel = el('practicePanel');
    assert.equal(el('practiceTools').hidden, false);
    assert.equal(panel.hidden, false);
    const rise = game.rise;
    for (const folded of [true, false]) {
      point('pointerdown', 1, 60, 90, 'practiceToggle');
      assert.equal(el('leftStick').hidden, true);
      point('pointerup', 1);
      toggle.onclick();
      assert.equal(panel.hidden, folded);
      assert.equal(toggle['aria-expanded'], String(!folded));
      assert.equal(game.rise, rise);
    }
  }
});

test('键鼠：按 W 移动不转向，鼠标瞄准、左键攻击与松开不受触控影响', () => {
  const { point, step, window, viewport } = play(false);
  window.keydown({ code: 'KeyW' });
  point('pointermove', 1, 9, 0);
  assert.deepEqual(step(), [0, -1, 9, 0, false]);
  point('pointerdown', 1, -7, 2);
  assert.deepEqual(step(), [0, -1, -7, 2, true]);
  point('pointermove', 1, 5, 4);
  assert.deepEqual(step(), [0, -1, 5, 4, true]);
  point('pointerup', 1);
  assert.deepEqual(step(), [0, -1, 5, 4, false]);
  assert.doesNotMatch(viewport.content, /user-scalable/);
});

test('手机战斗中拦截攻击连点和缩放手势，返回山门恢复页面设置', () => {
  const { el, viewport } = play(true);
  assert.match(viewport.content, /maximum-scale=1, user-scalable=no/);
  for (const event of ['dblclick', 'gesturestart', 'touchend']) {
    let blocked = false;
    el('battle')[event]({ target: el('attack'), cancelable: true, preventDefault() { blocked = true; } });
    assert.equal(blocked, true);
  }
  el('exitPractice').onclick();
  assert.equal(viewport.content, 'width=device-width, initial-scale=1');
});

test('飞升双帝血条独立，击败镇天后司雷保持第二条位置', () => {
  const { el, game, step } = play(true);
  assert.ok(el('twinTrack').hidden);
  game.beginWave(6);
  game.restore();
  game.beginTrial();
  step();
  assert.equal(el('waveName').textContent, '镇天帝君');
  assert.equal(el('twinName').textContent, '司雷帝君');
  assert.equal(el('twinTrack').hidden, false);
  game.bosses[0].hp = 0;
  game.bosses[1].hp *= .75;
  step();
  assert.equal(el('time').textContent, '已伏');
  assert.equal(el('twinHp').textContent, '75%');
  assert.equal(el('twinFill').style.transform, 'scaleX(0.75)');
});
