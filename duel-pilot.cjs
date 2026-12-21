'use strict';

// 仅供单人和组队通关测试：每 100 ms 从八个移动方向选一个，不改战场或读取下一招。
module.exports = function duelInput(run, hero) {
  const p = hero.player, boss = run.boss, { speedFor, divineLimit } = globalThis.YunTrial;
  const speed = speedFor(run.stage, hero.ranks.stride);
  const aimX = boss.x - p.x, aimZ = boss.z - p.z, range = Math.hypot(aimX, aimZ);
  const attack = !run.guardPhase;
  // 平时侧绕守关者，收招时拉开距离。用短程弹道和落雷预警挑缺口，而不是一直贴着固定圆跑。
  const tangent = Math.atan2(-aimZ, -aimX) + Math.PI / 2 + Math.atan((range - (attack ? 5.5 : 8)) / 2);
  let best = Infinity, move;
  for (let i = 0; i < 8; i++) {
    const angle = i * Math.PI / 4, mx = Math.cos(angle), mz = Math.sin(angle);
    let score = 1 - Math.cos(angle - tangent), danger = 0;
    for (let j = 0; j < 7; j++) {
      const t = .04 + j * .08, x = p.x + mx * speed * t, z = p.z + mz * speed * t;
      if (Math.hypot(x, z) > 14.5) score += 2;
      if (t < p.invul) continue;
      if (run.darts.some(d => Math.hypot(x - d.x - d.vx * t, z - d.z - d.vz * t) < .96) ||
          run.rifts.some(r => r.left <= t + .04 && r.left + r.zone >= t - .04 && Math.hypot(x - r.x, z - r.z) < r.radius + .5) ||
          run.enemies.some(e => e.spawn <= t && Math.hypot(x - e.x, z - e.z) < e.r + .95)) {
        danger += (7 - j) ** 2;
      }
    }
    if (score + danger >= best) continue;
    best = score + danger;
    move = { mx, mz, dash: danger >= 36 && !p.invul && !p.dashCd };
  }
  return { ...move, aimX, aimZ, fire: attack, cast: attack && range < 9 && !p.spellCd,
    divine: attack && !hero.divine && p.divineSpent < divineLimit(run.stage) };
};
