'use strict';
require('./trial.js');
const { Trial } = globalThis.YunTrial;

const round = n => Math.round(n * 1000) / 1000;
const point = p => ({ x: round(p.x), z: round(p.z) });
const facing = p => ({ ...point(p), ax: round(p.ax), az: round(p.az) });

function enemyView(e) {
  const out = { id: e.id, kind: e.kind, ...facing(e), r: e.r, hp: Math.max(0, e.hp), maxHp: e.maxHp,
    moving: e.moving, spawn: round(Math.max(0, e.spawn)), hit: round(e.hit), attack: round(e.attack),
    frozen: round(Math.max(0, e.frozen)), stun: round(Math.max(0, e.stun)), warning: round(Math.max(0, e.warning)),
    shield: round(Math.max(0, e.shield)), haste: round(Math.max(0, e.haste)) };
  if (e.marks !== undefined) out.marks = e.marks && { ...e.marks };
  if (e.warning > 0) {
    out.intent = e.intent;
    out.windup = e.windup;
    if (e.intent === 'rush') out.target = point(e.target);
  }
  if (e.kind === 'boss') {
    out.rage = e.rage;
    out.reflectWarn = round(e.reflectWarn);
    out.reflect = round(e.reflect);
  }
  return out;
}

function heroView(h) {
  return {
    id: h.id, name: h.name, kind: h.kind, player: { ...h.player }, ranks: { ...h.ranks },
    choices: [...h.choices], rerolls: h.rerolls, shots: h.shots.map(s => ({ ...facing(s), ultimate: s.ultimate })),
    orbit: h.orbit.map(o => ({ ...point(o), dir: round(o.dir) })), tether: h.tether?.map(e => e.id),
    spell: h.spell && { ...h.spell }, divine: h.divine && { ...h.divine },
    kills: h.slain, damage: h.dealt, saves: h.saves, rescue: round(h.rescue), gone: h.gone
  };
}

class Team extends Trial {
  constructor(members, { random = Math.random } = {}) {
    super(null, { random });
    if (members.length < 1 || members.length > 4) throw new RangeError('试炼人数为 1 至 4 人');
    this.events = [];
    this.notify = (type, data) => this.record(null, type, data);
    this.wait = this.nextEnemyId = 0;
    this.lastCast = null;
    members.forEach(({ id, name, kind }, i) => {
      const h = this.addFighter(kind, (type, data) => this.record(id, type, data));
      Object.assign(h, { id, name, saves: 0, rescue: 0, gone: false });
      if (members.length > 1) {
        const a = i * Math.PI * 2 / members.length;
        h.player.x = Math.cos(a) * 1.8;
        h.player.z = Math.sin(a) * 1.8;
      }
    });
    this.rebalance();
    this.opening();
  }

  record(id, type, data = {}) {
    if (type === 'kill') data = { ...point(data), kind: data.kind };
    else if (type === 'learn') data = { key: data.key, link: data.link ? { ...data.link } : null };
    else {
      data = { ...data };
      for (const k of ['x', 'z', 'tx', 'tz', 'dx', 'dz']) if (k in data) data[k] = round(data[k]);
    }
    this.events.push({ id, type, data });
  }

  // 倒地不减难度；永久离场才按剩余人数缩放，并保留在场怪物的剩余血量比例。
  rebalance() {
    for (const e of this.enemies) this.scaleHealth(e);
  }

  scaleHealth(e) {
    const hp = Math.round(e.baseHp * (1 + this.extra * (e.kind === 'boss' ? .8 : .28)));
    e.hp = Math.ceil(e.hp * hp / e.maxHp);
    e.maxHp = hp;
  }

  spawn(kind, pos) {
    const e = super.spawn(kind, pos);
    e.id = ++this.nextEnemyId;
    e.baseHp = e.maxHp;
    this.scaleHealth(e);
    return e;
  }

