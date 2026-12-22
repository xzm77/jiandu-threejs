// 战斗在 XZ 平面按固定步长推进；不依赖渲染帧率和浏览器事件。
globalThis.YunTrial = (() => {
  'use strict';

  const RADIUS = 16, TAU = Math.PI * 2, RISE = 2.6, DIVINE_CD = 20;
  const BOSS_STORM_POWER = 1.2, WARD_TIME = 4, MIRROR_WARN = 1.2, MIRROR_TIME = 5;
  const DASH_TIME = .15, DASH_SPEED = 28;
  // 元婴后可频繁闪避，免伤只覆盖位移本身，不能靠连闪常驻。
  const dashGuard = stage => stage >= 3 ? DASH_TIME : .4;
  const guardOrder = ['reflect', 'reflectWarn', 'shield', 'spawn'];
  const rushTime = e => e.kind === 'boss' ? .4 : .36;
  const waves = [
    { realm: '炼气', name: '山门妖潮', seconds: 40, guard: '镇岳蛮将', hp: 3000, r: 1.02, pattern: ['rush', 'fan', 'rush'] },
    { realm: '筑基', name: '两仪灵阵', seconds: 46, guard: '摄魂灯使', hp: 7200, r: .96, pattern: ['fan', 'nova', 'fan', 'storm'] },
    { realm: '金丹', name: '风雷渡口', seconds: 52, guard: '破霄雷君', hp: 16200, r: 1.24, pattern: ['storm', 'rush', 'nova', 'fan'] },
    { realm: '元婴', name: '断空劫阵', seconds: 56, guard: '覆海魔尊', hp: 28800, r: 1.32, pattern: ['rush', 'nova', 'rush', 'storm'] },
    { realm: '化神', name: '长空云海', seconds: 60, guard: '吞云妖君', hp: 54000, r: 1.45, pattern: ['fan', 'rush', 'nova', 'storm', 'nova'] },
    { realm: '渡劫', name: '九霄雷池', seconds: 66, guard: '九曜劫尊', hp: 75600, r: 1.5, pattern: ['storm', 'nova', 'rush', 'storm', 'fan'] },
    { realm: '飞升', name: '白玉天门', seconds: 72, guard: '天门双帝', twins: ['镇天帝君', '司雷帝君'],
      hp: 72000, r: 1.38, pattern: ['rush', 'nova', 'rush', 'fan'], rangedPattern: ['fan', 'storm', 'fan', 'nova'] }
  ];
  const speedFor = (stage, stride) => 6.6 * (1 + stride * .12) * (stage >= 3 ? 1.2 : 1) * (stage >= 6 ? 1.2 : 1);
  const divineLimit = stage => stage < 2 ? 0 : stage < 4 ? 1 : stage < 6 ? 2 : 3;
  const arts = {
    sword: { name: '剑修', path: '青锋', color: '#62ffe0', innate: 'pierce',
      pages: ['wheel', 'split', 'rain', 'pierce'],
      shot: '飞剑连发，贯穿群敌', spell: '万剑归宗', guide: '朝准星连续打出六轮剑雨，可转向扫射。',
      pulse: .7, forms: [
        { name: '天剑镇岳', hits: 1, guide: '巨剑砸向场心，扫清妖弹，内圈伤害翻倍。' },
        { name: '双剑逐魄', hits: 2, guide: '天剑镇岳后再追斩一剑，优先锁定守关者。' },
        { name: '三才开天', hits: 3, guide: '首剑镇场清弹，后两剑接连追斩守关者或近敌。' },
        { name: '四象破劫', hits: 4, guide: '四剑接续追斩，首尾两剑震散全场妖弹。' },
        { name: '五剑天门', hits: 5, guide: '五剑开天，首尾清弹，末剑扩大范围、伤害翻倍。' }
      ],
      power: 18, interval: .18, speed: 27 },
    fire: { name: '符修', path: '离火', color: '#ffb645', innate: 'blast',
      pages: ['ward', 'glyph', 'blast', 'chain'],
      shot: '火符爆裂，灼伤一片', spell: '焚天印', guide: '在准星处落下火印，持续焚烧阵中敌人。',
      pulse: .8, forms: [
        { name: '八荒封魔', hits: 3, guide: '八符结阵，镇压全场三轮，定住小妖，末击引爆。' },
        { name: '缚妖焚阵', hits: 5, guide: '将小妖吸向阵心，连续镇压五轮，末击引爆。' },
        { name: '红莲劫火', hits: 7, guide: '持续聚妖，七轮焚阵，最后一轮引爆红莲。' },
        { name: '九曜焚空', hits: 9, guide: '九轮聚妖焚阵，末击引爆并清除全场妖弹。' },
        { name: '仙篆归一', hits: 11, guide: '十一轮聚妖，末击双倍引爆，焚尽全场妖弹。' }
      ],
      power: 41, interval: .38, speed: 19 },
    thunder: { name: '雷修', path: '紫霄天罚道', color: '#c8adff', innate: 'chain',
      pages: ['charge', 'converge', 'chain', 'peal'],
      shot: '长按雷链叠印，三印落雷', spell: '紫霄雷光波', guide: '锁定出手方向，聚气 0.15 秒后贯穿至场边，波心伤害 ×1.5，震散沿途妖弹。雷涌 2 秒内雷链主击必落雷，神通增伤 30%。',
      pulse: .65, forms: [
        { name: '太霄天罚', hits: 1, power: 1365, radius: 3.2, guide: '蓄势半秒，五雷齐落，主雷优先重击守关者。' },
        { name: '紫电护元', hits: 1, power: 1755, radius: 4.2, guide: '五雷齐落，震散身边妖弹。' },
        { name: '万雷朝宗', hits: 1, power: 2535, radius: 5.6, guide: '强化主雷，扩大护体雷圈，可连施两次。' },
        { name: '劫雷天引', hits: 1, power: 2925, radius: 6.4, guide: '五雷重击，震散全场妖弹。' },
        { name: '神霄灭世', hits: 1, power: 3315, radius: 7.2, guide: '七雷齐落，震散全场妖弹。' }
      ],
      power: 27, interval: .26, windup: .15 }
  };

  const books = {
    pierce: { name: '穿云诀', cap: 3, text: '每发主攻可再贯穿 1 个敌人。' },
    split:  { name: '分光剑影', cap: 2, text: '主攻额外射出两道侧击，各造成 55% 伤害。' },
    blast:  { name: '离火咒', cap: 3, text: '命中引爆，波及近敌。每重扩大爆炸范围。' },
    chain:  { name: '引雷术', cap: 3, text: '命中后向近敌传导雷电。首重 2 次，此后每重 +1 次。' },
    wheel:  { name: '剑光护体', cap: 3, text: '每重多两柄游剑，忽近忽远斩击近敌。剑雨期间向外扫荡。' },
    rain:   { name: '剑潮诀', cap: 3, text: '万剑归宗每重多射两轮贯穿剑雨。' },
    ward:   { name: '金身符', cap: 3, text: '施放焚天印时免伤 1.5 秒，每升一重延长 0.5 秒。' },
    glyph:  { name: '叠焰符', cap: 3, text: '火符叠印，每重提升主攻和溅射威力 65%。' },
    charge: { name: '蓄雷印', cap: 3, text: '三印天罚的额外伤害由 150% 提至 225% / 450% / 675%。连锁目标减半。' },
    converge: { name: '万雷归一', cap: 3, text: '主目标引爆时，每道未传出的雷电追加伤害由落雷基础威力的 15% 提至 20% / 25% / 30%。' },
    peal:   { name: '震霄诀', cap: 3, text: '每重提升雷光波 100 点基础威力，波心提升 150 点，神通主雷提升 195 点。' },
    frost:  { name: '寒玉诀', cap: 2, text: '命中减速 25%，持续 1.6 秒。对首领效果减半。' },
    power:  { name: '破军', cap: 5, text: '全部伤害加成 +25%。' },
    haste:  { name: '疾风诀', cap: 4, text: '主攻射速加成 +24%。' },
    crit:   { name: '会心', cap: 4, text: '会心率 +16%，会心造成双倍伤害。' },
    stride: { name: '踏云步', cap: 3, text: '移速 +12%。元婴前闪避冷却再缩短 0.35 秒。' },
    echo:   { name: '回响', cap: 3, text: '绝技基础冷却缩短 2 秒，并立即刷新绝技。' },
    magnet: { name: '纳灵经', cap: 3, text: '吸灵范围 +2.5，每吸收一个灵珠回复 1 点气血。' },
    body:   { name: '长生诀', cap: 4, text: '气血上限 +25，立刻回复 40 点气血。' }
  };
  const common = ['frost', 'power', 'haste', 'crit', 'stride', 'echo', 'magnet', 'body'];
  const pagesFor = kind => [...arts[kind].pages, ...common];
  const bonds = [
    { a: 'pierce', b: 'split', name: '万剑同归', text: '侧击也造成全额伤害' },
    { a: 'blast', b: 'chain', name: '雷火劫', text: '连锁末端再引发一次爆炸' },
    { a: 'wheel', b: 'frost', name: '霜华阵', text: '游剑伤害翻倍，范围扩大' },
    { a: 'ward', b: 'body', name: '金刚法身', text: '施放神通也能触发金身符' },
    { a: 'glyph', b: 'haste', name: '逐魂焰', text: '焚天印每轮追随阵中最近的敌人' },
    { a: 'peal', b: 'echo', name: '护体雷池', text: '雷涌期间持续震散近身妖弹' }
  ];
  const bondsFor = kind => {
    const pages = pagesFor(kind);
    return bonds.filter(b => pages.includes(b.a) && pages.includes(b.b));
  };
  const foes = {
    imp:   { r: .47, hp: 21, speed: 2.3, touch: 11, xp: 1 },
    wisp:  { r: .52, hp: 39, speed: 2, touch: 9, xp: 2 },
    brute: { r: .79, hp: 110, speed: 1.78, touch: 17, xp: 3 },
    boss:  { speed: 2.65, touch: 23 }
  };
  const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  const angular = (a, radius) => ({ x: Math.cos(a) * radius, z: Math.sin(a) * radius });
  const countdown = (left, dt) => left > dt + 1e-9 ? left - dt : 0;
  function bound(p, r) {
    const d = Math.hypot(p.x, p.z);
    if (d > r) { p.x *= r / d; p.z *= r / d; }
    return p;
  }

  // 单机的 Trial 自身就是唯一的修士；联机时每位修士只持有自己的招式和构筑。
  class Fighter {
    constructor(kind, notify, arena) {
      this.notify = notify;
      if (!kind) return;
      this.arena = arena || this;
      this.kind = kind;
      this.art = arts[kind];
      this.slain = this.dealt = this.recoilAt = 0;
      this.rerolls = 2;
      this.ranks = Object.fromEntries(Object.keys(books).map(k => [k, k === this.art.innate ? 1 : 0]));
      this.choices = [];
      this.player = { x: 0, z: 0, ax: 1, az: 0, r: .47, hp: 110, maxHp: 110,
        dash: 0, dashCd: 0, spellCd: 0, divineCd: 0, divineSpent: 0, invul: 0, ward: 0, fireCd: 0, attack: 0, hit: 0, moving: false };
      this.shots = [];
      this.orbit = [];
      this.tether = this.spell = this.divine = null;
      this.slices = new WeakMap();
    }

    get damage() {
      return (1 + this.ranks.power * .25 + (this.arena.level - 1) * .035) * (this.arena.stage >= 2 ? 1.25 : 1);
    }
    get skillScale() { return this.arena.stage >= 6 ? .5 : 1; }
    get spellTime() { return (13 - 2 * this.ranks.echo) * this.skillScale; }
    get divineTime() { return DIVINE_CD * this.skillScale; }
    get dashTime() { return this.arena.stage >= 3 ? .5 : 2.2 - .35 * this.ranks.stride; }
    get links() { return bonds.filter(b => this.ranks[b.a] && this.ranks[b.b]); }
    // 只追究预警开始后主动放出的招式，不让停手前已铺下的火阵、追雷反噬玩家。
    get reflectable() {
      return this.arena.bosses.some(e => e.hp > 0 && (e.reflectWarn || e.reflect));
    }

    linkFor(k) {
      return !this.ranks[k] && bonds.find(b => (b.a === k && this.ranks[b.b]) || (b.b === k && this.ranks[b.a]));
    }

    offer(reroll = false) {
      if (reroll) {
        if (this.arena.state !== 'choose' || !this.choices.length || !this.rerolls) return;
        this.rerolls--;
      }
      const pool = pagesFor(this.kind).filter(k => this.ranks[k] < books[k].cap);
      const fresh = pool.filter(k => !this.choices.includes(k));
      const items = fresh.length >= 3 ? fresh : pool;
      // 首次悟道必见本命功法；之后有可选流派功法时至少保留一个位置，重悟仍优先换新。
      const school = this.art.pages.filter(k => items.includes(k));
      this.choices = [];
      if (school.length) {
        const first = this.arena.level === 2 && !reroll ? 0 : Math.floor(this.arena.random() * school.length);
        this.choices.push(items.splice(items.indexOf(school[first]), 1)[0]);
      }
      while (items.length && this.choices.length < 3) {
        this.choices.push(items.splice(Math.floor(this.arena.random() * items.length), 1)[0]);
      }
      if (this.choices.length) this.arena.state = 'choose';
    }

    choose(index) {
      const k = this.choices[index];
      if (this.arena.state !== 'choose' || !k) return;
      const link = this.linkFor(k);
      this.ranks[k]++;
      if (k === 'body') { this.player.maxHp += 25; this.heal(40); }
      if (k === 'echo') this.player.spellCd = 0;
      this.player.invul = Math.max(.55, this.player.invul);
      this.choices = [];
      this.arena.finishChoices();
      this.notify('learn', { key: k, link });
    }

    heal(value) {
      const p = this.player;
      if (!p.hp) return;
      const gain = Math.min(p.maxHp - p.hp, value);
      p.hp += gain;
      if (gain >= 4) this.notify('heal', { x: p.x, z: p.z, gain });
    }

    restore() {
      if (this.kind === 'thunder') this.player.surge = 0;
      const maxHp = 110 + this.ranks.body * 25 + (this.arena.stage >= 1 ? 40 : 0);
      Object.assign(this.player, { hp: maxHp, maxHp, invul: 1.25, ward: 0, hit: 0, dash: 0, attack: 0,
        dashCd: 0, spellCd: 0, divineCd: 0, divineSpent: 0, fireCd: 0, moving: false });
      this.shots.length = this.orbit.length = 0;
      this.tether = this.spell = this.divine = null;
    }

    hurt(value, reflected = false) {
      const p = this.player;
      if (!p.hp || p.invul > 0 || this.arena.state !== 'fight') return;
      if (reflected && this.arena.time < this.recoilAt) return;
      const amount = value * (this.arena.hard ? 1.35 : 1);
      const capped = reflected ? Math.max(1, Math.min(p.maxHp * .12, amount)) : amount;
      const damage = Math.round(capped * (this.arena.stage >= 5 ? .7 : 1));
      p.hp = Math.max(0, p.hp - damage);
      // 连击按攻击者单独限频；反伤不能给玩家刷出抵御弹幕的无敌帧。
      if (reflected) this.recoilAt = this.arena.time + .75;
      else p.invul = .75;
      p.hit = 1;
      this.notify('hurt', { x: p.x, z: p.z, damage, reflected });
      if (!p.hp) this.arena.down(this);
    }

    hit(e, base, reflectable = true, thunder) {
      const arena = this.arena;
      if (!this.player.hp || e.hp <= 0 || e.spawn > 0 || e.shield > 0 || arena.state !== 'fight') return;
      const crit = arena.random() < .05 + .16 * this.ranks.crit;
      // 首次破相锁在半血，回天和过量伤害都不计入本次战力。
      const floor = e.kind === 'boss' && !e.rage ? Math.ceil(e.maxHp / 2) : 0;
      const damage = Math.min(e.hp - floor, Math.round(base * this.damage * (crit ? 2 : 1)));
      const rebound = reflectable && e.reflect > 0;
      e.hp -= damage;
      this.dealt += damage;
      e.hit = 1;
      if (this.ranks.frost) {
        e.frost = Math.max(this.ranks.frost, e.frozen > 0 ? e.frost : 0);
        e.frozen = 1.6;
      }
      this.notify('hit', { x: e.x, z: e.z, damage, crit, kind: e.kind, thunder });
      if (floor && e.hp === floor) arena.enrage(e);
      if (e.hp > 0) {
        if (rebound) this.hurt(damage * .25, true);
        return;
      }
      if (e.marks) e.marks = null;
      this.slain++;
      arena.kills++;
      this.notify('kill', e);
      if (e.kind === 'boss') {
        // 最后一位守关者倒下才清弹，避免双帝战中途提前结算。
        if (arena.trialCleared) arena.darts.length = 0;
      } else {
        arena.drops.push({ x: e.x, z: e.z, xp: foes[e.kind].xp, magnet: false });
      }
    }

    blast(center, power, reflectable) {
      const radius = 1.6 + .68 * this.ranks.blast;
      this.notify('blast', { x: center.x, z: center.z, radius });
      for (const e of this.arena.enemies) {
        if (e !== center && dist(e, center) <= radius + e.r) this.hit(e, power * .82, reflectable);
      }
    }

    marksOn(e) {
      const mark = e.marks?.[this.me ?? this.id ?? 0];
      return mark && mark.until > this.arena.time ? mark.count : 0;
    }

    addMark(e, secondary, surge = false) {
      const count = surge ? 3 : Math.min(this.marksOn(e) + 1, secondary ? 2 : 3);
      e.marks ||= {};
      const owner = this.id ?? 0;
      if (count === 3) delete e.marks[owner];
      else e.marks[owner] = { count, until: this.arena.time + 5 };
      return count === 3;
    }

    conductor(from, touched, range) {
      let target, best = -1;
      for (const e of this.arena.enemies) {
        if (e.hp <= 0 || e.spawn > 0 || e.shield > 0 || touched.includes(e)) continue;
        const d = dist(from, e);
        if (d > range) continue;
        const marks = this.marksOn(e);
        if (marks > best || (marks === best && d < dist(from, target))) {
          target = e;
          best = marks;
        }
      }
      return target;
    }

    traceChain(aim) {
      const p = this.player;
      let first, best = Infinity;
      for (const e of this.arena.enemies) {
        if (e.hp <= 0 || e.spawn > 0 || e.shield > 0) continue;
        const x = e.x - p.x, z = e.z - p.z, forward = x * p.ax + z * p.az;
        const side = Math.abs(x * p.az - z * p.ax);
        if (forward < 0 || side > e.r + forward * .55) continue;
        // 同一方向上有多个目标时，允许把准星移到后排点名。
        const score = side + Math.abs(forward - aim) * .18;
        if (score < best) { first = e; best = score; }
      }
      if (!first) return [];
      const touched = [first];
      while (touched.length < this.ranks.chain + 2) {
        const next = this.conductor(touched.at(-1), touched, 8);
        if (!next) break;
        touched.push(next);
      }
      return touched;
    }

    discharge() {
      const { chain, charge, converge } = this.ranks, { tether, reflectable } = this;
      const strikes = [], unused = chain + 2 - tether.length;
      // 金丹前用轻击铺印，三印和雷涌仍按完整威力结算，避免连带削弱天罚与回流。
      const { stage } = this.arena;
      const linkPower = stage === 0 ? 5 : stage === 1 ? 8 : this.art.power;
      for (const [i, e] of tether.entries()) {
        if (!this.player.hp) return;
        const triggered = this.addMark(e, false, !i && this.player.surge > 0);
        let scale = i ? .8 : 1;
        if (triggered) {
          const back = i ? 0 : unused;
          scale += (charge ? 2.25 * charge : 1.5) * (i ? .5 : 1) + back * (15 + 5 * converge) / 100;
          this.notify('bolt', { x: e.x, z: e.z, judgment: true, main: !i, back });
          strikes.push(e);
        }
        this.hit(e, (triggered ? this.art.power : linkPower) * scale, reflectable, triggered && !i ? 1 : undefined);
        // 被秒杀的目标下一帧已不在链上，保留一次短暂的电痕。
        if (!e.hp) {
          const from = i ? tether[i - 1] : this.player;
          this.notify('arc', { x: from.x, z: from.z, tx: e.x, tz: e.z });
        }
        if (stage >= 2 && !i && !triggered && !e.hp && e.kind !== 'boss') {
          this.notify('bolt', { x: e.x, z: e.z, judgment: true, main: true });
          strikes.push(e);
        }
      }
      // 余弧共享去重表，只铺印，不加入持续雷链或再次放电。
      if (!strikes.length) return;
      const touched = tether.slice();
      let budget = 4;
      for (const from of strikes) {
        if (!budget || !this.player.hp) break;
        const next = this.conductor(from, touched, 6);
        if (!next) continue;
        budget--;
        touched.push(next);
        this.notify('arc', { x: from.x, z: from.z, tx: next.x, tz: next.z, secondary: true });
        this.addMark(next, true);
        this.hit(next, linkPower, reflectable);
      }
    }

    impact(s, first) {
      this.hit(first, s.power, s.reflectable);
      if (s.ultimate || !this.player.hp) return;
      const { chain, blast } = this.ranks;
      if (blast) this.blast(first, s.power, s.reflectable);
      if (!chain) return;
      const touched = [first];
      let last = first;
      for (let i = 0; i <= chain; i++) {
        let nearest, range = 4.8;
        for (const e of this.arena.enemies) {
          if (e.hp <= 0 || e.spawn > 0 || touched.includes(e)) continue;
          const d = dist(last, e);
          if (d < range) { nearest = e; range = d; }
        }
        if (!nearest) break;
        this.notify('arc', { x: last.x, z: last.z, tx: nearest.x, tz: nearest.z });
        this.hit(nearest, s.power * .8, s.reflectable);
        touched.push(nearest);
        last = nearest;
      }
      if (blast && last !== first) this.blast(last, s.power, s.reflectable);
    }

    shoot(ultimate = false, reflectable = this.reflectable) {
      const p = this.player, a = this.art, ranks = this.ranks;
      const count = ultimate ? 2 : ranks.split;
      p.attack = 1;
      for (let i = -count; i <= count; i++) {
        const angle = Math.atan2(p.az, p.ax) + i * (ultimate ? .075 : .17);
        const x = Math.cos(angle), z = Math.sin(angle);
        const offset = ultimate ? i * .46 : 0;
        this.shots.push({ x: p.x - z * offset, z: p.z + x * offset, ax: x, az: z,
          speed: ultimate ? 32 : a.speed, r: ultimate ? .35 : .22, ultimate, reflectable,
          power: ultimate ? 22 : a.power * (1 + ranks.glyph * .65) * (i && !ranks.pierce ? .55 : 1),
          pierce: ultimate ? 8 : ranks.pierce, touched: [] });
      }
      this.notify('shoot', { ultimate });
    }

    protect(seconds, allowWard) {
      const p = this.player;
      if (allowWard && this.ranks.ward) p.ward = 1 + this.ranks.ward * .5;
      p.invul = Math.max(p.invul, p.ward, seconds);
    }

    cast(aimX, aimZ) {
      const p = this.player;
      p.spellCd = this.spellTime;
      this.protect(.38, true);
      if (this.kind === 'thunder') {
        const aim = Math.hypot(aimX, aimZ);
        const ax = aim > .03 ? aimX / aim : p.ax, az = aim > .03 ? aimZ / aim : p.az;
        // 以出手点和朝向求射线与擂台的交点，聚气时走位、转向都不改变这条线。
        const dot = p.x * ax + p.z * az;
        const length = Math.sqrt(RADIUS ** 2 - p.x ** 2 - p.z ** 2 + dot ** 2) - dot;
        this.spell = { x: p.x, z: p.z, ax, az, length, radius: 2.1, core: .75,
          tick: this.art.windup, left: 1, reflectable: this.reflectable };
        p.surge = 2;
        p.attack = 1;
        this.notify('cast', { x: p.x, z: p.z, kind: this.kind });
        return;
      }
      this.arena.darts = this.arena.darts.filter(d => dist(d, p) > 5);
      const fire = this.kind === 'fire';
      const center = fire ? bound({ x: p.x + aimX, z: p.z + aimZ }, RADIUS - 1) : { x: p.x, z: p.z };
      this.spell = { ...center, radius: fire ? 4.6 : 9.5, tick: 0, reflectable: this.reflectable,
        left: fire ? 8 : 6 + 2 * this.ranks.rain };
      this.notify('cast', { x: p.x, z: p.z });
    }

    thunderWave(s) {
      const { x, z, ax, az, length, radius, core } = s;
      const offset = pos => {
        const dx = pos.x - x, dz = pos.z - z, forward = dx * ax + dz * az;
        return forward < 0 || forward > length ? Infinity : Math.abs(dx * az - dz * ax);
      };
      this.notify('beam', { x, z, ax, az, length, radius, core });
      this.arena.darts = this.arena.darts.filter(d => offset(d) > radius + .22);
      const power = 600 + 100 * this.ranks.peal;
      for (const e of this.arena.enemies) {
        if (!this.player.hp) break;
        if (e.hp <= 0 || e.spawn > 0 || e.shield > 0) continue;
        const side = offset(e);
        if (side > radius + e.r) continue;
        const center = side <= core + e.r;
        if (e.kind !== 'boss') e.stun = Math.max(e.stun, .8);
        this.hit(e, power * (center ? 1.5 : 1), s.reflectable, center && e.kind === 'boss' ? 2 : 1);
      }
    }

    channel(dt) {
      const s = this.spell;
      if (!s || (s.tick -= dt) > 1e-9) return;
      if (this.kind === 'sword') {
        this.shoot(true, s.reflectable);
        s.tick += .16;
      } else if (this.kind === 'thunder') {
        this.thunderWave(s);
      } else {
        if (this.ranks.glyph && this.ranks.haste) {
          let target, range = Infinity;
          for (const e of this.arena.enemies) {
            if (e.hp <= 0 || e.spawn > 0 || e.shield) continue;
            const d = dist(e, s);
            if (d <= s.radius + e.r && d < range) { target = e; range = d; }
          }
          if (target) { s.x = target.x; s.z = target.z; }
        }
        this.notify('burn', { x: s.x, z: s.z, radius: s.radius });
        for (const e of this.arena.enemies) {
          if (dist(e, s) > s.radius + e.r || e.spawn > 0 || e.hp <= 0) continue;
          this.hit(e, 50, s.reflectable);
        }
        s.tick += .38;
      }
      if (--s.left === 0) this.spell = null;
    }

    invoke() {
      const { player: p, kind, arena: { stage } } = this;
      if (this.divine || p.divineSpent >= divineLimit(stage)) return;
      // 多次神通共用一条回充队列，连续出招不重置第一格的进度。
      if (!p.divineSpent) p.divineCd = this.divineTime;
      p.divineSpent++;
      this.protect(.55, this.ranks.body);
      const form = this.art.forms[stage - 2];
      const center = kind === 'thunder' ? { x: p.x, z: p.z } : { x: 0, z: 0 };
      const radius = kind === 'sword' ? 8.5 : kind === 'fire' ? RADIUS : form.radius;
      this.divine = { ...center, radius, tick: .5, left: form.hits, index: 0, reflectable: this.reflectable, surge: p.surge > 0 };
      this.notify('invoke', { kind, stage, ...center, radius, index: 0 });
    }

    divineTargets(delay = 0) {
      const { arena, player } = this;
      return arena.enemies.filter(e => e.hp > 0 && e.spawn <= delay && e.shield <= delay)
        .sort((a, b) => (b.kind === 'boss') - (a.kind === 'boss') || dist(a, player) - dist(b, player));
    }

    smite(dt) {
      const s = this.divine;
      if (!s) return;
      const { kind, arena } = this;
      const { stage } = arena;
      if (kind === 'fire' && stage >= 3) {
        for (const e of arena.enemies) {
          if (e.kind === 'boss' || e.shield || e.spawn > 0 || e.hp <= 0) continue;
          e.rush = e.warning = 0;
          e.stun = Math.max(e.stun, dt);
          e.x *= 1 - 1.5 * dt;
          e.z *= 1 - 1.5 * dt;
        }
      }
      if ((s.tick -= dt) > 1e-9) return;
      if (kind === 'thunder') {
        s.x = this.player.x;
        s.z = this.player.z;
      }
      this.notify('smite', { kind, stage, index: s.index, last: s.left === 1, x: s.x, z: s.z, radius: s.radius });
      if (stage >= 5 && s.left === 1) arena.darts.length = 0;
      if (kind === 'sword') {
        if (!s.index) arena.darts.length = 0;
        for (const e of arena.enemies) {
          const inside = dist(e, s) <= s.radius + e.r;
          if (!s.index) this.hit(e, inside ? 960 : 480, s.reflectable);
          else if (inside) this.hit(e, stage >= 6 && s.left === 1 ? 1000 : 500, s.reflectable);
        }
        if (s.left > 1) {
          // 第一剑清场后，追剑仍可瞄准落剑前会现身或退盾的敌人。
          const target = this.divineTargets(this.art.pulse)[0];
          s.x = target?.x ?? 0;
          s.z = target?.z ?? 0;
          s.radius = stage >= 6 && s.left === 2 ? 6.4 : 4.2;
        }
      } else if (kind === 'fire') {
        for (const e of arena.enemies) {
          if (e.kind !== 'boss' && !e.shield && e.spawn <= 0) e.stun = .9;
          const burst = (400 + (stage - 2) * 90) * (stage >= 6 ? 2 : 1);
          this.hit(e, s.left === 1 ? burst : 190, s.reflectable);
        }
      } else {
        if (stage >= 3) arena.darts = arena.darts.filter(d => dist(d, s) > s.radius);
        const power = (this.art.forms[stage - 2].power + 195 * this.ranks.peal) * (s.surge ? 1.3 : 1);
        const targets = this.divineTargets().slice(0, stage >= 6 ? 7 : 5);
        for (const [i, e] of targets.entries()) {
          if (!this.player.hp) break;
          this.notify('bolt', { x: e.x, z: e.z, main: i === 0, divine: true, surge: s.surge });
          this.hit(e, power * (i ? .65 : 1), s.reflectable, i ? 1 : 2);
        }
      }
      s.tick += this.art.pulse;
      s.index++;
      if (!--s.left) this.divine = null;
    }

    act(dt, { mx = 0, mz = 0, aimX, aimZ, fire, dash, cast, divine }) {
      const p = this.player;
      for (const k of ['dash', 'dashCd', 'spellCd', 'divineCd', 'invul', 'ward', 'fireCd']) p[k] = countdown(p[k], dt);
      if (p.surge > 0) {
        p.surge = countdown(p.surge, dt);
        if (this.ranks.peal && this.ranks.echo) this.arena.darts = this.arena.darts.filter(d => dist(d, p) > 4);
      }
      if (p.divineSpent && p.divineCd <= 1e-9) p.divineCd = --p.divineSpent ? this.divineTime : 0;
      p.attack = Math.max(0, p.attack - dt * 6);
      p.hit = Math.max(0, p.hit - dt * 4);
      const length = Math.hypot(mx, mz);
      const aim = Math.hypot(aimX, aimZ);
      if (aim > .03) { p.ax = aimX / aim; p.az = aimZ / aim; }
      if (dash && !p.dashCd) {
        p.dx = length ? mx / length : p.ax;
        p.dz = length ? mz / length : p.az;
        p.dash = DASH_TIME;
        p.invul = Math.max(p.invul, dashGuard(this.arena.stage));
        p.dashCd = this.dashTime;
        this.notify('dash', { x: p.x, z: p.z, dx: p.dx, dz: p.dz });
      }
      const speed = speedFor(this.arena.stage, this.ranks.stride) / Math.max(1, length);
      p.moving = length > .01 || p.dash > 0;
      if (p.moving) this.heading = p.dash ? Math.atan2(p.dz, p.dx) : Math.atan2(mz, mx);
      p.x += dt * (p.dash ? p.dx * DASH_SPEED : mx * speed);
      p.z += dt * (p.dash ? p.dz * DASH_SPEED : mz * speed);
      bound(p, RADIUS - p.r);
      const casting = cast && !p.spellCd;
      if (casting) this.cast(aim ? aimX : p.ax * 7, aim ? aimZ : p.az * 7);
      if (divine) this.invoke();
      if (this.kind === 'thunder') {
        if (fire && !this.tether) this.notify('shoot', { ultimate: false });
        if (fire) p.attack = 1;
        this.tether = fire ? this.traceChain(aim || 0) : null;
        fire = !!this.tether?.length;
      }
      if (fire && !p.fireCd) {
        if (this.tether) this.discharge();
        else this.shoot();
        p.fireCd = this.art.interval / (1 + this.ranks.haste * .24);
      }
      this.channel(dt);
      this.smite(dt);
      if (!p.hp) return false;
      this.orbit.length = 0;
      const count = this.ranks.wheel * 2, t = this.arena.time;
      for (let i = 0; i < count; i++) {
        const phase = i * TAU / count;
        const angle = t * 3.6 + phase + .32 * Math.sin(t * 2.3 + phase * 2);
        const radius = 2.25 + .7 * Math.sin(t * 4.1 + phase) + .32 * Math.sin(t * 6.7 - phase * 2);
        const pos = angular(angle, radius + (this.spell ? 1.35 : 0));
        this.orbit.push({ dir: angle + Math.PI / 2, x: p.x + pos.x, z: p.z + pos.z });
      }
      if (!count) return casting;
      for (const e of this.arena.enemies) {
        if (this.arena.time < this.slices.get(e)) continue;
        const frozen = this.ranks.frost > 0;
        if (this.orbit.some(o => dist(e, o) < e.r + (frozen ? .95 : .6))) {
          this.slices.set(e, this.arena.time + .22);
          this.hit(e, frozen ? 50 : 25, false);
        }
      }
      return casting;
    }

    flyShots(dt) {
      this.shots = this.shots.filter(s => {
        s.x += s.ax * s.speed * dt;
        s.z += s.az * s.speed * dt;
        for (const e of this.arena.enemies) {
          if (e.hp <= 0 || e.spawn > 0 || dist(s, e) > s.r + e.r || s.touched.includes(e)) continue;
          this.impact(s, e);
          if (s.touched.length >= s.pierce) return false;
          s.touched.push(e);
        }
        return Math.hypot(s.x, s.z) < RADIUS + 1;
      });
      if (!this.player.hp) this.shots.length = 0;
    }
  }

  class Trial extends Fighter {
    constructor(kind, { random = Math.random, notify = () => {}, hard = false } = {}) {
      super(kind, notify);
      this.random = random;
      this.hard = hard;
      this.state = 'fight';
      this.time = this.kills = this.xp = this.rise = 0;
      this.level = 1;
      this.heroes = kind ? [this] : [];
      this.enemies = [];
      this.darts = [];
      this.drops = [];
      this.rifts = [];
      this.seals = [];
      this.beginWave(0);
      if (kind) this.opening();
    }

    get extra() { return Math.max(0, this.heroes.filter(h => !h.gone).length - 1); }
    get spawnRate() { return 1 + this.extra * .45; }
    get enemyLimit() { return 50 + this.extra * 6; }
    get need() {
      // 队伍共享修为；后段拉长每次悟道的间隔，避免飞升前抽空功法。
      return 4 + Math.floor((this.level - 1) * (3.35 + this.extra * .85) + Math.max(0, this.level - 15) * 2.4);
    }
    get realm() { return waves[this.stage].realm; }
    // 双帝固定按出场顺序占据血条，锁敌与地图机制则只跟踪仍在场的首领。
    get boss() { return this.bosses.find(e => e.hp > 0) || this.bosses[0] || null; }
    get trialCleared() { return this.bosses.length > 0 && this.bosses.every(e => e.hp <= 0); }

    scanTargets() {
      let target, range = Infinity, count = 0;
      for (const e of this.enemies) {
        if (e.spawn > 0 || e.shield > 0 || e.hp <= 0) continue;
        count++;
        const d = dist(this.player, e);
        if (d < range) { range = d; target = e; }
      }
      return { target, range, count };
    }

    get guardPhase() {
      return guardOrder.find(k => this.bosses.some(e => e.hp > 0 && e[k] > 0)) || '';
    }

    phaseOf(e) { return guardOrder.find(k => e[k] > 0) || ''; }

    addFighter(kind, notify) {
      const hero = new Fighter(kind, notify, this);
      this.heroes.push(hero);
      return hero;
    }

    opening(count = 8 + this.extra * 2) {
      for (let i = 0; i < count; i++) this.spawn('imp', angular(i * TAU / count, 9 + i % 5));
    }

    finishChoices() {
      if (this.heroes.every(h => !h.choices.length)) this.state = 'fight';
    }

    down() { this.tether = null; this.state = 'lost'; }

    nearest(pos, pickup = false) {
      let target, best = Infinity;
      for (const h of this.heroes) {
        if (!h.player.hp) continue;
        const d = dist(h.player, pos);
        if (pickup && d >= 3.55 + h.ranks.magnet * 2.5) continue;
        if (d < best) { target = h; best = d; }
      }
      return target;
    }

    fly(dt) {
      for (const hero of this.heroes) {
        if (hero.player.hp) hero.flyShots(dt);
        if (this.state !== 'fight') return;
      }
      this.darts = this.darts.filter(d => {
        d.x += d.vx * dt;
        d.z += d.vz * dt;
        const target = this.nearest(d);
        if (target && dist(target.player, d) <= target.player.r + .22) { target.hurt(d.damage); return false; }
        return Math.hypot(d.x, d.z) < RADIUS + .5;
      });
    }

    spawn(kind, pos) {
      const f = foes[kind], boss = kind === 'boss', wave = waves[this.stage];
      const r = boss ? wave.r : f.r;
      if (!pos) {
        pos = angular(this.random() * TAU, RADIUS - r);
        if (dist(pos, this.nearest(pos).player) < 8) { pos.x *= -1; pos.z *= -1; }
      }
      const hp = Math.round((boss ? wave.hp : f.hp * (1 + this.stage * .48)) * (this.hard ? 1.5 : 1));
      const p = this.nearest(pos).player, d = dist(pos, p) || 1;
      const e = { ...pos, kind, r, hp, maxHp: hp, spawn: boss ? 1 : this.time ? .4 : 0,
        speed: f.speed * (boss ? 1 + this.stage * .06 : .98 + this.random() * .22 + this.stage * .11),
        ax: (p.x - pos.x) / d, az: (p.z - pos.z) / d,
        cd: boss ? .4 + this.random() * .42 : .65 + this.random(), cycle: 0, hit: 0, attack: 0,
        stun: 0, frozen: 0, warning: 0, rush: 0, moving: false, rage: false, shield: 0, haste: 0 };
      if (boss) {
        Object.assign(e, { rounds: 0, guardCd: 6, nextWard: false, reflectWarn: 0, reflect: 0 });
        this.bosses.push(e);
      }
      this.enemies.push(e);
      return e;
    }

    enrage(e) {
      if (e.marks) e.marks = null;
      const gain = Math.round(e.maxHp * .3);
      e.hp += gain;
      e.rage = true;
      // 打断上一招和防御轮换。护体持续到连射之后，破盾仍留出一段还击时间。
      e.rush = e.rounds = e.reflectWarn = e.reflect = 0;
      e.nextWard = false;
      e.guardCd = 4;
      e.shield = WARD_TIME;
      e.intent = 'nova';
      e.warning = e.windup = 1.15;
      this.notify('rage', { x: e.x, z: e.z, gain });
    }

    defend(e, dt) {
      if (e.reflect > 0) {
        e.reflect = countdown(e.reflect, dt);
      } else if (e.reflectWarn > 0) {
        e.reflectWarn = countdown(e.reflectWarn, dt);
        if (!e.reflectWarn) e.reflect = MIRROR_TIME;
      } else if ((e.guardCd -= dt) <= 1e-9) {
        if (e.nextWard) e.shield = WARD_TIME;
        else e.reflectWarn = MIRROR_WARN;
        e.nextWard = !e.nextWard;
        e.guardCd = e.rage ? 7 : 9;
      }
    }

    rift(pos, radius, delay, boon = '', zone = 0, power = 1) {
      // 追身雷锁定落点后不再移动，预警圆和伤害始终落在同一处。
      this.rifts.push({ x: pos.x, z: pos.z, radius, delay, left: delay, boon, zone, power });
    }

    warn(e, d, p) {
      const boss = e.kind === 'boss';
      if (boss) {
        const wave = waves[this.stage];
        const pattern = e === this.bosses[1] ? wave.rangedPattern : wave.pattern;
        e.intent = pattern[e.cycle++ % pattern.length];
      } else if (e.kind === 'brute' && d < 11) e.intent = 'rush';
      else if (e.kind === 'wisp' && d < 14) e.intent = 'fan';
      else return;
      e.warning = e.windup = e.intent === 'rush' ? .86 : boss ? .8 : .48;
      if (e.intent === 'rush') {
        const range = Math.min(boss ? 18 : 12, d + 2);
        e.target = bound({ x: e.x + e.ax * range, z: e.z + e.az * range }, RADIUS - e.r);
      }
      if (e.intent === 'storm') {
        this.rift(p, 2.8, 1.32, '', 0, BOSS_STORM_POWER);
        for (let i = 0; i < (e.rage ? 6 : 3); i++) {
          const off = angular(i * TAU / 6 + this.time, 5);
          this.rift(bound({ x: p.x + off.x, z: p.z + off.z }, RADIUS), 2, 1.44, '', 0, BOSS_STORM_POWER);
        }
      }
    }

    release(e) {
      const boss = e.kind === 'boss';
      e.attack = 1;
      // 收招从最后一轮算起，缩短连射也要给玩家留出还击时间。
      e.cd = boss ? (e.rage ? 1.25 : 1.7) + Math.max(0, 4 - this.stage) * .085 : e.kind === 'brute' ? 3.4 : 2.35;
      if (e.intent === 'rush') {
        e.rush = rushTime(e);
        e.vx = (e.target.x - e.x) / e.rush;
        e.vz = (e.target.z - e.z) / e.rush;
      } else if (e.intent !== 'storm') {
        const ring = e.intent === 'nova';
        const n = ring ? (e.rage ? 16 : 11) + this.stage * 2 : boss ? (e.rage ? 7 : 5) + (this.stage >= 2 ? 2 : 0) : 1;
        const speed = boss ? (e.rage ? 9.6 : 8.1) : 6.6;
        const facing = Math.atan2(e.az, e.ax);
        for (let i = 0; i < n; i++) {
          const angle = facing + (ring ? i * TAU / n : (i - (n - 1) / 2) * .22);
          this.darts.push({ x: e.x, z: e.z, vx: Math.cos(angle) * speed,
            vz: Math.sin(angle) * speed, damage: boss ? 14 + this.stage : 9 });
        }
        if (!boss) return;
        // 每组只抽一次轮数；复用蓄力计时，悟道暂停时不会在后台继续射击。
        if (!e.rounds) e.rounds = 2 + Math.floor(this.random() * 2);
        if (--e.rounds) {
          e.warning = e.windup = .6 + this.random() * .3;
          const p = this.nearest(e).player;
          const next = ring ? facing + Math.PI / n : Math.atan2(p.z - e.z, p.x - e.x) + (e.rounds % 2 ? .09 : -.09);
          e.ax = Math.cos(next);
          e.az = Math.sin(next);
        }
      }
    }

    moveFoes(dt) {
      for (const e of this.enemies) {
        if (this.state !== 'fight') return;
        if (e.hp <= 0) continue;
        e.hit = Math.max(0, e.hit - dt * 8);
        e.attack = Math.max(0, e.attack - dt * 4);
        e.moving = false;
        if (e.spawn > 0) { e.spawn -= dt; continue; }
        if (e.shield > 0) e.shield = countdown(e.shield, dt);
        else if (e.kind === 'boss') this.defend(e, dt);
        e.haste = Math.max(0, e.haste - dt);
        if (e.stun > 0) { e.stun -= dt; continue; }
        if (e.warning > 0) {
          e.warning -= dt;
          if (e.warning <= 0) this.release(e);
        } else if (e.rush > 0) {
          const step = Math.min(dt, e.rush);
          e.x += e.vx * step;
          e.z += e.vz * step;
          e.rush -= step;
          e.moving = true;
        } else {
          const p = this.nearest(e).player;
          const d = dist(p, e) || .001;
          e.ax = (p.x - e.x) / d;
          e.az = (p.z - e.z) / d;
          const slow = e.frozen > 0 ? e.frost * (e.kind === 'boss' ? .125 : .25) : 0;
          e.frozen -= dt;
          const ranged = e.kind === 'wisp' || (e.kind === 'boss' && this.stage === 1) || e === this.bosses[1];
          const sign = ranged ? Math.sign(d - 8) * (Math.abs(d - 8) > .65) : 1;
          const step = sign * e.speed * (e.rage ? 1.2 : 1) * (e.haste ? 1.55 : 1) * (1 - slow) * dt;
          e.x += step * e.ax;
          e.z += step * e.az;
          if (e.kind === 'boss' && ranged) bound(e, RADIUS - e.r);
          e.moving = step !== 0;
          e.cd -= dt;
          if (e.kind !== 'imp' && e.cd <= 0) this.warn(e, d, p);
        }
        for (const h of this.heroes) {
          if (dist(h.player, e) < e.r + h.player.r) h.hurt(foes[e.kind].touch);
        }
      }

      // 只推开主动追击者，避免已锁定的冲锋偏离地面预警线。
      for (const e of this.enemies) {
        if (e.kind === 'boss' || e.rush > 0 || e.warning > 0 || e.hp <= 0 || e.spawn > 0) continue;
        for (const other of this.enemies) {
          if (e === other || other.hp <= 0 || other.spawn > 0) continue;
          const dx = e.x - other.x, dz = e.z - other.z, gap = e.r + other.r;
          const sq = dx * dx + dz * dz;
          if (sq >= gap * gap || !sq) continue;
          const push = (gap / Math.sqrt(sq) - 1) * .22;
          e.x += dx * push;
          e.z += dz * push;
        }
        bound(e, RADIUS - e.r);
      }
    }

    beginWave(stage) {
      this.stage = stage;
      this.waveLeft = waves[stage].seconds;
      this.bosses = [];
      this.regenCd = 3;
      this.spawnCd = stage ? .25 : 1.5;
      this.stormCd = 3;
      this.stormIndex = 0;
      this.enemies.length = this.seals.length = 0;
      if (stage === 1) {
        const angle = this.random() * TAU;
        for (const a of [angle, angle + Math.PI]) {
          this.seals.push({ ...angular(a, 8.6), radius: 2.35, progress: 0 });
        }
      }
    }

    beginTrial() {
      this.waveLeft = 0;
      this.enemies.length = this.bosses.length = this.seals.length = this.darts.length = this.rifts.length = 0;
      this.spawnCd = 3.5;
      this.stormCd = 1.1;
      this.stormIndex = 0;
      const p = this.nearest({ x: 0, z: 0 }).player;
      const z = p.z > -2 ? -8 : 8;
      if (waves[this.stage].twins) {
        this.spawn('boss', { x: -6, z });
        this.spawn('boss', { x: 6, z }).cd += 1.1;
      } else this.spawn('boss', { x: 0, z });
      this.notify('trial', { stage: this.stage });
    }

    ascend() {
      const final = this.stage === waves.length - 1;
      this.darts.length = this.rifts.length = 0;
      if (final) this.enemies = this.bosses.slice();
      else this.beginWave(this.stage + 1);
      for (const h of this.heroes) if (!h.gone) h.restore();
      for (const drop of this.drops) drop.magnet = true;
      this.rise = RISE;
      this.notify('ascend', { stage: this.stage, final });
    }

    blockPath(hero, i) {
      const { stage, boss } = this, p = hero.player;
      const radius = 2 + .09 * stage;
      const heading = p.moving ? hero.heading : i * 2.4;
      const flank = i % 3 === 0 ? 0 : i % 2 ? 1 : -1;
      // 交替截前路和侧翼；全队共用一组封路雷，空地不足时宁可少落一道。
      let count = stage >= 2 && (boss.rage || i % 2 === 0) ? 2 : 1;
      for (let k = 0; k < 7 && count; k++) {
        const off = angular(heading + flank + k * 2.4, 6.9 + stage * .45);
        const pos = bound({ x: p.x + off.x, z: p.z + off.z }, RADIUS - radius);
        if (this.heroes.some(h => !h.gone && dist(pos, h.player) < radius + 2) ||
            this.enemies.some(e => e.hp > 0 && dist(pos, e) < radius + e.r) ||
            this.rifts.some(r => dist(pos, r) < radius + r.radius)) continue;
        this.rift(pos, radius, Math.max(1.2, 1.32 - .03 * stage), '', 1.2 + .1 * stage);
        count--;
      }
    }

    storm() {
      const { stage, boss } = this, i = this.stormIndex++;
      const living = this.heroes.filter(h => h.player.hp);
      if (boss) {
        for (const h of living) this.rift(h.player, 2.2 + .12 * stage, Math.max(1.2, 1.36 - .04 * stage));
        this.stormCd = Math.max(1.6, 2.4 - stage * .15) - (boss.rage ? .2 : 0);
      } else {
        this.rift(living[i % living.length].player, 2.4, 1.18);
        this.stormCd = Math.max(2.2, 4.4 - .44 * stage);
      }
      // 有字的劫雷可被妖物借用。将追来的敌人引离阵心，能让加持落空。
      if (i % 3 === 1) {
        const target = boss || this.enemies.find(e => e.hp && e.spawn <= 0);
        if (target) this.rift(target, 3.1, 1.3, i % 2 ? 'haste' : 'shield');
      }
      // 金丹渡劫开始，雷墙轮换方向，留一处可穿行的活口。
      if (stage >= 2 && (boss || stage >= 3) && i % 5 === 2) {
        const axis = angular(i * .67, 4.2);
        for (let n = -3; n <= 3; n++) {
          if (n !== (i % 2 ? 1 : -1)) this.rift({ x: n * axis.x, z: n * axis.z }, 2.04, 1.52);
        }
      } else if (stage >= 5 && i % 5 === 4) {
        // 环雷与雷墙错开，两处相对的缺口随波次旋转。
        for (let n = 1; n < 10; n++) {
          if (n !== 5) this.rift(angular(i * .46 + n * TAU / 10, 8.5), 2.5, 1.65);
        }
      } else if (boss) this.blockPath(living[i % living.length], i);
    }

    waves(dt) {
      if (!this.boss && (this.waveLeft -= dt) <= 1e-9) this.beginTrial();
      this.spawnCd -= dt * this.spawnRate;
      if (this.spawnCd <= 0 && this.enemies.length < this.enemyLimit) {
        if (this.boss) {
          this.spawn('imp');
          if (this.stage && this.enemies.length < this.enemyLimit) this.spawn(this.stage >= 2 && this.random() < .45 ? 'wisp' : 'imp');
          this.spawnCd = 5 - this.stage * .45;
        } else {
          const roll = this.random();
          const kind = this.time > 20 && roll < .19 ? 'brute' : this.time > 9 && roll > .77 ? 'wisp' : 'imp';
          this.spawn(kind);
          if (this.enemies.length < this.enemyLimit && this.random() < .26 + this.stage * .1) this.spawn('imp');
          const progress = 1 - this.waveLeft / waves[this.stage].seconds;
          this.spawnCd = Math.max(this.stage >= 6 ? .3 : .33, (.89 - this.stage * .1 - progress * .09) * .78) * (this.hard ? .82 : 1);
        }
      }
      for (const seal of this.seals) {
        const owner = this.nearest(seal);
        if (seal.progress >= 1 || dist(owner.player, seal) > seal.radius) continue;
        seal.progress = Math.min(1, seal.progress + dt / 1.25);
        if (seal.progress === 1) {
          for (const h of this.heroes) h.heal(25);
          this.xp += 5;
          this.darts.length = 0;
          for (const e of this.enemies) owner.hit(e, 68);
          owner.notify('seal', seal);
        }
      }
      if ((this.boss || this.stage >= 2) && (this.stormCd -= dt) <= 0) this.storm();
      this.rifts = this.rifts.filter(r => {
        const landing = r.left > 0;
        if ((r.left -= dt) > 0) return true;
        // 封路雷落地后 left 继续倒数到 -zone，残电可伤到后来踏入的人，不重复播放落雷。
        if (!landing && r.left <= -r.zone) return false;
        const damage = !landing ? 6 + this.stage : this.boss ? 14 + this.stage * 2 : 15;
        for (const h of this.heroes) {
          if (dist(r, h.player) < r.radius + .12) h.hurt(damage * r.power);
        }
        if (!landing) return true;
        if (r.boon) {
          for (const e of this.enemies) {
            if (e.spawn > 0 || e.hp <= 0 || dist(r, e) > r.radius) continue;
            if (r.boon === 'haste') e.haste = 3;
            else if (e.kind !== 'boss' || !(e.shield || e.reflect || e.reflectWarn)) {
              e.shield = 1.25;
              e.stun = e.frozen = 0;
            }
          }
        }
        this.notify('strike', r);
        return r.zone > 0;
      });
    }

    collect(dt) {
      this.drops = this.drops.filter(drop => {
        const owner = this.nearest(drop, !drop.magnet);
        if (!owner) return true;
        drop.magnet = true;
        const p = owner.player;
        const d = dist(p, drop);
        if (d < .6) {
          this.xp += drop.xp;
          owner.heal(owner.ranks.magnet);
          owner.notify('pickup');
          return false;
        }
        drop.x += (p.x - drop.x) / d * dt * 20;
        drop.z += (p.z - drop.z) / d * dt * 20;
        return true;
      });
      if (this.xp >= this.need) {
        this.xp -= this.need;
        this.level++;
        for (const h of this.heroes) {
          if (h.gone) continue;
          h.heal(4);
          h.offer();
        }
        this.notify('level');
      }
    }

    step(dt, input = {}) {
      if (this.state !== 'fight') return;
      this.time += dt;
      if (this.rise > 0) {
        this.rise = Math.max(0, this.rise - dt);
        if (!this.rise) {
          if (this.boss) this.state = 'won';
          else this.notify('stage', { stage: this.stage });
        }
        return;
      }
      if (this.stage >= 5 && (this.regenCd -= dt) <= 1e-9) {
        this.regenCd += 3;
        for (const h of this.heroes) h.heal(Math.round(h.player.maxHp * (this.stage >= 6 ? .1 : .05)));
      }
      this.waves(dt);
      if (this.state !== 'fight') return;
      this.act(dt, input);
      if (this.state !== 'fight') return;
      this.fly(dt);
      if (this.state !== 'fight') return;
      if (this.trialCleared) { this.ascend(); return; }
      this.moveFoes(dt);
      this.enemies = this.enemies.filter(e => e.hp > 0 || e.kind === 'boss');
      if (this.state === 'fight') this.collect(dt);
    }
  }

  // 辅助只生成普通操作，不能改血量、冷却、命中判定或替玩家选功法。
  function attackInput(run, input) {
    if (run.reflectable || input.fire || input.cast || input.divine || input.dash) return;
    const p = run.player;
    const { target, range, count } = run.scanTargets();
    if (!target) return;
    input.aimX = target.x - p.x;
    input.aimZ = target.z - p.z;
    input.fire = true;
    input.cast = !p.spellCd && !run.spell && (run.kind === 'thunder' || range < 9);
    const canStrike = run.boss ? run.bosses.some(e => e.hp > 0 && !run.phaseOf(e)) : count >= 4;
    input.divine = canStrike && !run.divine && p.divineSpent < divineLimit(run.stage);
  }

  // 同时开战斗和躲避时才主动赶路。只开躲避时，安全就留在原地。
  function travelHeading(run) {
    const { player: p, boss } = run;
    if (boss) {
      const away = Math.atan2(p.z - boss.z, p.x - boss.x);
      return away + Math.PI / 2 + Math.atan((dist(p, boss) - (run.guardPhase ? 8 : 5.5)) / 2);
    }
    const seals = run.seals.filter(s => s.progress < 1);
    let goal, range = Infinity;
    for (const item of seals.length ? seals : run.drops) {
      if (item.magnet) continue;
      const d = dist(p, item);
      if (d < range) { goal = item; range = d; }
    }
    if (seals.length && range < goal.radius - .4) return null;
    goal ||= angular(run.time * .73, 8);
    return Math.atan2(goal.z - p.z, goal.x - p.x);
  }

  const near = (x, z, r) => x * x + z * z < r * r;
  function threatened(run, x, z, t) {
    for (const r of run.rifts) {
      if (r.left <= t + .026 && r.left + r.zone >= t - .026 && near(x - r.x, z - r.z, r.radius + .45)) return true;
    }
    for (const d of run.darts) {
      if (near(x - d.x - d.vx * t, z - d.z - d.vz * t, 1)) return true;
    }
    for (const e of run.enemies) {
      if (e.spawn > t || e.hp <= 0) continue;
      let dx = x - e.x, dz = z - e.z;
      if (e.rush > 0) {
        dx -= e.vx * Math.min(e.rush, t);
        dz -= e.vz * Math.min(e.rush, t);
      } else if (e.warning > 0 && e.intent === 'rush') {
        const k = Math.min(1, Math.max(0, t - e.warning) / rushTime(e));
        dx -= (e.target.x - e.x) * k;
        dz -= (e.target.z - e.z) * k;
      } else if (e.moving && !e.warning) {
        dx -= e.ax * e.speed * t;
        dz -= e.az * e.speed * t;
      }
      if (near(dx, dz, e.r + .9)) return true;
    }
    return false;
  }

  const paths = [{ x: 0, z: 0 }, ...Array.from({ length: 16 }, (_, i) => angular(i * TAU / 16, 1))];
  function evadeInput(run, roam) {
    const p = run.player, speed = speedFor(run.stage, run.ranks.stride);
    const heading = roam ? travelHeading(run) : null;
    const wanted = heading === null ? paths[0] : angular(heading, 1);
    // 每 50 ms 采样一次，覆盖接下来 0.6 秒。闪避要另算落点，不能沿普通步行路线直接冲刺。
    function route(dash) {
      let best, cost = Infinity;
      for (const dir of paths) {
        if (dash && dir === paths[0]) continue;
        let score = (dir.x - wanted.x) ** 2 + (dir.z - wanted.z) ** 2, risk = 0;
        for (let j = 0; j < 12; j++) {
          const t = .025 + j * .05;
          const length = speed * t + (dash ? (DASH_SPEED - speed) * Math.min(t, DASH_TIME) : 0);
          let x = p.x + dir.x * length, z = p.z + dir.z * length;
          const radius = Math.hypot(x, z);
          if (radius > RADIUS - 1.5) score += .35;
          if (radius > RADIUS - p.r) { x *= (RADIUS - p.r) / radius; z *= (RADIUS - p.r) / radius; }
          if (t < p.invul || (dash && t < dashGuard(run.stage))) continue;
          if (threatened(run, x, z, t)) risk += (12 - j) ** 2;
        }
        if (score + risk >= cost) continue;
        best = { mx: dir.x, mz: dir.z, dash, risk };
        cost = score + risk;
        if (dir === wanted && !risk) break;
      }
      return best;
    }
    const walk = route(false);
    if (walk.risk < 81 || p.dashCd || p.invul) return walk;
    const escape = route(true);
    return escape.risk < walk.risk ? escape : walk;
  }

  class SoloAssist {
    constructor(previous) {
      this.attack = !!previous?.attack;
      this.dodge = !!previous?.dodge;
      this.nextMove = 0;
    }
    get active() { return this.attack || this.dodge; }
    toggle(mode) {
      this[mode] = !this[mode];
      this.nextMove = 0;
    }
    input(run, manual) {
      // 连「独自上榜」也属于联机；单人 Trial 的唯一修士才是战场自身。
      if (!this.active || run.online || run.heroes.length !== 1 || run.heroes[0] !== run ||
          run.state !== 'fight' || run.rise || !run.player.hp) return manual;
      const out = { ...manual };
      if (this.attack) attackInput(run, out);
      if (this.dodge && !manual.mx && !manual.mz && !manual.dash && !run.player.dash) {
        if (run.time + 1e-9 >= this.nextMove) {
          this.move = evadeInput(run, this.attack);
          this.nextMove = run.time + .1;
        }
        out.mx = this.move.mx;
        out.mz = this.move.mz;
        out.dash = this.move.dash && !run.player.dashCd && !run.player.invul;
      } else this.nextMove = 0;
      return out;
    }
  }

  return { Trial, SoloAssist, arts, books, bonds, pagesFor, bondsFor, waves, speedFor, divineLimit, RADIUS, RISE, DIVINE_CD };
})();
