'use strict';
const { DatabaseSync } = require('node:sqlite');

const order = {
  hunt: 'r.kills DESC, r.won DESC, r.elapsed ASC',
  clear: 'r.elapsed ASC, r.kills DESC',
  power: "json_extract(h.value,'$.damage') DESC, r.won DESC, r.elapsed ASC",
  recent: 'r.ended DESC'
};

class Scores {
  constructor(file) {
    this.db = new DatabaseSync(file);
    this.db.exec(`CREATE TABLE IF NOT EXISTS runs (
      id INTEGER PRIMARY KEY, ended INTEGER NOT NULL, size INTEGER NOT NULL,
      won INTEGER NOT NULL, stage INTEGER NOT NULL, elapsed INTEGER NOT NULL,
      kills INTEGER NOT NULL, heroes TEXT NOT NULL
    )`);
    this.insert = this.db.prepare(`INSERT INTO runs (ended,size,won,stage,elapsed,kills,heroes)
      VALUES (?,?,?,?,?,?,?)`);
  }

  // 只保存房间结算的一份快照，不记录地址、设备标识或客户端提交的分数。
  record(run) {
    const heroes = run.heroes.map(({ name, kind, kills, damage, saves, gone }) =>
      ({ name, kind, kills, damage, saves, gone }));
    return this.insert.run(Date.now(), heroes.length, +(run.state === 'won'), run.stage,
      Math.round(run.time * 1000), run.kills, JSON.stringify(heroes)).lastInsertRowid;
  }

  list(query) {
    const mode = Object.hasOwn(order, query.get('mode')) ? query.get('mode') : 'hunt';
    const power = mode === 'power';
    const size = /^[1-4]$/.test(query.get('size')) ? Number(query.get('size')) : 0;
    const monday = new Date();
    monday.setHours(0, 0, 0, 0);
    monday.setDate(monday.getDate() - (monday.getDay() + 6) % 7);
    const since = query.get('week') === '1' ? monday.getTime() : 0;
    const rows = this.db.prepare(`SELECT r.*, ${power ? 'h.key' : 'NULL'} AS star
      FROM runs r ${power ? ', json_each(r.heroes) h' : ''}
      WHERE r.ended >= ? AND (? = 0 OR r.size = ?)
        ${mode === 'clear' ? 'AND r.won = 1' : ''}
        ${power ? "AND NOT json_extract(h.value,'$.gone')" : ''}
      ORDER BY ${order[mode]}, r.id ASC LIMIT 20`).all(since, size, size);
    return rows.map(row => ({ ...row, won: !!row.won, heroes: JSON.parse(row.heroes) }));
  }

  close() { this.db.close(); }
}

module.exports = { Scores };