  act(dt, inputs) {
    for (const h of this.heroes) {
      if (!h.player.hp) continue;
      const cast = h.act(dt, inputs.get(h.id) || {});
      if (cast && this.state === 'fight') this.combine(h);
      if (this.state !== 'fight') return;
    }
    for (const h of this.heroes) {
      if (!h.player.hp && !h.gone) this.rescue(h, dt);
    }
  }

  combine(hero) {
    const prev = this.lastCast;
    if (!prev || prev.hero === hero || this.time - prev.time > 1.5) {
      this.lastCast = { hero, time: this.time };
      return;
    }
    this.lastCast = null;
    this.notify('combo', { name: '两仪诛邪阵' });
    this.darts.length = 0;
    for (const e of this.enemies) {
      prev.hero.hit(e, 34);
      hero.hit(e, 34);
    }
  }

  down(h) {
    if (h.kind === 'thunder') h.player.surge = 0;
    Object.assign(h.player, { hp: 0, moving: false, dash: 0, invul: 0, ward: 0, attack: 0, hit: 0 });
    h.shots.length = h.orbit.length = 0;
    h.tether = h.spell = h.divine = null;
    h.rescue = 0;
    if (this.lastCast?.hero === h) this.lastCast = null;
    if (this.heroes.every(other => !other.player.hp)) {
      this.state = 'lost';
      this.wait = 0;
      for (const other of this.heroes) other.choices.length = 0;
    }
  }

  ascend() {
    this.lastCast = null;
    for (const h of this.heroes) h.rescue = 0;
    super.ascend();
  }

  rescue(h, dt) {
    const helper = this.nearest(h.player), p = h.player;
    if (Math.hypot(helper.player.x - p.x, helper.player.z - p.z) > 2.4) {
      h.rescue = 0;
      return;
    }
    h.rescue += dt / 1.5;
    if (h.rescue < 1 - 1e-9) return;
    h.rescue = 0;
    helper.saves++;
    p.hp = Math.ceil(p.maxHp * .4);
    p.invul = 2;
    h.notify('heal', { x: p.x, z: p.z, gain: p.hp });
  }

  depart(id) {
    const h = this.heroes.find(h => h.id === id);
    if (!h || h.gone || this.state === 'won' || this.state === 'lost') return false;
    h.gone = true;
    h.choices.length = 0;
    this.down(h);
    if (this.state !== 'lost') this.rebalance();
    if (this.state === 'choose') this.finishChoices();
    return true;
  }

  pending(id) {
    if (this.state === 'choose') return this.heroes.find(h => h.id === id && h.choices.length);
  }

  choose(id, index) {
    const h = this.pending(id);
    if (!Number.isInteger(index) || !h?.choices[index]) return false;
    h.choose(index);
    return true;
  }

  reroll(id) {
    const h = this.pending(id);
    if (!h?.rerolls) return false;
    h.offer(true);
    return true;
  }

  finishChoices() {
    super.finishChoices();
    if (this.state === 'fight') this.wait = 0;
  }

  step(dt, inputs = new Map()) {
    if (this.state === 'choose') {
      this.wait -= dt;
      if (this.wait <= 1e-9) {
        for (const h of this.heroes) if (h.choices.length) h.choose(0);
      }
      return;
    }
    super.step(dt, inputs);
    if (this.state === 'choose') this.wait = 10;
  }

  snapshot() {
    const { state, time, stage, waveLeft, rise, kills, level, xp, wait, events } = this;
    this.events = [];
    return {
      state, time, stage, waveLeft, rise, kills, level, xp, wait: round(wait),
      enemies: this.enemies.filter(e => e.hp > 0 || e.kind === 'boss').map(enemyView),
      darts: this.darts.map(d => ({ ...point(d), vx: round(d.vx), vz: round(d.vz) })),
      drops: this.drops.map(d => ({ ...point(d), xp: d.xp })),
      seals: this.seals.map(s => ({ ...point(s), radius: s.radius, progress: round(s.progress) })),
      rifts: this.rifts.map(r => ({ ...point(r), radius: r.radius, delay: r.delay, left: round(r.left), boon: r.boon, zone: r.zone })),
      heroes: this.heroes.map(heroView), events
    };
  }
}

module.exports = { Team };
