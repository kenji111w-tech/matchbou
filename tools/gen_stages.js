/* ステージを 作り直す:  node tools/gen_stages.js [シード]
 * 章ごとに 決まった数を 生成し、答えが1つだけ（全探索）のものだけを js/stages.js に 固定する。
 * そのあと tools/handmade.js の 手で作った問題で、書いてある番号を 入れかえる（番号は ずらさない＝ほかの問題の記録は そのまま）。 */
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
  const byType = [];
  for (const [type, n] of QUOTA[ch]) {
  const list = [];
  byType.push(list);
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
  // 種類ごとに やさしい順（けたの少ない順）にして、種類を 交互に 並べる（多い種類は 割合で）
  byType.forEach(l => l.sort((a, b) => a.cells.length - b.cells.length));
  const total = byType.reduce((n, l) => n + l.length, 0);
  const taken = byType.map(() => 0);
  for (let k = 0; k < total; k++) {
    let bi = -1, bv = Infinity;
    byType.forEach((l, i) => { if (taken[i] < l.length) { const v = (taken[i] + 0.5) / l.length; if (v < bv) { bv = v; bi = i; } } });
    out.push(byType[bi][taken[bi]++]);
  }
  console.error('章' + ch + ': ' + total + '問');
}
// ---- 手で作った問題で 入れかえる（tools/handmade.js）
function parse(text) {
  const cells = [], masks = [];
  for (const c of text) {
    if (/\d/.test(c)) { cells.push('d'); masks.push(MB.D_MASK[+c]); }
    else { cells.push('s'); masks.push(MB.SYM_MASK[c]); }
  }
  return { cells: cells.join(''), masks };
}
const HAND = require('./handmade.js');
const changed = [];
for (const h of HAND) {
  const q = parse(h.q), a = parse(h.a), old = out[h.no - 1];
  if (!old) throw new Error('番号がない: ' + h.no);
  if (q.cells !== a.cells) throw new Error('形がちがう: ' + h.no);
  const p = { ch: old.ch, type: h.type, twist: h.twist ? 1 : 0, cells: q.cells, init: q.masks, ans: a.masks };
  if (!MB.read(p.cells, p.init)) p.odd = 1; // 式になっていない形（＝が ない・2つ）から始まる
  const sols = MB.solve(p);
  if (sols.length !== 1 || sols[0].join() !== p.ans.join()) throw new Error('答えが1つでない: 第' + h.no + '問 ' + h.q + ' → ' + sols.map(m => MB.show(p.cells, m)).join(' / '));
  if (!MB.isUnique(p)) throw new Error('少ない本数で解ける・はじめから成り立つ: 第' + h.no + '問 ' + h.q);
  out[h.no - 1] = p;
  changed.push(h.no);
}
const keys = new Set(out.map(p => p.cells + ':' + p.init.join(',') + ':' + p.type));
if (keys.size !== out.length) throw new Error('同じ問題がある');
changed.sort((x, y) => x - y);
const lines = out.map(p => JSON.stringify(Object.assign({ ch: p.ch, type: p.type, twist: p.twist, cells: p.cells, init: p.init, ans: p.ans }, p.odd ? { odd: 1 } : {})));
const js = '/* 自動生成（node tools/gen_stages.js ' + SEED + '）。答えが1つだけの問題 ' + out.length + '問（うち ' + changed.length + '問は tools/handmade.js の 手で作った問題）。手で書きかえない。 */\n' +
  'window.MB_STAGES = [\n' + lines.join(',\n') + '\n];\n' +
  '/* 問題を入れかえた回（rev）と、その回に 入れかえた問題の番号（1から）。記録は その問題のぶんだけ 最初からにする（js/match.js） */\n' +
  'window.MB_STAGES_REV = ' + JSON.stringify({ rev: 2, changed: changed }) + ';\n';
fs.writeFileSync(path.join(__dirname, '..', 'js', 'stages.js'), js);
console.error('合計 ' + out.length + '問（手で作った問題 ' + changed.length + '問）');
