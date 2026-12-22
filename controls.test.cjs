'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');
require('./trial.js');

// 走 app.js 的事件监听和真实战斗帧，只替代页面、渲染和时钟。
function play(touch, portrait = false) {
  const nodes = new Map(), abilities = ['attack', 'dash', 'spell', 'divine'];
  const viewport = { content: 'width=device-width, initial-scale=1' };
  const listen = { addEventListener(type, fn) { this[type] = fn; } };
  function el(id) {
    if (!nodes.has(id)) nodes.set(id, {
      ...listen, id, style: { setProperty() {} }, dataset: {}, children: [], firstElementChild: { style: {} },
      classList: { toggle() {}, remove() {}, add() {}, contains: name => name === 'ability' && abilities.includes(id) },
      closest() { return abilities.includes(id) ? this : null; },
      querySelector: () => ({}), querySelectorAll: () => abilities.map(el),
      setAttribute() {}, append() {}, replaceChildren() {}, setPointerCapture() {},
      close() {}, focus() {}, pause() {}, async play() {}
    });
    return nodes.get(id);
  }
  let frame, now = 0, game, input;
  const window = { ...listen, screen: {} }, battle = el('battle');
  Object.assign(battle, { clientWidth: 800, clientHeight: 360 });
  runInNewContext(readFileSync(require.resolve('./app.js'), 'utf8'), {
    window, document: { ...listen, getElementById: el, createElement: el, querySelector: () => viewport },
    matchMedia: q => ({ ...listen, matches: touch && (!q.includes('portrait') || portrait) }),
    performance: { now: () => now }, requestAnimationFrame(fn) { frame = fn; }, cancelAnimationFrame() {},
    YunTrial, YunLan: () => ({}), YunView: class {
      reset() {} resize() {} notify() {}
      aimAt(x, y) { return { aimX: x, aimZ: y }; }
      draw(run, aim) { game = run; input = aim; }
    }
  });
  el('start').onclick();
  return {
    el, window, game, viewport,
    point(type, id, x, y, target = 'battle') {
      battle[type]({ pointerType: touch ? 'touch' : 'mouse', pointerId: id, clientX: x, clientY: y,
        button: 0, target: el(target), preventDefault() {} });
    },
    step() {
      frame(now += 17);
      return [input.mx, input.mz, input.aimX, input.aimZ, input.fire];
    }
  };
}

test('双指：左摇杆移动和转向，右手滑动不改方向，松开左手原地连发', () => {
  const { point, step, game } = play(true);
  point('pointerdown', 1, 100, 200);
  point('pointermove', 1, 100, 168);
  assert.deepEqual(step(), [0, -1, 0, -9, false]);
  point('pointerdown', 2, 730, 280, 'attack');
  point('pointermove', 2, 612, 315);
  assert.deepEqual(step(), [0, -1, 0, -9, true]);
  assert.equal(game.shots[0].az, -1);
  point('pointermove', 1, 132, 200);
  assert.deepEqual(step(), [1, 0, 9, 0, true]);
  point('pointerup', 1);
  assert.deepEqual(step(), [0, 0, 9, 0, true]);
  point('pointercancel', 2);
  assert.deepEqual(step(), [0, 0, 9, 0, false]);
});

test('网页旋转横屏：左手轻推控制速度，回中保留朝向，右键短点不丢招', () => {
  const { point, step } = play(true, true);
  point('pointerdown', 1, 160, 100);
  point('pointermove', 1, 160, 84);
  assert.deepEqual(step(), [-.5, 0, -9, 0, false]);
  point('pointermove', 1, 159, 101);
  point('pointerdown', 2, 80, 730, 'attack');
  point('pointerup', 2);
  assert.deepEqual(step(), [0, 0, -9, 0, true]);
  assert.deepEqual(step(), [0, 0, -9, 0, false]);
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
