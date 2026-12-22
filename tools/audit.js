/* ステージの点検：node tools/audit.js [--md]
 * 全問について 全探索で ・答えの数 ・1本で解けてしまうか ・「読める式になる動かし方」の数（さがす広さ）
 * ・答えの型（同じ数字の中で動かす／数字をまたぐ／記号がかわる…）・同じ問題/同じ答え を 調べる。 */
'use strict';
const path = require('path');
const MB = require('../js/mb-logic.js');
function loadStages(file) {
  const src = require('fs').readFileSync(file, 'utf8');
  const w = {}; new Function('window', src)(w); return w.MB_STAGES;
}
const NR = { move1: 1, move2: 2, move3: 3, take: 1, add: 0 }, NA = { move1: 1, move2: 2, move3: 3, take: 0, add: 1 };
function show(cells, masks) { return MB.show ? MB.show(cells, masks) : (MB.read(cells, masks) || { text: '?' }).text; }
/* 種類どおりに動かして「読める式」になる盤面の数（正しい・まちがい どちらも） */
function readable(p) {
  const pos = MB.positions(p.cells, p.twist), on = [], off = [];
  pos.forEach(q => (p.init[q[0]] & q[1] ? on : off).push(q));
  const m = p.init.slice(); let n = 0, ok = 0;
  function add(s, k) { if (!k) { const r = MB.read(p.cells, m); if (r) { n++; if (r.ok) ok++; } return; }
    for (let j = s; j < off.length; j++) { const q = off[j]; m[q[0]] ^= q[1]; add(j + 1, k - 1); m[q[0]] ^= q[1]; } }
  function rem(s, k) { if (!k) { add(0, NA[p.type]); return; }
    for (let j = s; j < on.length; j++) { const q = on[j]; m[q[0]] ^= q[1]; rem(j + 1, k - 1); m[q[0]] ^= q[1]; } }
  rem(0, NR[p.type]);
  return { n, ok };
}
function kind(p) {
  const ch = []; let sym = 0;
  for (let i = 0; i < p.cells.length; i++) if (p.init[i] !== p.ans[i]) { ch.push(i); if (p.cells[i] === 's') sym++; }
  // 数のかたまりで 何個の数が かわるか
  let g = 0; const gs = new Set();
  for (let i = 0; i < p.cells.length; i++) { if (p.cells[i] === 's') g++; else if (p.init[i] !== p.ans[i]) gs.add(g); }
  return { cellsChanged: ch.length, sym, nums: gs.size };
}
function audit(S) {
  const rows = S.map((p, i) => {
    const sols = MB.solve(p), k = kind(p), rd = readable(p);
    const one = (p.type === 'move2' || p.type === 'move3') ? MB.solve({ cells: p.cells, init: p.init, type: 'move1', twist: p.twist }, 1).length : 0;
    const two = p.type === 'move3' ? MB.solve({ cells: p.cells, init: p.init, type: 'move2', twist: p.twist }, 1).length : 0;
    const r0 = MB.read(p.cells, p.init);
    return { no: i + 1, ch: p.ch, type: p.type, twist: p.twist, len: p.cells.length, q: show(p.cells, p.init), a: show(p.cells, p.ans),
      sols: sols.length, ansOK: sols.some(s => s.join() === p.ans.join()), shortcut: one + two, readable: rd.n, k, noEq: !r0 };
  });
  return rows;
}
function label(r) {
  if (r.noEq) return '＝がない';
  if (r.k.sym && r.k.cellsChanged === r.k.sym) return '記号だけ';
  if (r.k.sym) return '記号と数字';
  if (r.k.cellsChanged === 1) return '1つの数字の中';
  return '数字' + r.k.cellsChanged + 'つ';
}
if (require.main === module) {
  const S = loadStages(path.join(__dirname, '..', process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : 'js/stages.js'));
  const rows = audit(S);
  const dupQ = {}, dupA = {};
  rows.forEach(r => { (dupQ[r.q + r.type] = dupQ[r.q + r.type] || []).push(r.no); (dupA[r.a] = dupA[r.a] || []).push(r.no); });
  rows.forEach(r => console.log([r.no, 'ch' + r.ch, r.type + (r.twist ? '*' : ''), r.q, '→', r.a, '答え' + r.sols + (r.ansOK ? '' : '!!') + (r.shortcut ? ' 近道!!' : ''), '読める' + r.readable, label(r),
    dupA[r.a].length > 1 ? '同じ答え:' + dupA[r.a].join('/') : ''].join('\t')));
  const by = {};
  rows.forEach(r => { const k = 'ch' + r.ch + ' ' + label(r); by[k] = (by[k] || 0) + 1; });
  console.log(by);
  console.log('同じ問題', Object.values(dupQ).filter(a => a.length > 1));
}
module.exports = { audit, loadStages, readable, kind, label };
