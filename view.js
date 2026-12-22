globalThis.YunView = (() => {
  'use strict';
  const TAU = Math.PI * 2;
  // 与擂台画面上的铜圈对齐。模型、准星、投射物、地面预警使用同一个正交投影。
  const W = 1536, H = 864, CX = 762, CY = 385, SX = 41.2, SZ = 18.9;
  const SY = Math.sqrt(SX * SX - SZ * SZ), AIM = .71;
  const X = x => CX + x * SX;
  const Y = (z, h = 0) => CY + z * SZ - h * SY;
  const height = { imp: 1.15, wisp: 1.5, brute: 1.64, boss: 3.75 };
  const titles = [
    { name: '小小练气', color: '#fff9e6', above: 102 },
    { name: '区区筑基', color: '#8bffcd', above: 118 },
    { name: '逆天改命', color: '#ffd069', above: 178 },
    { name: '元婴真人', color: '#6be8ff', above: 180 },
    { name: '化神真君', color: '#ff9855', above: 190 },
    { name: '渡劫老祖', color: '#c2acff', above: 212 },
    { name: '天下无敌', color: '#ffbf36', above: 227 }
  ];
  const guards = [
    { body: 'brute', scale: 1.34, color: '#ffac61', count: 4, mark: [-13,-9, -7,1, 0,-14, 7,1, 13,-9] },
    { body: 'wisp', scale: 1.82, color: '#a0ffaf', dye: 0x4def82, count: 5, mark: [0,4, -7,-6, 0,-16, 7,-6, 0,4] },
    { body: 'boss', scale: .86, color: '#d1a2ff', dye: 0xa960ff, count: 6, mark: [-5,5, 4,-6, -4,-6, 5,-17] },
    { body: 'boss', scale: .92, color: '#70eaff', dye: 0x139bfa, count: 8, mark: [-11,1, -6,-6, 4,-6, 6,-12, 0,-15, -4,-12] },
    { body: 'boss', scale: 1, color: '#ff7648', count: 10, mark: [-11,-8, -6,1, 0,-19, 6,1, 11,-8] },
    { body: 'boss', scale: 1.06, color: '#c3cfff', dye: 0x6756fc, count: 9, mark: [-14,-7, -5,0, 1,-12, -3,-12, 5,-21, 11,-8, 4,1] },
    { body: 'boss', scale: 1.02, color: '#ffe5a0', dye: 0xffb332, count: 12, mark: [-10,2, -10,-11, 0,-21, 10,-11, 10,2, 0,-9, -10,2] }
  ];
  const stormGuard = { ...guards[6], color: '#91eeff', dye: 0x3786ed, count: 8, mark: [-6,5, 2,-5, -5,-5, 6,-20] };
  const guardFor = (game, e) => e === game.bosses[1] ? stormGuard : guards[game.stage];
  const duration = { hit: .51, kill: .38, arc: .19, bolt: .22, blast: .36, cast: .4,
    dash: .25, seal: .74, strike: .38, beam: .48, burn: .43, hurt: .54, heal: .8, rage: 1.35 };
  const danger = '#ff5636', amber = '#ffad32', thunder = '#d6bcff', gold = '#ffdb80', wind = '#8bedff';
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');

  function bodyHeight(kind, stage) {
    if (kind !== 'boss') return height[kind] || 2.05;
    const guard = guards[stage];
    return height[guard.body] * guard.scale;
  }

  function spawnScale(e, ready) {
    if (ready || !(e.spawn > 0)) return 1;
    // 关主借用蛮牛或灯妖的外形，出场时间仍是关主的 1 秒。
    const progress = 1 - e.spawn / (e.kind === 'boss' ? 1 : .4);
    return .16 + .84 * Math.sqrt(Math.max(0, progress));
  }

  function createBody(kind, guard) {
    const model = YunActors.create(guard ? guard.body : kind);
    if (guard?.dye) {
      // 骨架克隆仍共用顶点和受击材质。只在独立的关主池首次建模时给朱漆换色，保留金饰和暗甲。
      const dye = new THREE.Color(guard.dye);
      model.root.traverse(m => {
        if (!m.isMesh) return;
        m.geometry = m.geometry.clone();
        const rgb = m.geometry.attributes.color;
        for (let i = 0; i < rgb.count; i++) {
          const r = rgb.getX(i);
          if (r > 5 * rgb.getY(i) && r > 2 * rgb.getZ(i)) rgb.setXYZ(i, r * dye.r, r * dye.g, r * dye.b);
        }
      });
    }
    return model;
  }

  function path(c, points, color, width) {
    c.beginPath();
    c.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) c.lineTo(points[i], points[i + 1]);
    if (width) { c.strokeStyle = color; c.lineWidth = width; c.stroke(); }
    else { c.fillStyle = color; c.fill(); }
  }

  function ring(c, x, y, rx, ry, fill, stroke, line = 2, a = 0, length = TAU) {
    c.beginPath();
    c.ellipse(x, y, rx, ry, 0, a, a + length);
    if (fill) { c.fillStyle = fill; c.fill(); }
    if (stroke) { c.strokeStyle = stroke; c.lineWidth = line; c.stroke(); }
  }

  function circle(c, pos, r, fill, stroke, width, angle, span) {
    ring(c, X(pos.x), Y(pos.z), r * SX, r * SZ, fill, stroke, width, angle, span);
  }

  const halos = new Map();
  function glow(c, x, y, color, w, h = w) {
    if (!halos.has(color)) {
      const texture = document.createElement('canvas');
      texture.width = texture.height = 96;
      const ctx = texture.getContext('2d');
      const g = ctx.createRadialGradient(48, 48, 0, 48, 48, 48);
      g.addColorStop(0, color + 'dd');
      g.addColorStop(.5, color + '55');
      g.addColorStop(1, color + '00');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 96, 96);
      halos.set(color, texture);
    }
    c.drawImage(halos.get(color), x - w, y - h, w * 2, h * 2);
  }

  function label(c, text, x, y, color, size) {
    c.font = `bold ${size}px Georgia, KaiTi, sans-serif`;
    c.textAlign = 'center';
    c.lineWidth = 3.3;
    c.strokeStyle = '#172329d9';
    c.strokeText(text, x, y);
    c.fillStyle = color;
    c.fillText(text, x, y);
  }

  function lightning(c, x, y, tx, ty, color, phase, scale = 1) {
    const points = [x, y];
    if (reduced.matches) phase = 0;
    const steps = Math.max(4, Math.ceil(Math.hypot(tx - x, ty - y) / 16));
    for (let i = 1; i < steps; i++) {
      points.push(x + (tx - x) * i / steps + Math.sin(phase + i * 13.7) * 8,
        y + (ty - y) * i / steps + Math.cos(phase + i * 8.2) * 6);
    }
    points.push(tx, ty);
    path(c, points, color + '88', 8 * scale);
    path(c, points, '#fff9ea', 2.2 * scale);
  }

  function lightningChain(c, hero, time, remote) {
    const { player: p, tether } = hero, t = reduced.matches ? 0 : time;
    const phase = Math.floor(t * 18), tint = p.surge ? gold : thunder;
    let x = X(p.x + p.ax * .72), y = Y(p.z + p.az * .72, 1);
    c.save();
    if (remote) c.globalAlpha = .55;
    glow(c, x, y, tint, 30);
    ring(c, x, y, 7, 7, '#fffbea', tint);
    if (!tether.length) lightning(c, x, y, X(p.x + p.ax * 2), Y(p.z + p.az * 2, AIM), tint, phase, .8);
    for (const [i, target] of tether.entries()) {
      const tx = X(target.x), ty = Y(target.z, target.kind === 'boss' ? 1.25 : AIM);
      const tone = i ? wind : tint, size = i ? 1 : p.surge ? 2.5 : 1.8;
      path(c, [x,y,tx,ty], i ? '#766bff42' : '#7533db70', size * 12);
      lightning(c, x, y, tx, ty, tone, phase + i * 5, size);
      if (!i && !remote) lightning(c, x, y, tx, ty, '#985aff', phase + 3, .75);
      if (!remote && !reduced.matches) {
        const u = (t * 4 + 1 - i * .18) % 1;
        glow(c, x + (tx - x) * u, y + (ty - y) * u, '#ffffff', 12 * size);
      }
      glow(c, tx, ty, tone, 17 * size);
      ring(c, tx, ty, 4 * size, 4 * size, '#fffdef', tone);
      x = tx; y = ty;
    }
    c.restore();
  }

  function thunderBeam(c, s, u, charging, remote) {
    const dx = s.ax * SX, dy = s.az * SZ, scale = Math.hypot(dx, dy);
    // 沿投影轴作画，垂直于轴的宽度仍取自擂台上的实际判定带。
    const length = s.length * scale, radius = s.radius * SX * SZ / scale, core = radius * s.core / s.radius;
    const still = reduced.matches, phase = still ? 0 : Math.floor(u * 9);
    const start = Math.min(length * .25, scale * .85);
    c.save();
    c.translate(X(s.x), Y(s.z, AIM));
    c.rotate(Math.atan2(dy, dx));
    if (remote) c.globalAlpha *= .55;
    if (charging) {
      const q = still ? .75 : u, r = 9 + 19 * q;
      c.setLineDash([13, 8]);
      for (const d of [-1,1]) path(c, [0,d*radius,length,d*radius], '#dbcfffbd', 2);
      c.setLineDash([]);
      path(c, [0,0,length,0], '#fff6b7d4', 2);
      glow(c, start, 0, '#8f45ff', r * 3.2);
      ring(c, start, 0, r, r, '#f5eeff', wind, 3);
      for (let i = 0; i < 5; i++) {
        const a = i * TAU / 5 + q * 1.3, reach = 96 - q * 56;
        lightning(c, start + Math.cos(a) * reach, Math.sin(a) * reach, start, 0, thunder, phase + i);
      }
    } else {
      const force = still ? 1 : 1 - u ** 3, r = radius * force, inner = core * force;
      const plasma = c.createLinearGradient(0, -r, 0, r);
      plasma.addColorStop(0, '#7833ed45');
      plasma.addColorStop(.18, '#9144ffed');
      plasma.addColorStop(.5, '#ccfaff');
      plasma.addColorStop(.82, '#9144ffed');
      plasma.addColorStop(1, '#7833ed45');
      c.fillStyle = plasma;
      c.fillRect(start, -r, length - start, 2 * r);
      path(c, [0,0,start,-inner,length,-inner,length,inner,start,inner], '#fffff2');
      for (const d of [-1,1]) {
        lightning(c, start, d * r * .55, length, d * r * .85, wind, phase + d, 1.55);
        path(c, [start,d*inner,length,d*inner], '#fff1a5', 3);
      }
      const head = still ? length : start + (length - start) * Math.min(1, u * 3.8);
      glow(c, head, 0, thunder, r * 1.5, r * 1.7);
      ring(c, head, 0, r * .44, r, '#f8faffc9', wind, 4);
      for (let i = 0; i < 3; i++) {
        const k = still ? i / 3 : (u * 1.8 + i / 3) % 1;
        ring(c, start + (length - start) * k, 0, r * .25, r * (1 + .35 * k), null, i ? '#f5ecffcf' : gold, 3);
      }
      glow(c, start, 0, '#fbf6ff', r * 1.6);
      ring(c, start, 0, r * .49, r * .9, '#fffcea', gold, 3);
    }
    c.restore();
  }

  function skyBolt(c, x, y, f, u) {
    const still = reduced.matches, phase = still ? 0 : Math.floor(u * 6);
    const force = f.remote ? .8 : f.divine ? 2 : 1;
    const tint = f.surge || f.back ? gold : thunder;
    const reach = force * (still ? 65 : 25 + 91 * Math.sqrt(u));
    const width = force * (still ? 1 : 1 + 2.6 * (1 - u) ** 3);
    const top = f.divine ? -30 : y - 345;
    glow(c, x, y - 8, '#823fff', reach * 1.4, reach * .68);
    ring(c, x, y, reach, reach * .44, null, tint, width * 1.7);
    if (!still && u < .65) {
      for (let i = 0; i < 10; i++) {
        const a = i * TAU / 10 + x, dx = Math.cos(a) * reach, dy = Math.sin(a) * reach * .48;
        path(c, [x + dx * .5,y + dy * .5,x + dx,y + dy,x + dx * .7,y + dy * .78 - 5], i % 2 ? tint : '#fffdeb');
      }
      for (const d of [-1, 1]) lightning(c, x + d * reach, top + 60, x, y - 6, tint, phase + d, width * .42);
    }
    lightning(c, x + 18, top, x, y - 6, '#a26aff', phase, width);
    glow(c, x, y - 15, '#fffde0', 28 * width, 14 * width);
    if (f.back || f.divine) label(c, f.divine ? (f.surge ? '天罚 · 雷涌' : '天罚') : `归一 ×${f.back}`, x, y + 38, gold, f.divine ? 28 : 21);
  }

  function blade(c, x, y, angle, color, scale = 1) {
    c.save();
    c.translate(x, y);
    c.rotate(angle);
    c.scale(scale, scale);
    glow(c, -9, 0, color, 48, 12);
    path(c, [-56,0, -14,-3, 13,0, -14,3], color + '88');
    path(c, [-17,-2, -5,-4, 19,0, -5,4, -17,2], color);
    path(c, [-12,-2, 19,0, -12,1], '#fffdeb');
    path(c, [-22,0,-13,0, -10,6, -12,0, -10,-6], gold, 2.5);
    c.restore();
  }

  function gem(c, x, y, w, h, color) {
    path(c, [x,y-h, x+w,y, x,y+h, x-w,y], color);
  }

  function realmTitle(c, stage, x, y, time, own) {
    const { name, color } = titles[stage];
    const size = 26 + stage, w = size * 2 + 8, t = reduced.matches ? 0 : time;
    c.save();
    c.translate(x, Math.max(40, y));
    if (!own) { c.scale(.85, .85); c.globalAlpha = .85; }
    c.textBaseline = 'middle';
    const ink = c.createLinearGradient(-w-18, 0, w+18, 0);
    ink.addColorStop(0, '#06141d00');
    ink.addColorStop(.16, '#06141dbf');
    ink.addColorStop(.84, '#06141dbf');
    ink.addColorStop(1, '#06141d00');
    c.fillStyle = ink;
    c.fillRect(-w-18, -size*.61, w*2+36, size*1.22);
    let tint = color;
    if (stage >= 2) {
      tint = c.createLinearGradient(-w, 0, w, 0);
      tint.addColorStop(0, color);
      tint.addColorStop(.5 + .4 * Math.sin(t * 1.8), '#fffede');
      tint.addColorStop(1, color);
      path(c, [-w,15, 0,19, w,15, 0,17], color);
    }
    if (stage >= 1) {
      for (const side of [-1, 1]) {
        c.save();
        c.scale(side, 1);
        if (stage >= 3) {
          path(c, [w+3,1, w+34,-12, w+24,-2, w+9,3, w+23,3, w+16,8, w+3,5], color);
          path(c, [w+7,0, w+29,-8], '#fffbd8', 1.6);
        }
        if (stage >= 4) glow(c, w+5, 0, color, 36, 19);
        if (stage === 5) lightning(c, w+1, 0, w+43, -15, color, t * 6);
        if (stage === 6) {
          const sparkle = 5 + 3 * Math.sin(t * 4);
          gem(c, w+37, -10, 3, sparkle, '#fffcdc');
          gem(c, w+17, 10, sparkle, 2, gold);
        }
        gem(c, w, 0, 5, 9, color);
        gem(c, w, 0, 2, 5, '#fffbe4');
        c.restore();
      }
    }
    if (stage === 6) {
      glow(c, 0, -23, gold, 52, 15);
      path(c, [-34,-32, -10,-22, 0,-37, 10,-22, 34,-32, 18,-17, -18,-17], gold);
      gem(c, 0, -26, 5, 8, '#fffde4');
      gem(c, 0, -26, 2.5, 5, '#bc4219');
    }
    label(c, name, 0, 0, tint, size);
    c.restore();
  }

  function rune(c, ink, width = 1.6) {
    path(c, [-5,-9, 0,-11, 5,-9, 0,-7, 0,5, -4,8, 4,8, 1,12], ink, width);
    path(c, [-5,-5, 5,-5, 3,-2, -3,-2, -4,4, 5,1, 4,5], ink, width);
  }

  function talisman(c) {
    const edge = [-7,-15, 7,-15, 7,13, 2,15, -3,13, -7,15, -7,-15];
    path(c, edge, '#843120', 2.4);
    path(c, edge, '#ffdf76');
    path(c, [-7,-14, 6,-14, 6,12], '#fffbd2', 1.4);
    rune(c, '#c32914');
  }

  // 同职业的三件法器和队友共用贴图，公转只改位置、倾角和近大远小的投影。
  const relics = new Map();
  function relic(kind, color) {
    if (relics.has(kind)) return relics.get(kind);
    const image = document.createElement('canvas');
    image.width = 120;
    image.height = 168;
    const c = image.getContext('2d');
    c.scale(3, 3);
    c.translate(20, 28);
    c.lineJoin = 'round';
    glow(c, 0, 0, color, 20, 28);
    if (kind === 'sword') {
      path(c, [0,16, 0,5, -4,3, -3,-11, 0,-18, 3,-11, 4,3, 0,5], '#064c54', 2.7);
      path(c, [0,-18, 3,-11, 4,3, 0,6, -4,3, -3,-11], '#eafffc');
      path(c, [0,-17, 3,-11, 4,3, 0,5], '#2ccebe');
      path(c, [-8,1, -5,6, 0,8, 5,6, 8,1, 0,4], gold);
      gem(c, 0, 15, 2.7, 3.4, gold);
    } else if (kind === 'fire') {
      talisman(c);
    } else {
      const zig = [1,-16, 10,-16, 2,-3, 10,-3, -6,17, -2,3, -10,3, 1,-16];
      path(c, zig, '#441884', 3.6);
      path(c, zig, '#fffbe7');
      path(c, [-5,1, 5,-13, 0,-1, 5,-1, -3,10, 1,1], '#ae76ff');
    }
    relics.set(kind, image);
    return image;
  }

  function crown(c, kind, color, t) {
    const icon = relic(kind, color);
    c.save();
    c.translate(0, -112);
    ring(c, 0, 0, 61, 28, null, '#ffeca4cc', 1.6);
    for (let i = 0; i < 3; i++) {
      const a = t * .96 - Math.PI / 2 + i * TAU / 3, dx = Math.cos(a), dy = Math.sin(a);
      const k = 1.46 + dy * .14;
      ring(c, 0, 0, 61, 28, null, color, 3, a - .72, .57);
      c.save();
      c.translate(61 * dx, 28 * dy);
      c.rotate(dx * .5);
      c.globalAlpha *= .92 + .08 * dy;
      c.drawImage(icon, -20 * k, -28 * k, 40 * k, 56 * k);
      c.restore();
    }
    c.restore();
  }

  // 展翼后仍留足采样分辨率，左右翼与化神的第二重金翼都复用单翼贴图。
  const wings = new Map();
  function plumage(color) {
    if (wings.has(color)) return wings.get(color);
    const image = document.createElement('canvas');
    image.width = image.height = 360;
    const b = image.getContext('2d');
    b.scale(3, 3);
    b.translate(4, 76);
    const silk = b.createLinearGradient(0, 0, 106, -15);
    silk.addColorStop(0, '#15364bbd');
    silk.addColorStop(.45, color + 'c9');
    silk.addColorStop(.85, '#fff9db');
    silk.addColorStop(1, color);
    for (const inner of [false, true]) {
      for (let i = 0; i < (inner ? 5 : 7); i++) {
        b.save();
        b.rotate(inner ? -.32 + i * .24 : -.42 + i * .18);
        b.scale((inner ? .61 : 1) - i * i * .013, inner ? .76 : 1);
        b.beginPath();
        b.moveTo(0, 0);
        b.bezierCurveTo(26, -24, 67, -1, 110, -21);
        b.bezierCurveTo(88, 2, 51, 12, 0, 0);
        b.fillStyle = silk;
        b.fill();
        b.lineWidth = 1.5;
        b.strokeStyle = inner ? '#fff2ae' : color;
        b.stroke();
        b.beginPath();
        b.moveTo(13, -3);
        b.quadraticCurveTo(64, 3, 103, -17);
        b.strokeStyle = inner ? '#835b28' : '#fffbea';
        b.stroke();
        b.restore();
      }
    }
    wings.set(color, image);
    return image;
  }

  let wheel;
  function lotusWheel() {
    if (wheel) return wheel;
    wheel = document.createElement('canvas');
    wheel.width = wheel.height = 384;
    const b = wheel.getContext('2d');
    b.scale(2, 2);
    b.translate(96, 96);
    glow(b, 0, 0, gold, 96);
    ring(b, 0, 0, 75, 75, '#97501240', '#ffc040', 3);
    ring(b, 0, 0, 69, 69, null, '#fff8be', 1.5);
    for (let i = 0; i < 12; i++) {
      b.rotate(TAU / 12);
      b.beginPath();
      b.moveTo(0, -18);
      b.quadraticCurveTo(-20, -45, 0, -69);
      b.quadraticCurveTo(20, -45, 0, -18);
      b.fillStyle = '#ffba2d55';
      b.fill();
      b.strokeStyle = '#ffed9d';
      b.stroke();
      gem(b, 0, -78, 3, i % 3 ? 6 : 11, '#fff2a2');
    }
    return wheel;
  }

  // 九曜沿肩后雷轮游走；登临天门后雷轮升为金轮，脚下另开一层莲台。
  function firmament(c, stage, t) {
    const risen = stage >= 6, tone = risen ? gold : wind, r = risen ? 113 : 99;
    if (risen) {
      c.save();
      c.scale(1, SZ / SX);
      c.rotate(-t * .3);
      ring(c, 0, 0, 99, 99, '#ffbe2e21', gold, 2);
      c.lineWidth = 2;
      lotus(c, 95, 16, '#ffd77152', '#fff6c5');
      c.restore();
    }
    c.save();
    c.translate(0, -83);
    c.rotate(t * .35);
    ring(c, 0, 0, r, r, null, tone + 'af', 2);
    for (let i = 0; i < 9; i++) {
      c.rotate(TAU / 9);
      ring(c, 0, 0, r - 7, r - 7, null, '#fff6c9', 2.5, -1.82, .49);
      if (!risen) lightning(c, -33, -r + 6, 0, -r - 3, '#769aff', t * 7 + i);
      else path(c, [-9,-r+5, 0,-r-20, 9,-r+5, 0,-r+1], '#ffe399cd');
      gem(c, 0, -r, 8, 13, '#293857');
      gem(c, 0, -r, 5, 10, tone);
      gem(c, 0, -r, 2, 6, '#fffff0');
    }
    c.restore();
  }

  function spirit(c, h, stage, t, rise) {
    const color = h.art.color, beat = Math.sin(t * 3.4);
    if (stage >= 5) firmament(c, stage, t);
    if (stage >= 4) c.drawImage(lotusWheel(), -96, -182, 192, 192);
    glow(c, 0, -44, color, 66 + beat * 4, 89);
    for (const side of [-1, 1]) {
      c.save();
      c.scale(side, 1);
      if (stage >= 3) {
        const open = rise > 0 && !reduced.matches ? Math.min(1, .42 + (YunTrial.RISE - rise) * 1.1) : 1;
        c.save();
        c.translate(7, -41);
        c.scale(open, 1);
        c.rotate(.28 * (1 - open) - .07 - beat * .07);
        c.globalAlpha *= .8;
        if (stage >= 6) {
          c.save();
          c.rotate(.49);
          c.scale(1.42, .9);
          c.drawImage(plumage('#fff5cd'), -4, -76, 120, 120);
          c.restore();
        }
        if (stage >= 4) {
          c.save();
          c.rotate(-.55);
          c.scale(1.46, 1.22);
          c.drawImage(plumage(gold), -4, -76, 120, 120);
          c.restore();
        }
        c.scale((stage >= 4 ? 1.72 : 1.54) + beat * .09, 1.18 + beat * .06);
        c.drawImage(plumage(color), -4, -76, 120, 120);
        if (stage === 5) lightning(c, 15, -16, 98, -53, wind, t * 7 + side);
        c.restore();
      }
      const w = 37 + beat * 3;
      c.beginPath();
      c.moveTo(7, 3);
      c.bezierCurveTo(w + 33, -21, 15, -68, w, -101);
      c.bezierCurveTo(4, -78, w + 9, -33, 7, 3);
      c.fillStyle = color + 'b3';
      c.fill();
      c.strokeStyle = '#fffbd2b0';
      c.lineWidth = 1.4;
      c.stroke();
      for (let i = 0; i < 3; i++) {
        const a = 1 - (t * .46 + i / 3 + side * .11 + 1) % 1 * 2.35, r = w + 6 + i * 3;
        ring(c, 0, -49, r, 51, null, i === 1 ? gold : color, 2.3, a, .44);
        gem(c, r * Math.cos(a), 51 * Math.sin(a) - 49, 2, 5.5, '#fffde4');
      }
      c.restore();
    }
    glow(c, 0, -3, '#fff2a3', 33, 9);
    if (stage >= 2) crown(c, h.kind, color, t);
  }

  function lotus(c, r, count, color, edge) {
    c.save();
    c.fillStyle = color;
    c.strokeStyle = edge;
    for (let i = 0; i < count; i++) {
      c.rotate(TAU / count);
      const tip = r * (i % 2 ? .71 : .98);
      c.beginPath();
      c.moveTo(0, 0);
      c.quadraticCurveTo(-tip * .39, -tip * .46, 0, -tip);
      c.quadraticCurveTo(tip * .39, -tip * .46, 0, 0);
      c.fill();
      c.stroke();
    }
    c.restore();
  }

  // 演出期间战斗时钟可能不走，莲台、光锋和流金都只取渡劫剩余时间。
  function ascent(c, left, y) {
    const elapsed = YunTrial.RISE - left, still = reduced.matches;
    const u = still ? 1 : Math.min(1, elapsed / .78);
    const bloom = 1 - (1 - u) ** 3;
    const front = still ? 170 : Math.min(y + 90, elapsed * 300 + Math.max(0, elapsed - .25) ** 2 * 5200);
    c.save();
    c.globalAlpha *= Math.min(1, elapsed * 9, left * 1.35) * (still ? .55 : 1);
    c.save();
    c.scale(1, SZ / SX);
    const r = 20 + 122 * bloom;
    ring(c, 0, 0, r, r, '#ffd34a19', gold, 2);
    ring(c, 0, 0, r * .92, r * .92, null, '#fffbeab0', 1.5);
    lotus(c, r, 12, '#ffad252a', '#fff3ae');
    c.restore();
    glow(c, 0, -8, gold, r, 42);
    const w = 35 + 28 * bloom;
    const g = c.createLinearGradient(-w, 0, w, 0);
    g.addColorStop(0, '#f28f1400');
    g.addColorStop(.27, '#ffc335aa');
    g.addColorStop(.5, '#fffce0');
    g.addColorStop(.73, '#ffc335aa');
    g.addColorStop(1, '#f28f1400');
    c.globalAlpha *= 1 - .62 * u;
    c.fillStyle = g;
    c.fillRect(-w, -front, 2 * w, front);
    glow(c, 0, -front, '#fff9bd', w * 1.34, 18);
    if (!still) {
      for (let i = 0; i < 22; i++) {
        const p = (i * .618 + elapsed * (.52 + i % 4 * .14)) % 1;
        const x = Math.sin(i * 9.7 + p * 1.4) * (32 + 54 * p), dy = -p * Math.min(front, 440);
        path(c, [x,dy, x + 1,dy + Math.min(64, p * 98), x + 3,dy - 6], i % 3 ? gold : '#fffbd2');
        gem(c, x + 1, dy, 2.2, 7, '#fffced');
      }
    }
    c.restore();
  }

  function drop(c, d, t) {
    const x = X(d.x), y = Y(d.z, .28) + 2 * Math.sin(d.x + t * 4);
    const size = 4 + d.xp, color = d.xp >= 3 ? gold : '#50ffdb';
    glow(c, x, y, color, 17 + d.xp * 2);
    path(c, [x, y - size * 1.6, x + size, y, x, y + size * 1.6, x - size, y], color);
    path(c, [x, y - size * 1.4, x + size * .6, y, x, y + size * 1.3, x - size * .3, y], '#ffffea');
  }

  function seal(c, s, t) {
    if (s.progress >= 1) return;
    const x = X(s.x), y = Y(s.z), r = s.radius;
    glow(c, x, y, '#ed952a', r * 55, r * 29);
    circle(c, s, r, '#ffdc6326', '#ffdd88', 2);
    circle(c, s, r - .18, null, '#fff5afc4', 1.4);
    if (s.progress) circle(c, s, r, null, '#fffce6', 8, -Math.PI / 2, s.progress * TAU);
    for (let i = 0; i < 8; i++) {
      const a = t * .6 + i * TAU / 8;
      circle(c, s, r * .72, null, '#ffe897', 3, a, .49);
    }
    label(c, '阵', x, y + 9, '#ffed99', 32);
  }

  function warning(c, e) {
    const fraction = 1 - e.warning / e.windup;
    if (e.intent === 'rush') {
      const a = e.target, dx = a.x - e.x, dz = a.z - e.z;
      const scale = e.r / (Math.hypot(dx, dz) || 1);
      const u = dz * scale, v = -dx * scale;
      for (const n of [1, fraction]) {
        const x = e.x + dx * n, z = e.z + dz * n;
        const band = [X(e.x-u),Y(e.z-v), X(e.x+u),Y(e.z+v), X(x+u),Y(z+v), X(x-u),Y(z-v), X(e.x-u),Y(e.z-v)];
        path(c, band, '#ff361f58');
        path(c, band, '#ff9e66', 2);
      }
    } else if (e.intent === 'fan') {
      const x = X(e.x), y = Y(e.z, AIM);
      const len = e.kind === 'boss' ? 6 : 4;
      const dx = e.ax * SX * len, dy = e.az * SZ * len;
      path(c, [x,y, x+dx,y+dy], '#ff402eb3', 3);
      path(c, [x,y, x+dx*fraction,y+dy*fraction], '#ffdd99', 2);
    } else if (e.intent === 'nova') {
      circle(c, e, 3.4 - 2 * fraction, '#ff432828', '#ff9374', 3);
    }
    glow(c, X(e.x), Y(e.z, .6), danger, e.r * 85);
  }

  function rift(c, r, t) {
    const x = X(r.x), y = Y(r.z), radius = r.radius;
    if (r.zone && r.left <= 0) {
      // 残电不再扩大，浅色外弧只表示剩余时间，危险范围始终与判定相同。
      circle(c, r, radius, '#9a330bcc', '#ff9024', 3);
      circle(c, r, radius - .12, null, '#ffea99', 4, -Math.PI / 2, TAU * Math.max(0, 1 + r.left / r.zone));
      for (let i = 0; i < 3; i++) {
        const a = i * TAU / 3 + r.x;
        lightning(c, x, y, x + SX * radius * .83 * Math.cos(a), y + SZ * radius * .83 * Math.sin(a),
          amber, Math.floor(t * 8) + i);
      }
      glow(c, x, y, amber, 37, 16);
      return;
    }
    const progress = Math.max(0, 1 - r.left / r.delay);
    if (r.zone) {
      circle(c, r, radius, '#80330999', amber, 3);
      circle(c, r, radius * progress, '#ff921776', '#ffe29a', 2);
      for (let i = 0; i < 6; i++) circle(c, r, radius - .16, null, '#ffda82', 3, TAU * i / 6, .56);
      gem(c, x, y, 23, 21, '#61250eff');
      label(c, '封', x, y + 8, '#ffe29a', 24);
    } else {
      circle(c, r, radius, '#d4272288', '#ff7455', 3);
      circle(c, r, radius * progress, '#ff4a167d', '#ffecad', 2);
      if (!r.boon) label(c, '!', x, y + 9, '#ffe5c5', 33);
    }
  }

  let dusk;
  function trialSky(c, boss, t) {
    if (!dusk) {
      dusk = document.createElement('canvas');
      dusk.width = dusk.height = 192;
      const b = dusk.getContext('2d'), g = b.createRadialGradient(96, 96, 0, 96, 96, 96);
      g.addColorStop(0, '#150b1f0d');
      g.addColorStop(.49, '#1e102c3d');
      g.addColorStop(.56, '#670f2866');
      g.addColorStop(.76, '#210e22ce');
      g.addColorStop(1, '#10091cda');
      b.fillStyle = g;
      b.fillRect(0, 0, 192, 192);
    }
    c.save();
    const rx = YunTrial.RADIUS * SX, ry = YunTrial.RADIUS * SZ;
    c.globalAlpha = boss.rage ? .91 : .71;
    c.drawImage(dusk, CX - rx * 1.8, CY - ry * 1.8, rx * 3.6, ry * 3.6);
    for (let i = 0; i < 12; i++) {
      const a = i * TAU / 12 + t * .085;
      ring(c, CX, CY, rx, ry, null, '#ff633eaa', 4, a, .37);
      ring(c, CX, CY, rx, ry, null, '#ffdc9d', 1.4, a, .18);
    }
    c.restore();
  }

  function guardHalo(c, e, game, t, ready) {
    const guard = guardFor(game, e), h = bodyHeight('boss', game.stage) * SY;
    const r = .5 * h + 5, scale = spawnScale(e, ready);
    c.save();
    c.translate(X(e.x), Y(e.z) - h * .56 * scale);
    c.scale(scale, scale);
    glow(c, 0, 0, e.rage ? danger : guard.color, r * (e.rage ? 1.94 : 1.55));
    ring(c, 0, 0, r, r, '#260d212e', guard.color, 2.2);
    ring(c, 0, 0, r - 5, r - 5, null, '#ffe6acb8', 1);
    if (e.rage) {
      for (const side of [-1, 1]) {
        c.save();
        c.scale(side * r, r);
        const horn = [.68,-.61, 1.27,-1.27, 1.09,-.58, 1.35,-.78, 1.04,-.02, .68,-.61];
        path(c, horn, '#4c101c', .1);
        path(c, horn, danger);
        path(c, [.81,-.54, 1.2,-1.1, .98,-.38, 1.23,-.64, 1.01,-.16], '#ffdb77');
        c.restore();
      }
    }
    c.rotate(t * (e.rage ? .62 : .28));
    for (let i = 0; i < guard.count; i++) {
      c.rotate(TAU / guard.count);
      c.save();
      c.translate(0, -r);
      path(c, guard.mark, '#290f2c', 5);
      path(c, guard.mark, e.rage ? gold : guard.color, 2.6);
      gem(c, 0, 8, 2.6, 5.5, gold);
      c.restore();
    }
    c.restore();
  }

  function slipstream(c, e, t) {
    const r = e.r * SX;
    c.save();
    c.translate(X(e.x), Y(e.z, e.r * .44));
    c.rotate(Math.atan2(e.az * SZ, e.ax * SX));
    for (let i = -1; i <= 1; i++) {
      const y = i * r * .32, tail = r * (1.8 + .36 * Math.sin(14 * t + i * 3));
      path(c, [0,y-2, -tail,y, 0,y+2], wind);
    }
    c.restore();
  }

  function badge(c, boon, x, y, size) {
    const shield = boon === 'shield', tone = shield ? gold : wind;
    const edge = shield ? [0,-14, 12,-10, 11,4, 0,15, -11,4, -12,-10, 0,-14]
      : [-14,-11, 7,-11, 15,0, 7,11, -14,11, -10,0, -14,-11];
    c.save();
    c.translate(x, y);
    c.scale(size, size);
    path(c, edge, '#311521f2');
    path(c, edge, tone, 1.6);
    label(c, shield ? '护' : '疾', 0, 6, tone, 17);
    c.restore();
  }

  function mirrorWard(c, e, x, y, rx, ry, t) {
    const active = e.reflect > 0, tone = active ? '#ff849e' : '#ffce81';
    c.save();
    c.translate(x, y);
    if (!active) c.setLineDash([8, 6]);
    ring(c, 0, 0, rx, ry, active ? '#cf17452b' : null, tone, active ? 3.2 : 2.4);
    c.setLineDash([]);
    // 蓄势时八枚镜片朝内，反伤生效后翻转向外。静态模式也能分辨两态。
    for (let i = 0; i < 8; i++) {
      const a = i * TAU / 8 - (reduced.matches ? 0 : t * .68);
      c.save();
      c.translate(Math.cos(a) * rx, Math.sin(a) * ry);
      c.rotate(active ? a : a + Math.PI);
      path(c, [-8,-10, 14,0, -8,10, -3,0], active ? '#a60d38' : '#68401d');
      path(c, [-8,-10, 14,0, -8,10], tone, 2.4);
      path(c, [-4,-4, 5,0, -4,4], '#fff5d9', 2);
      c.restore();
    }
    c.restore();
  }

  function guardMark(c, phase, x, y) {
    const active = phase === 'reflect', warn = phase === 'reflectWarn';
    const tone = active ? '#ff96ab' : warn ? '#ffb467' : gold;
    const plate = [-44,0, -31,-20, 31,-20, 44,0, 31,20, -31,20, -44,0];
    c.save();
    c.translate(x, Math.max(23, y));
    path(c, plate, active ? '#a70f32' : warn ? '#64290d' : '#3d260f');
    path(c, plate, tone, 2.5);
    label(c, active ? '反伤' : warn ? '收招' : '无敌', 0, 9, active ? '#fff4d6' : tone, 25);
    c.restore();
  }

  function enemyMarks(c, game, t) {
    for (const e of game.enemies) {
      if (e.hp <= 0) continue;
      const x = X(e.x), y = Y(e.z), h = bodyHeight(e.kind, game.stage) * SY;
      const rx = e.r * SX * 1.38 + 3, size = .8 + e.r * .24;
      const marks = game.kind === 'thunder' && game.marksOn(e);
      if (marks) {
        const my = Math.max(24, y - h - 26);
        if (marks === 2) glow(c, x, my, '#9855ff', 34, 18);
        for (const side of [-1, 1]) {
          const mx = x + side * 8;
          gem(c, mx, my, 8, 11, '#241336');
          gem(c, mx, my, 6, 8, side < 0 || marks === 2 ? thunder : '#5e5070');
          if (marks === 2) gem(c, mx, my, 3, 6, '#fffadf');
        }
      }
      if (e.shield > 0) {
        ring(c, x, y - h * .49, rx, h * .59, '#fff5a219', gold, 2.3);
        ring(c, x, y - h * .49, rx - 4, h * .56, null, '#fff7d8', 2, 3.37, 1.04);
        if (e.kind !== 'boss') badge(c, 'shield', x + rx * .86, y - h * .68, size);
      } else if (e.reflectWarn > 0 || e.reflect > 0) {
        mirrorWard(c, e, x, y - h * .49, rx, h * .61, t);
      }
      if (e.haste > 0) badge(c, 'haste', x - rx * .86, y - h * .68, size);
      if (e.kind === 'boss') {
        const phase = game.phaseOf(e);
        if (phase) guardMark(c, phase, x + rx, y - h * .72);
        if (game.bosses.length > 1) {
          const name = YunTrial.waves[game.stage].twins[game.bosses.indexOf(e)];
          label(c, name, x, y + e.r * SZ + 24, guardFor(game, e).color, 23);
        }
        continue;
      }
      if (e.hp === e.maxHp) continue;
      c.fillStyle = '#311e21';
      c.fillRect(x - 19, y - h - 12, 38, 5);
      c.fillStyle = '#ff8c72';
      c.fillRect(x - 18, y - h - 11, 36 * e.hp / e.maxHp, 3);
    }
  }

  function skySword(c, lift, stage, index) {
    const color = YunTrial.arts.sword.color;
    c.save();
    if (index) {
      c.rotate(index === 4 ? 0 : index % 2 ? -.36 : .36);
      const size = index === 4 ? 1.14 : stage >= 4 ? .83 : .7;
      c.scale(size, size);
    }
    c.translate(0, -375 * lift ** 3 - 135 * (1 - (1 - lift) ** 4));
    glow(c, 0, -143, color, 85, 216);
    if (stage >= 4) c.drawImage(lotusWheel(), -96, -303, 192, 192);
    ring(c, 0, -207, 57, 57, null, '#ffeda8bd', 2);
    path(c, [0,-291, 0,-205], '#0c454d', 15);
    for (let i = 0; i < 6; i++) path(c, [-7,-280+i*11, 7,-275+i*11], gold, 3);
    gem(c, 0, -293, 12, 19, gold);
    gem(c, 0, -293, 6, 10, '#0e8d83');
    for (const side of [-1, 1]) {
      c.save();
      c.scale(side, 1);
      if (stage >= 3) c.drawImage(plumage(stage >= 4 ? gold : color), 31, -278, 120, 120);
      path(c, [0,0, 17,-45, 24,-176, 16,-207, 0,-207], side > 0 ? '#1cb6ad' : '#b6fff0');
      path(c, [0,0, 17,-45, 24,-176, 16,-207], '#fffddf', 3);
      path(c, [0,-43, 10,-166, 0,-191], '#09626a');
      path(c, [0,-208, 13,-222, 33,-205, 66,-220, 46,-191, 20,-187, 0,-165], '#744028', 5);
      path(c, [0,-208, 13,-222, 33,-205, 66,-220, 46,-191, 20,-187, 0,-165], gold);
      path(c, [8,-200, 29,-199, 55,-211, 38,-196, 16,-192], '#0c696b');
      path(c, [24,-181, 42,-184, 28,-174, 13,-113], '#fff1b3');
      c.restore();
    }
    path(c, [0,-201, 0,-12], '#fffcd6', 2.5);
    for (let i = 0; i < 3; i++) gem(c, 0, -152 + 23 * i, 5 - i, 9 - i, gold);
    gem(c, 0, -205, 20, 30, '#fff2a5');
    gem(c, 0, -205, 15, 22, '#0a4a58');
    gem(c, 0, -205, 9, 16, color);
    gem(c, 0, -205, 4, 9, '#fffde3');
    c.restore();
  }

  function eightSeals(c, f, lift, pulse, u) {
    const rx = f.radius * SX * .78, ry = f.radius * SZ * .78, red = f.stage >= 4;
    const icon = relic('fire', YunTrial.arts.fire.color);
    ring(c, 0, 0, rx, ry, null, '#ffbd52be', 2);
    c.save();
    c.scale(1, SZ / SX);
    // 聚妖时符火向内汇，收到末击才反向绽开。化神阵心常驻一朵小红莲。
    if (red || f.last) {
      const d = f.last ? .24 + .76 * Math.sqrt(u) : .4 + .08 * pulse;
      lotus(c, rx * d, red ? 16 : 8, red ? '#ff302b5c' : '#ff802b51', red ? '#ff9761' : gold);
    }
    if (f.stage >= 3 && !f.last) {
      const d = rx * (.86 - .64 * u);
      for (let i = 0; i < 8; i++) {
        c.rotate(TAU / 8);
        path(c, [-26,-d-71, 0,-d-12, 26,-d-71, 0,-d+14], red ? '#ff6339' : '#ffde83');
        gem(c, 0, -d, 5, 16, '#fff7bf');
      }
    }
    const square = [-126,-191, 126,-191, 126,191, -126,191, -126,-191];
    path(c, square, '#ff821322');
    path(c, square, '#ac3516', 14);
    path(c, square, gold, 4);
    c.scale(17, 14);
    rune(c, '#b53513', 2.5);
    rune(c, '#ffeb8c', 1.2);
    c.restore();
    for (let i = 0; i < 8; i++) {
      const a = i * TAU / 8, x = rx * Math.cos(a), y = ry * Math.sin(a);
      c.save();
      c.translate(x, y);
      ring(c, 0, 0, 37, 15, '#ff902a28', gold, 2);
      glow(c, 0, -37, red ? '#ff391b' : '#ff7221', 49, 77 + pulse * 53);
      path(c, [-21,0, 0,-65-pulse*105, 21,0], red ? '#ff613070' : '#ffd55750');
      c.translate(0, -36 - lift + 10 * pulse);
      c.rotate(.14 * Math.cos(a));
      c.scale(2.1, 2.1);
      c.drawImage(icon, -20, -28, 40, 56);
      c.restore();
    }
  }

  function thunderEye(c, f, phase, charge) {
    const y = -105, n = f.stage >= 4 ? 8 : 6;
    glow(c, 0, y, '#9b52ff', 84, 66);
    if (f.stage >= 4) c.drawImage(lotusWheel(), -52, y - 52, 104, 104);
    ring(c, 0, y, 23, 23, '#6c36b37d', thunder, 2);
    if (!charge) lightning(c, 0, y - 262, 0, y, '#9958ff', phase);
    const turn = reduced.matches ? 0 : f.index % 2 * Math.PI / n;
    for (let i = 0; i < n; i++) {
      const a = TAU * i / n + turn, x = f.radius * SX * Math.cos(a), z = f.radius * SZ * Math.sin(a);
      gem(c, x, z, 5, 10, f.stage >= 4 ? gold : thunder);
      if (i % 2 === 0) lightning(c, x, z, 0, y, '#a972ff', phase + i);
      else lightning(c, x, z, -x * .82, z, thunder, phase - i);
    }
    gem(c, 0, y, 10, 27, '#fff6d3');
  }

  // 阵地来自当前快照，落点和冲击只响应实际事件；不在渲染端另计连击次数。
  function divine(c, f, time) {
    const u = (time - f.start) / f.life, charge = f.type === 'invoke', still = reduced.matches;
    const color = YunTrial.arts[f.kind].color;
    const lift = still || !charge ? 0 : 1 - u;
    const pulse = still || charge ? 0 : (1 - u) ** 3;
    c.save();
    c.translate(X(f.x), Y(f.z));
    c.globalAlpha = (f.remote ? .57 : .92) * (charge ? .2 + .8 * u : Math.min(1, (1 - u) * 3));
    const reach = f.kind === 'sword' && !charge && !f.index ? YunTrial.RADIUS : f.radius;
    const wave = reach * (still ? 1 : charge ? 1 + lift * .24 : Math.min(1, Math.sqrt(u * 1.55)));
    if (f.last && f.stage >= 5) {
      const surge = YunTrial.RADIUS * (still ? 1 : Math.sqrt(u));
      ring(c, CX - X(f.x), CY - Y(f.z), surge * SX, surge * SZ, null, gold, 3 + 5 * pulse);
    }
    ring(c, 0, 0, wave * SX, wave * SZ, null, color, 2 + 6 * pulse);
    ring(c, 0, 0, wave * SX * .96, wave * SZ * .96, null, '#fff4b2', 1.8);
    if (f.kind === 'sword') {
      ring(c, 0, 0, f.radius * SX, f.radius * SZ, '#3adbc119', gold, 2.4);
      skySword(c, lift, f.stage, f.index);
      if (!charge) {
        glow(c, 0, 0, color, f.index ? 167 : 294, 52);
        glow(c, 0, 0, '#fffcdc', f.index ? 94 : 156, 24);
        for (let i = 0; i < 18; i++) {
          const a = i * TAU / 18, dx = Math.cos(a) * SX, dy = Math.sin(a) * SZ;
          path(c, [dx*wave,dy*wave, dx*wave*.78,dy*wave*.78-5, dx*wave*.75,dy*wave*.75+4], i % 2 ? gold : color);
        }
      }
    } else if (f.kind === 'fire') {
      eightSeals(c, f, 85 * lift, pulse, still ? .7 : u);
    } else {
      thunderEye(c, f, still ? 0 : Math.floor(u * 3), charge);
    }
    c.restore();
  }

  function floor(c, game, time, ready, rites) {
    c.clearRect(0, 0, W, H);
    const p = game.player, color = game.art.color, t = reduced.matches ? 0 : time;
    if (game.boss?.hp > 0) trialSky(c, game.boss, t);
    for (const h of game.heroes) {
      if (!h.divine || h.gone || !h.player.hp) continue;
      const s = h.divine, eye = h.kind === 'thunder' ? h.player : s;
      if (h.kind === 'thunder' && game.stage >= 3) {
        circle(c, eye, s.radius, '#8a77f32d', '#ffeebca6', 2);
        circle(c, eye, s.radius - .42, null, '#e6d2ff99', 2);
      }
      if (h.kind === 'sword' && s.index && !reduced.matches && s.tick < .4) {
        const lift = Math.max(0, s.tick - (game.visualDelta || 0)) / .4;
        c.save();
        c.translate(X(s.x), Y(s.z));
        c.globalAlpha = (h.player === p ? .92 : .57) * (1 - lift);
        skySword(c, lift, game.stage, s.index);
        c.restore();
      }
      for (let i = 0; i < 8; i++) {
        circle(c, eye, s.radius, null, h.art.color, 3, t * .32 + i * TAU / 8, .52);
        circle(c, eye, s.radius - .22, null, gold, 2, -t * .24 + i * TAU / 8, .23);
      }
    }
    for (const f of rites) divine(c, f, time);
    for (const d of game.drops) drop(c, d, t);
    for (const s of game.seals) seal(c, s, t);
    for (const hero of game.heroes) {
      if (hero.gone || !hero.player.hp || !hero.spell || hero.kind !== 'fire') continue;
      const s = hero.spell;
      circle(c, s, s.radius, '#ff912633', '#ffc65e', 2);
      for (let i = 0; i < 8; i++) circle(c, s, s.radius - .25, null, gold, 4, t + i * TAU / 8, .5);
    }
    for (const e of game.enemies) {
      if (e.hp <= 0) continue;
      const x = X(e.x), y = Y(e.z);
      glow(c, x, y, '#071316', e.r * 88, e.r * 34);
      if (e.haste > 0) slipstream(c, e, t);
      if (e.spawn > 0 && !ready) circle(c, e, e.r + e.spawn, '#ff37122d', '#ffac76', 2);
      if (e.frozen > 0 || e.stun > 0) circle(c, e, e.r, '#59c9ff40', '#9fddff', 2);
      if (e.kind === 'boss') {
        guardHalo(c, e, game, t, ready);
        circle(c, e, e.r, '#bf251c63', '#ff7543', 3);
      }
    }
    for (const h of game.heroes) {
      if (h.gone || !h.player.hp || (!game.stage && !game.rise)) continue;
      const y = Y(h.player.z);
      c.save();
      c.translate(X(h.player.x), y);
      if (h.player !== p) c.globalAlpha = .66;
      if (game.rise > 0) ascent(c, game.rise, y);
      if (game.stage >= 1) spirit(c, h, game.stage, t, game.rise);
      c.restore();
    }
    for (const e of game.enemies) if (e.hp > 0 && e.warning > 0) warning(c, e);
    for (const r of game.rifts) rift(c, r, t);
    for (const h of game.heroes) {
      if (!game.online || h.gone) continue;
      if (!h.player.hp) {
        circle(c, h.player, 2.4, '#083e3d70', gold, 2.4);
        circle(c, h.player, 2.2, null, '#87ffdb', 8, -Math.PI / 2, h.rescue * TAU);
      } else if (h.player !== p) {
        circle(c, h.player, .9, '#072c3088', h.art.color, 2);
      }
    }
    if (!p.hp) return;
    const x = X(p.x), y = Y(p.z);
    glow(c, x, y, '#091721', 54, 23);
    circle(c, p, 1.02, '#0d463c66', color, 2.6);
    circle(c, p, .9, null, '#fff3b9a8', 1);
    for (let i = 0; i < 3; i++) {
      const a = t * 1.6 + i * TAU / 3;
      circle(c, p, 1.12, null, '#ffeda4', 2.5, a, .86);
      if (!game.stage) {
        const dx = x + 1.12 * SX * Math.cos(a + 1.02), dy = y + 1.12 * SZ * Math.sin(a + 1.02);
        gem(c, dx, dy, 3.6, 5, color);
        gem(c, dx, dy, 1.8, 3.2, '#fff8cd');
      }
    }
    path(c, [x + p.ax*SX*1.65, y + p.az*SZ*1.65,
      x + (1.11*p.ax-.26*p.az)*SX, y + (1.11*p.az+.26*p.ax)*SZ,
      x + (1.11*p.ax+.26*p.az)*SX, y + (1.11*p.az-.26*p.ax)*SZ], '#fff3be');
  }

  function projectiles(c, game, time, remote) {
    const color = game.art.color;
    if (game.tether) lightningChain(c, game, time, remote);
    if (game.kind === 'thunder' && game.spell) {
      thunderBeam(c, game.spell, 1 - game.spell.tick / game.art.windup, true, remote);
    }
    for (const s of game.shots) {
      const x = X(s.x), y = Y(s.z, AIM), a = Math.atan2(s.az * SZ, s.ax * SX);
      if (game.kind === 'sword') {
        blade(c, x, y, a, color, s.ultimate ? 1.48 : 1);
      } else if (game.kind === 'fire') {
        c.save();
        c.translate(x, y);
        c.rotate(a);
        glow(c, -6, 0, '#ff712c', 50, 29);
        path(c, [-57,2,-20,-7,10,0,-23,8], '#ff7031be');
        c.fillStyle = '#fff6a1';
        c.fillRect(-14, -7, 26, 14);
        path(c, [9,0,-10,0,-6,4,-6,-4,4,-4,4,4,0,4,0,-4], '#e13611', 2);
        c.restore();
      }
    }
    for (const o of game.orbit) {
      const facing = Math.atan2(Math.sin(o.dir) * SZ, Math.cos(o.dir) * SX);
      blade(c, X(o.x), Y(o.z,.73), facing, game.ranks.frost ? '#8bd7ff' : gold, 1.25);
    }
    if (game.player.ward > 0) {
      const p = game.player, x = X(p.x), y = Y(p.z, .94);
      ring(c, x, y, 53, 61, '#ffda582b', '#fff6cf', 2);
      ring(c, x, y, 58, 66, null, gold, 4, -Math.PI / 2, TAU * p.ward / (1 + game.ranks.ward * .5));
      for (let i = 0; i < 4; i++) {
        const a = i * TAU / 4 + (reduced.matches ? 0 : time * 1.9);
        c.drawImage(relic('fire', color), x + Math.cos(a) * 55 - 17, y + Math.sin(a) * 55 - 24, 34, 48);
      }
      label(c, '金身', x, y + 86, '#fff2ab', 22);
    }
  }

  function enemyShots(c, game) {
    for (const d of game.darts) {
      const x = X(d.x), y = Y(d.z, AIM);
      path(c, [x,y,x-d.vx*4,y-d.vz*1.9], '#ff351caa', 9);
      glow(c, x, y, '#ff2817', 26);
      ring(c, x, y, 8.7, 8.7, '#f52420', '#ffce80');
      ring(c, x, y, 4, 4, '#ffefb8');
    }
  }

  function bursts(c, fx, t, game) {
    const color = game.art.color;
    for (const f of fx) {
      const u = (t - f.start) / f.life, a = f.type;
      const x = X(f.x), y = Y(f.z);
      c.globalAlpha = Math.min(1, (1 - u) * 1.7);
      if (a === 'hit' || a === 'heal' || a === 'hurt') {
        const hurt = a === 'hurt', heal = a === 'heal';
        const h = a === 'hit' ? bodyHeight(f.kind, game.stage) * SY + 16
          : titles[game.stage].above + (game.online ? 30 : 0) + 42;
        const text = heal ? '+' + f.gain : hurt ? (f.reflected ? '反伤 −' : '−') + f.damage : f.damage;
        const tone = heal ? '#8bffbd' : hurt ? '#ff8765' : f.crit ? gold : '#fffdee';
        if (f.thunder) {
          const pop = reduced.matches ? 0 : 15 * (1 - Math.min(1, u * 4));
          label(c, text, x + f.offset, Math.max(64, y - h - 27 - Math.sqrt(u) * 56), f.crit ? gold : '#f6e5ff', (f.thunder === 2 ? 51 : 32) + pop);
        } else label(c, text, x + f.offset, y - h - Math.sqrt(u) * 39, tone, f.crit || heal || hurt ? 28 : 19);
      } else if (a === 'rage') {
        const top = y - bodyHeight('boss', game.stage) * SY - 60;
        label(c, '回天 +' + f.gain, x, (top < 60 ? y + 58 : top) - (reduced.matches ? 0 : u * 32), '#9affcb', 30);
      } else if (a === 'beam') {
        thunderBeam(c, f, u, false, f.remote);
      } else if (a === 'arc') {
        lightning(c, x, y - 22, X(f.tx), Y(f.tz) - 22, f.secondary ? wind : thunder, Math.floor(u * 3));
      } else if (a === 'bolt' && f.main) {
        skyBolt(c, x, y, f, u);
      } else if (a === 'bolt' || a === 'strike') {
        const tone = a === 'bolt' ? thunder : f.zone ? amber : danger;
        lightning(c, x + 8, y - 320, x, y - 8, tone, Math.floor(u * 5));
        glow(c, x, y - 5, tone, 64, 40);
        if (f.judgment) {
          ring(c, x, y, 24 + u * 40, 10 + u * 18, null, f.back ? gold : thunder, 3);
        }
        if (a === 'strike') circle(c, f, f.radius, f.zone ? '#ffad326b' : '#ff64396b', '#ffd08a');
      } else if (a === 'dash') {
        const length = Math.min(u * 2, 1) * 4;
        for (const d of [-.28, 0, .28]) {
          const dx = x - f.dz * SX * d, dy = y - 24 + f.dx * SZ * d;
          path(c, [dx,dy,dx+f.dx*SX*length,dy+f.dz*SZ*length], color + 'b0', d ? 2 : 6);
        }
      } else if (a === 'kill') {
        for (let i = 0; i < 8; i++) {
          const dx = Math.cos(i * 2.4) * (38 + i * 3), dy = Math.sin(i * 2.4) * 31;
          path(c, [x+dx*u,y-20+dy*u, x+dx*(u+.14),y-20+dy*(u+.14)], i%2 ? '#ffae55' : '#fff2b5', 3);
        }
      } else {
        const tone = a === 'seal' ? gold : a === 'blast' || a === 'burn' ? '#ff9634' : color;
        const r = (f.radius || 4) * Math.sqrt(u) * (a === 'seal' ? 4 : 1);
        circle(c, f, r, tone + '39', tone, 5 - u * 4);
        circle(c, f, r * .88, null, '#fff4c0', 1.5);
        glow(c, x, y, tone, r * 33, r * 13);
        if (a === 'blast' || a === 'burn') {
          for (let i = 0; i < 10; i++) {
            const px = x + Math.sin(i * 2.4) * r * 31, py = y + Math.cos(i * 2.4) * r * 14;
            path(c, [px-5,py,px+5,py,px+9,py-(25+i*3)*(1-u)], i%2 ? '#ff7639' : '#ffdf7a');
          }
        }
      }
    }
    c.globalAlpha = 1;
  }

  function cursor(c, game, aim) {
    const p = game.player;
    const px = X(p.x), py = Y(p.z, AIM);
    const x = X(p.x + aim.aimX), y = Y(p.z + aim.aimZ, AIM);
    const d = Math.hypot(x - px, y - py);
    if (d > 80) {
      c.setLineDash([3, 9]);
      path(c, [px + (x-px)*46/d,py + (y-py)*46/d,x,y], '#fffae29e', 1.5);
      c.setLineDash([]);
    }
    ring(c, x, y, 13, 13, '#0b1f2329', '#08242680', 5);
    ring(c, x, y, 13, 13, null, '#fff3d5', 1.8);
    ring(c, x, y, 2.5, 2.5, '#fff4c5');
    for (const sign of [-1, 1]) {
      path(c, [x + sign * 9,y,x + sign * 19,y], '#fff4c5', 2);
      path(c, [x,y + sign * 9,x,y + sign * 19], '#fff4c5', 2);
    }
  }

  class View {
    constructor() {
      this.el = document.getElementById('world');
      this.ground = document.getElementById('ground').getContext('2d');
      this.effects = document.getElementById('effects').getContext('2d');
      this.scene = new THREE.Scene();
      this.camera = new THREE.OrthographicCamera(-CX/SX, (W-CX)/SX, CY/SX, (CY-H)/SX, .1, 140);
      this.camera.position.set(0, SZ * 1.5, SY * 1.5);
      this.camera.lookAt(0, 0, 0);
      const sun = new THREE.DirectionalLight(0xffefd1, 2.2);
      sun.position.set(-6, 9, 6);
      this.scene.add(new THREE.HemisphereLight(0xfffaeb, 0xb2c4ed, 2.05), sun);
      this.gl = new THREE.WebGLRenderer({ canvas: document.getElementById('figures'), alpha: true, antialias: true });
      this.bodies = new Map();
      this.pool = {};
      this.reset();
      this.resize();
    }

    resize() {
      const size = Math.max(.6, Math.min(1.65, this.el.clientWidth / W * devicePixelRatio));
      const width = Math.round(W * size), height = Math.round(H * size);
      for (const c of [this.ground, this.effects]) {
        c.canvas.width = width;
        c.canvas.height = height;
        c.setTransform(width / W, 0, 0, height / H, 0, 0);
        c.lineJoin = c.lineCap = 'round';
      }
      this.gl.setSize(width, height, false);
    }

    aimAt(clientX, clientY, p, rotated) {
      const box = this.el.getBoundingClientRect();
      const x = (clientX - box.left) / box.width, y = (clientY - box.top) / box.height;
      return { aimX: ((rotated ? y : x) * W - CX) / SX - p.x,
        aimZ: ((rotated ? 1 - x : y) * H - CY + SY * AIM) / SZ - p.z };
    }

    reset() {
      this.fx = [];
      this.rites = [];
      this.shake = 0;
      this.el.style.transform = '';
    }

    notify(type, data, game, remote = false) {
      if (type === 'cast' && data.kind === 'thunder') return;
      if (type === 'invoke' || type === 'smite') {
        const life = type === 'invoke' ? .5 : data.kind === 'sword' && data.last ? .93 : YunTrial.arts[data.kind].pulse;
        this.rites.push({ ...data, type, life, start: game.time, remote });
      } else if (duration[type]) {
        const life = data.main ? (data.divine ? .58 : .27) : data.thunder === 2 ? .78 : duration[type];
        this.fx.push({ ...data, type, life, remote, start: game.time, offset: Math.random() * 28 - 14 });
      }
      if (remote || reduced.matches) return;
      if (type === 'bolt' && data.main) {
        this.shake = Math.max(this.shake, game.time + (data.divine ? .46 : .115));
      }
      const finish = type === 'smite' && data.stage >= 4 && data.last;
      const impact = finish || type === 'beam' || (type === 'smite' && data.kind === 'sword');
      if (impact || type === 'hurt' || type === 'cast' || type === 'seal') {
        this.shake = Math.max(this.shake, game.time + (finish ? .45 : impact ? .36 : .23));
      }
    }

    models(game, t, ready) {
      const keyFor = (e, kind) => kind === 'boss' ? 'boss' + game.stage + (e === game.bosses[1] ? '-storm' : '') : kind;
      for (const [e, model] of this.bodies) {
        if (game.heroes.some(h => !h.gone && h.player === e && h.kind === model.key) ||
            (game.enemies.includes(e) && keyFor(e, e.kind) === model.key)) continue;
        this.scene.remove(model.root);
        this.pool[model.key].push(model);
        this.bodies.delete(e);
      }
      const place = (e, kind) => {
        const guard = kind === 'boss' ? guardFor(game, e) : null;
        let model = this.bodies.get(e);
        if (!model) {
          const key = keyFor(e, kind), stack = this.pool[key] ||= [];
          model = stack.pop() || { key, ...createBody(kind, guard), offset: Math.random() * 8 };
          this.bodies.set(e, model);
          this.scene.add(model.root);
        }
        const root = model.root;
        root.position.set(e.x, 0, e.z);
        root.rotation.y = Math.atan2(e.ax, e.az);
        root.scale.setScalar(spawnScale(e, ready) * (guard ? guard.scale : 1));
        root.visible = e.hp > 0;
        model.animate(t + model.offset, +e.moving, e.attack, e.hit);
      };
      for (const hero of game.heroes) if (!hero.gone) place(hero.player, hero.kind);
      for (const e of game.enemies) place(e, e.kind);
      this.gl.render(this.scene, this.camera);
    }

    draw(game, aim, ready) {
      const p = game.player, t = game.time + (game.visualDelta || 0);
      if (this.rites.length) this.rites = this.rites.filter(f => t - f.start < f.life);
      floor(this.ground, game, t, ready, this.rites);
      this.models(game, t, ready);
      const c = this.effects;
      c.clearRect(0, 0, W, H);
      // 背光在地面画布，衣袍上的微光和掠过身体的金线要在模型之后绘制。
      if (game.stage) {
        const front = (YunTrial.RISE - game.rise) * 300;
        for (const h of game.heroes) {
          if (h.gone || !h.player.hp) continue;
          const x = X(h.player.x), y = Y(h.player.z);
          c.globalAlpha = h.player !== p ? .14 : reduced.matches ? .24 : .25 + .05 * Math.sin(t * 3.4);
          glow(c, x, y - 40, h.art.color, 45, 67);
          if (game.rise && !reduced.matches && front < 100) {
            c.globalAlpha = Math.sin(Math.PI * front / 100);
            glow(c, x, y - front, gold, 64, 23);
            path(c, [x-42,y-front, x,y-front-3, x+42,y-front, x,y-front+3], '#fff9c5');
          }
        }
        c.globalAlpha = 1;
      }
      if (!ready && !game.rise && p.hp && p.invul > 0 && !p.ward) ring(c, X(p.x), Y(p.z, .9), 43, 49, game.art.color + '29', '#ffedbbaa');
      for (const h of game.heroes) if (!h.gone && h.player.hp) projectiles(c, h, t, h.player !== p);
      if (p.surge > 0 && p.hp) {
        const angle = reduced.matches ? 0 : t * 5;
        circle(c, p, 1.44, null, gold, 4, angle, TAU * p.surge / 2);
        for (let i = 0; i < 3; i++) {
          const a = angle + TAU * i / 3;
          lightning(c, X(p.x) + Math.cos(a) * 56, Y(p.z) + Math.sin(a) * 29, X(p.x), Y(p.z, 1), thunder, Math.floor(t * 13));
        }
      }
      this.fx = this.fx.filter(f => t - f.start < f.life);
      bursts(c, this.fx, t, game);
      enemyMarks(c, game, t);
      for (const h of game.heroes) {
        if (h.gone) continue;
        const own = h.player === p, x = X(h.player.x), y = Y(h.player.z);
        if (!h.player.hp) {
          if (game.online) label(c, `${h.name} · ${h.rescue ? Math.round(h.rescue * 100) + '%' : '待救援'}`, x, y + 6, gold, 21);
          continue;
        }
        const above = y - titles[game.stage].above;
        realmTitle(c, game.stage, x, above - (game.online ? 30 : 0), t, own);
        if (game.online) {
          label(c, own ? '我 · ' + h.name : h.name, x, above < 70 ? y + 46 : above + 9,
            own ? '#ffedab' : h.art.color, own ? 21 : 18);
        }
      }
      // 借雷印压在圈的下沿，避免正中的守关怪遮字。敌弹与准星始终在特效之上。
      for (const r of game.rifts) {
        if (r.boon) badge(c, r.boon, X(r.x), Y(r.z) + r.radius * SZ - 3, 1.45);
      }
      enemyShots(c, game);
      if (aim) cursor(c, game, aim);
      if (this.shake > 0) {
        const k = reduced.matches ? 0 : Math.max(0, this.shake - t) * 15;
        if (!k) this.shake = 0;
        this.el.style.transform = k ? `translate(${k * Math.sin(t * 106)}px,${k * Math.cos(t * 138)}px)` : '';
      }
    }
  }
  return View;
})();
