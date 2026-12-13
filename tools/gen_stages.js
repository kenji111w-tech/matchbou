/* ステージを 作り直す:  node tools/gen_stages.js [シード]
 * 章ごとに 決まった数を 生成し、答えが1つだけ（全探索）のものだけを js/stages.js に 固定する。 */
'use strict';
const fs = require('fs');
const path = require('path');
const MB = require('../js/mb-logic.js');
function rng(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const SEED = +(process.argv[2] || 20261213);
const QUOTA = { 1: [['move1', 30]], 2: [['take', 13], ['add', 13]], 3: [['move2', 26]], 4: [['move1', 18], ['move2', 8]] };
const rnd = rng(SEED);
const out = [];
const seen = new Set();
for (const ch of [1, 2, 3, 4]) {
  const list = [];
  for (const [type, n] of QUOTA[ch]) {
  let guard = 0, got = 0;
  while (got < n && guard++ < 5000) {
    const p = MB.makePuzzle(rnd, ch, 4000, type);
    if (!p) continue;
    const key = p.cells + ':' + p.init.join(',') + ':' + p.type;
    if (seen.has(key)) continue;
    // 同じ答えの式が 続かないように
    const ans = MB.read(p.cells, p.ans).text;
    if (list.some(q => MB.read(q.cells, q.ans).text === ans) && guard < 3000) continue;
    seen.add(key);
    list.push(p);
    got++;
  }
  }
  // やさしい順：けたの少ない順 → 動かす本数
  list.sort((a, b) => a.cells.length - b.cells.length || (a.type === 'move2') - (b.type === 'move2'));
  list.forEach(p => out.push(p));
  console.error('章' + ch + ': ' + list.length + '問');
}
const lines = out.map(p => JSON.stringify({ ch: p.ch, type: p.type, twist: p.twist, cells: p.cells, init: p.init, ans: p.ans }));
const js = '/* 自動生成（node tools/gen_stages.js ' + SEED + '）。答えが1つだけの問題 ' + out.length + '問。手で書きかえない。 */\n' +
  'window.MB_STAGES = [\n' + lines.join(',\n') + '\n];\n';
fs.writeFileSync(path.join(__dirname, '..', 'js', 'stages.js'), js);
console.error('合計 ' + out.length + '問');
